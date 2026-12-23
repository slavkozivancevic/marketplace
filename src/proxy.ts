import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import createIntlMiddleware from "next-intl/middleware";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { routing } from "@/i18n/routing";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES } from "@/i18n/config";
import { prisma } from "@/core/db/prisma";
import { SluggedEntityType } from "@/generated/prisma/client";
import { notFoundResponse } from "@/lib/seo/notFoundResponse";
import { resolveRetiredSlug } from "@/lib/seo/slugHistory";
import { anyLocaleSlug } from "@/lib/i18n/anyLocaleSlug";
import { isScannerPath } from "@/lib/security/scannerPaths";
import { hasFileExtension, isPublicAssetPath } from "@/lib/security/publicAssets";
import {
  ENTITY_SEGMENTS,
  type EntityDetail,
  isUnservableStorefrontPath,
  localizedTemplates,
  parseEntityDetail,
} from "@/lib/seo/storefrontPaths";
import { isUnknownLocalePath, isUnknownUnprefixedPath } from "@/lib/seo/appRoutes";
import { THEME_COOKIE_NAME } from "@/providers/theme/constants";
import { normalizeCountryCode } from "@/lib/i18n/countries";
import { withPublicRedirect } from "@/lib/i18n/publicRedirect";
import { COUNTRY_COOKIE, COUNTRY_COOKIE_MAX_AGE } from "@/features/priceMarkets/utils/markets";
import { DEMO_BUSY_PARAM, safeLocalPath } from "@/features/demo/demoSignIn";

const intlMiddleware = createIntlMiddleware(routing);

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Same-origin gate for state-changing API requests (CSRF defense). Route
 * handlers - unlike Server Actions, which Next guards automatically - have no
 * built-in origin check, so a cross-site page could POST to them with the
 * user's cookies. We block clearly cross-site browser requests.
 *
 * Primary signal is `Sec-Fetch-Site` (sent by all modern browsers); we allow
 * everything except an explicit `cross-site`. Requests with no fetch-metadata
 * and no Origin are NOT browser-driven CSRF (webhooks from Stripe/Clerk, the
 * notifications Lambda hitting internal APIs, native clients) and are allowed -
 * those paths defend themselves with signature / x-api-key checks.
 */
function isSameOriginRequest(req: Parameters<typeof intlMiddleware>[0]): boolean {
  const secFetchSite = req.headers.get("sec-fetch-site");
  if (secFetchSite) return secFetchSite !== "cross-site";

  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === req.nextUrl.host;
  } catch {
    return false;
  }
}

/**
 * Where a signed-in visitor on the bare sign-in (or sign-up) page belongs, or null when
 * this request is not one to bounce (see the call site). `redirect_url` is a
 * query parameter anyone can write, so only its path is used - and only a
 * path of this site that is not sign-in or sign-up again (safeLocalPath, the
 * same check the demo route uses); anything else goes to the locale's home.
 * Built on `req.nextUrl`, so the host is the one this request came in on.
 */
function signedInSignInTarget(req: Parameters<typeof intlMiddleware>[0]): URL | null {
  // Sign-up carries the same demo panel, so it gets the same treatment.
  const match = req.nextUrl.pathname.match(/^\/([a-z]{2})\/sign-(?:in|up)\/?$/);
  if (!match || !(SUPPORTED_LOCALES as readonly string[]).includes(match[1])) return null;
  const params = req.nextUrl.searchParams;
  if (params.has("__clerk_ticket") || params.has(DEMO_BUSY_PARAM)) return null;

  let wanted: string | null = null;
  const raw = params.get("redirect_url");
  if (raw) {
    try {
      const url = new URL(raw, "https://redirect.invalid");
      wanted = url.pathname + url.search;
    } catch {
      wanted = null;
    }
  }
  const safe = safeLocalPath(wanted);
  const usable = safe && !/^\/sign-(in|up)(\/|$)/.test(safe.key) ? safe.path : `/${match[1]}`;

  const target = req.nextUrl.clone();
  const [pathPart, query = ""] = usable.split("?");
  target.pathname = pathPart;
  target.search = query ? `?${query}` : "";
  return target;
}

/**
 * Prisma's discriminator for the slug-history lookup, keyed by the kind that
 * `parseEntityDetail` reports.
 */
const ENTITY_TYPE: Record<"product" | "category" | "brand", SluggedEntityType> = {
  product: "PRODUCT",
  category: "CATEGORY",
  brand: "BRAND",
};

/**
 * True when the slug resolves to something the page would actually render.
 *
 * For a legacy `/{segment}/<uuid>` URL (`entity.isId`) this mirrors the
 * lookup the page's own UUID branch does - translation row for the active
 * locale, falling back to the default one - so the proxy 404s exactly when the
 * page would have called `notFound()`, and stays out of the way when the page
 * has a 308 to issue.
 *
 * A slug matches in any locale, like the pages' own lookups (`/sr/brendovi/
 * <en-slug>` renders). `anyLocaleSlug` names the locales so the lookup is an
 * index probe: this runs before the page's cache, on every detail hit.
 */
async function entityExists(entity: EntityDetail): Promise<boolean> {
  const { kind, slug, isId, locale } = entity;
  const byId = { in: [locale, DEFAULT_LOCALE] };

  if (kind === "product") {
    if (isId) {
      const row = await prisma.productTranslation.findFirst({
        where: { productId: slug, locale: byId },
        select: { productId: true },
      });
      return !!row;
    }
    const row = await prisma.product.findFirst({
      where: { status: "PUBLISHED", deletedAt: null, translations: { some: anyLocaleSlug(slug) } },
      select: { id: true },
    });
    return !!row;
  }
  if (kind === "category") {
    const row = await prisma.categoryTranslation.findFirst({
      where: isId ? { categoryId: slug, locale: byId } : anyLocaleSlug(slug),
      select: { categoryId: true },
    });
    return !!row;
  }
  const row = await prisma.brandTranslation.findFirst({
    where: isId ? { brandId: slug, locale: byId } : anyLocaleSlug(slug),
    select: { brandId: true },
  });
  return !!row;
}

// `(en|sr|de|es)` built from the locale list rather than typed out, so adding
// a locale cannot leave half the auth rules behind.
const LOCALES_GROUP = `(${SUPPORTED_LOCALES.join("|")})`;

/** First URL segment of the cart in every locale (`cart`, `korpa`, ...),
 *  derived from `routing.pathnames` rather than typed out - a renamed segment
 *  there must not be able to leave this list stale. */
const CART_SEGMENTS = localizedTemplates("/cart").map(
  (template) => template.split("/").filter(Boolean)[0] ?? "",
);

/**
 * Routes that don't require authentication. Matched against the URL the
 * browser sent (before next-intl rewrites localized segments back to the
 * canonical path), so localized aliases like `/sr/proizvodi/...`,
 * `/de/produkte/...`, and `/es/productos/...` each need their own entry -
 * generated from `ENTITY_SEGMENTS`, which is itself derived from
 * `routing.pathnames`. Renaming a segment there used to leave this list stale,
 * which 307'd anonymous visitors to sign-in on a public product page.
 */
const publicRoutes = createRouteMatcher([
  "/",
  `/${LOCALES_GROUP}`,
  // Non-locale-prefixed sign-in/up too: Clerk's `auth.protect()` redirects
  // using `NEXT_PUBLIC_CLERK_SIGN_IN_URL` which is set to `/sign-in` (locale-
  // agnostic). Without these, the unprefixed URL would re-trigger
  // `auth.protect()` and recurse. Letting them through lets the intl
  // middleware redirect to `/<locale>/sign-in`.
  "/sign-in(.*)",
  "/sign-up(.*)",
  `/${LOCALES_GROUP}/sign-in(.*)`,
  `/${LOCALES_GROUP}/sign-up(.*)`,
  "/api(.*)",
  // Storefront (products / brands / categories) across every localized alias.
  ...Object.keys(ENTITY_SEGMENTS).map((segment) => `/${LOCALES_GROUP}/${segment}(.*)`),
  // The cart, across its own localized aliases. Not an entity route, so
  // `ENTITY_SEGMENTS` does not cover it, and without this a signed-out visitor
  // clicking "View cart" is sent to sign-in - a cart lives in their browser and
  // has never needed an account. Checkout deliberately stays private: that is
  // where an order gets an owner.
  ...CART_SEGMENTS.map((segment) => `/${LOCALES_GROUP}/${segment}(.*)`),
  // Crawler-facing static routes that Next serves directly (no locale,
  // no auth). Keeping them out of `auth.protect()` so search engines can
  // fetch them anonymously.
  "/sitemap.xml",
  "/robots.txt",
]);

/**
 * Pipeline:
 *   1. Clerk runs first to enforce auth on private routes.
 *   2. API routes bypass next-intl entirely - they are locale-agnostic and
 *      downstream handlers should never see request bodies rewritten by
 *      the i18n middleware.
 *   3. Everything else flows through next-intl: it redirects unprefixed
 *      URLs to the user's locale (URL > NEXT_LOCALE cookie >
 *      Accept-Language > default), and rewrites localized segments like
 *      `/sr/proizvodi/...` to the canonical app-router path
 *      `/sr/products/...` so a single page.tsx serves all locale variants.
 */
// Paths that must NOT be locale-prefixed - special files Next.js serves
// directly. The intl middleware would otherwise redirect e.g. `/sitemap.xml`
// to `/en/sitemap.xml`, which doesn't exist as a route handler.
const LOCALE_AGNOSTIC_FILES = new Set([
  "/sitemap.xml",
  "/robots.txt",
  "/favicon.ico",
  "/manifest.webmanifest",
]);

/**
 * URLs answered 404 before Clerk runs at all, or null for everything else.
 *
 * BEFORE CLERK, not merely before `auth.protect()`. On a Clerk development
 * instance (staging, for now) `clerkMiddleware` itself answers any browser-like
 * request without a dev-browser cookie with a 307 to Clerk's handshake, before
 * our handler is even called - so a scanner sweeping `/.env`, `/.git/config`
 * and friends cost two invocations each, and for some paths Clerk's own
 * handling ended in a 500 (measured in the CloudFront access log, 2026-12-23).
 * None of these answers depends on who is asking, so none of them needs Clerk.
 */
function settleBeforeAuth(req: NextRequest): NextResponse | null {
  const { pathname } = req.nextUrl;
  const theme = () => req.cookies.get(THEME_COOKIE_NAME)?.value;

  // Vulnerability scanners. Every error logged on staging in 24h came from
  // these paths and none from a real page; letting them through renders a
  // page, which can wake Neon (metered on the Free plan) and fills the
  // AppErrors metric whose alarm pages a human. 404 rather than 403: it tells
  // the scanner nothing it did not already know.
  if (isScannerPath(pathname)) {
    return new NextResponse(null, { status: 404 });
  }

  // File-shaped URLs. Blocklists lose to scanners that invent new filenames,
  // so the rule is inverted - a path whose last segment carries an extension
  // is served only if it is one of ours (that case is let through in the
  // handler below), and every other one is answered 404 with no render, no
  // database wake-up and no error log.
  if (hasFileExtension(pathname) && !isPublicAssetPath(pathname)) {
    return new NextResponse(null, { status: 404 });
  }

  // `/api` itself. `api/[...unknown]` needs at least one segment, so the bare
  // prefix used to fall through to `[locale]` with the locale "api" and 500
  // in the locale layout (staging, `/api/` from a scanner).
  if (pathname === "/api" || pathname === "/api/") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Locale-prefixed URLs that match no route in any locale. A URL that does
  // not exist should 404 for everyone, not 307 signed-out visitors (and
  // Googlebot, and uptime monitors) to a sign-in page while answering
  // signed-in users with a soft 200. The route table is generated from
  // `routing.pathnames` and guarded by `appRoutes.test.ts`, so an unregistered
  // new route fails CI rather than 404ing in production - see appRoutes.ts.
  if (isUnknownLocalePath(pathname)) {
    return notFoundResponse(pathname.split("/").filter(Boolean)[0], theme());
  }

  // The same for URLs with no locale at all (`/git-credentials`,
  // `/.kube/config`). `.well-known` is left alone on purpose, as everywhere
  // else in the proxy: it is a real standard (ACME, security.txt).
  if (isUnknownUnprefixedPath(pathname) && !isPublicAssetPath(pathname)) {
    return notFoundResponse(DEFAULT_LOCALE, theme());
  }

  return null;
}

const CLERK_HANDSHAKE_PARAM = "__clerk_handshake";

export default async function proxy(req: NextRequest, event: NextFetchEvent) {
  const settled = settleBeforeAuth(req);
  if (settled) return settled;

  try {
    return await clerk(req, event);
  } catch (error) {
    // A `__clerk_handshake` token that is not a JWT - truncated, or pasted
    // from a log with an ellipsis in it - makes Clerk throw instead of treating
    // the visitor as signed out, and the request ends in a 500 (staging,
    // 2026-12-23). The same URL without the token is a normal visit: Clerk
    // starts a fresh handshake if it needs one.
    if (req.nextUrl.searchParams.has(CLERK_HANDSHAKE_PARAM)) {
      const url = req.nextUrl.clone();
      url.searchParams.delete(CLERK_HANDSHAKE_PARAM);
      return withPublicRedirect(req.headers, NextResponse.redirect(url));
    }
    throw error;
  }
}

const clerk = clerkMiddleware(async (auth, req) => {
  const { pathname } = req.nextUrl;

  // Our own files (the others were answered 404 in `settleBeforeAuth`). Not
  // for auth and not for next-intl: `auth.protect()` would 307 `/favicon.ico`
  // to sign-in, and next-intl would redirect it to `/en/favicon.ico`, which no
  // route serves.
  if (hasFileExtension(pathname)) {
    return NextResponse.next();
  }

  if (!publicRoutes(req)) {
    await auth.protect();
  }

  if (pathname.startsWith("/api/") || LOCALE_AGNOSTIC_FILES.has(pathname)) {
    // CSRF: reject cross-site state-changing calls to API route handlers.
    // Webhooks (signature-verified) and internal APIs (x-api-key) carry no
    // browser origin headers, so they pass through untouched.
    if (MUTATING_METHODS.has(req.method) && !isSameOriginRequest(req)) {
      return new NextResponse("Cross-origin request blocked", { status: 403 });
    }
    return NextResponse.next();
  }

  // Past this point every URL is a page. The only thing that legitimately POSTs
  // to a page is a Server Action, which Next marks with a `next-action` header;
  // a bot POSTing a junk body to `/sr/proizvodi` otherwise reaches the Server
  // Action handler, which tries to parse it and throws a SyntaxError into the
  // error log. 405 rather than 404: the URL exists, the method does not.
  if (MUTATING_METHODS.has(req.method) && !req.headers.get("next-action")) {
    return new NextResponse(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  }

  // A signed-in visitor on the sign-in page goes straight on to where it
  // would send them. The page does the same once clerk-js loads, but on a full
  // load that is after it has painted: Back to it after a sign-in, or a typed
  // URL, flashed the demo panel's offers first. Only the bare page - Clerk's
  // own steps (`/sign-in/factor-two`, `/sign-in/sso-callback`) finish a sign-in
  // and must run - and never with a demo ticket (it signs the current session
  // out to switch accounts) or the demo rate-limit message.
  const signInBounce = signedInSignInTarget(req);
  if (signInBounce && (await auth()).userId) {
    return withPublicRedirect(req.headers, NextResponse.redirect(signInBounce));
  }

  // Storefront URLs whose shape no route can serve - extra path depth under
  // `/products`, `/brands`, `/categories`, or a bare `/categories` that has no
  // listing page. `publicRoutes` matches those prefixes with `(.*)`, so they
  // clear auth, match no page, and used to land on the `[...rest]` catch-all,
  // which answers 200 under PPR. Decided on the URL alone, so no DB round-trip.
  if (isUnservableStorefrontPath(pathname)) {
    const locale = pathname.split("/").filter(Boolean)[0];
    return notFoundResponse(locale, req.cookies.get(THEME_COOKIE_NAME)?.value);
  }

  // Entity-detail URLs whose slug doesn't resolve are handled here, before the
  // page renders. A renamed slug 308-redirects to the entity's current slug
  // (slug history - keeps old links and their SEO alive); a genuinely missing
  // one gets a real 404 (see notFoundResponse for why this can't be a normal
  // page under PPR). Everything else flows through next-intl as usual.
  const entity = parseEntityDetail(pathname);
  if (entity) {
    // Fail-open: a DB hiccup during the existence check must never turn a real
    // page into a 404, so treat an error as "exists" and continue.
    let exists = true;
    try {
      exists = await entityExists(entity);
    } catch {
      exists = true;
    }
    if (!exists) {
      // A UUID was never a slug, so there is no slug history to consult.
      const currentSlug = entity.isId
        ? null
        : await resolveRetiredSlug(
            ENTITY_TYPE[entity.kind],
            entity.locale,
            entity.slug,
          ).catch(() => null);
      if (currentSlug) {
        const url = req.nextUrl.clone();
        url.pathname = `/${entity.locale}/${entity.segment}/${encodeURIComponent(currentSlug)}`;
        return withPublicRedirect(req.headers, NextResponse.redirect(url, 308));
      }
      const theme = req.cookies.get(THEME_COOKIE_NAME)?.value;
      return notFoundResponse(entity.locale, theme);
    }
  }

  // next-intl's locale redirects carry Next's internal port behind a tunnel -
  // see publicRedirect.ts.
  return seedPricingCountry(req, withPublicRedirect(req.headers, intlMiddleware(req)));
});

/**
 * Gives a first-time visitor a pricing country from CloudFront's viewer
 * country, once. Only ever SEEDS the cookie: a buyer who picked a country keeps
 * it, wherever they browse from. The header itself never reaches a cache key -
 * the server reads the cookie (and, on this very first request, whose cookie it
 * cannot see yet, the header directly - see `getViewerCountry`).
 *
 * `x-open-next-country` is the copy SST's viewer-request function makes of the
 * CloudFront header; either is accepted. Locally neither exists and nothing is
 * set, which prices the visitor in the default market.
 */
function seedPricingCountry(req: Parameters<typeof intlMiddleware>[0], res: NextResponse): NextResponse {
  if (req.cookies.has(COUNTRY_COOKIE)) return res;
  const country = normalizeCountryCode(
    req.headers.get("cloudfront-viewer-country") ?? req.headers.get("x-open-next-country"),
  );
  if (country) {
    res.cookies.set(COUNTRY_COOKIE, country, { path: "/", maxAge: COUNTRY_COOKIE_MAX_AGE, sameSite: "lax" });
  }
  return res;
}

export const config = {
  matcher: [
    // Skip Next.js internals only. This deliberately no longer skips paths by
    // file extension: that exclusion meant `isScannerPath` never saw
    // `/backup.zip`, `/favicon.png`, `/main.<hash>.js` or
    // `/wp-content/uploads/*.png`, so they bypassed middleware, fell through to
    // the `[locale]` catch-all and rendered a page - about 40 of the 107 errors
    // logged on staging in a week. `isUnservableAssetPath` now answers them
    // here, and `isPublicAssetPath` lets this app's own files through; in
    // production the real ones are served by CloudFront/S3 and never reach the
    // function at all.
    "/((?!_next).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
