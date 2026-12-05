# MarketVerse - agent instructions

Multi-tenant marketplace. Next.js 16 (App Router, `cacheComponents`), React 19,
TypeScript, Prisma 7 + Postgres (Neon), Clerk auth, Stripe Connect, next-intl,
Tailwind 4 + shadcn/ui, deployed to AWS via SST + OpenNext.

---

## Verification loop

Run these before reporting any task complete. All must be green.

```
npm run typecheck     # tsc --noEmit
npm run lint          # eslint
npm test              # vitest run
```

Additional, only when relevant to the change:

```
npm run check:locales      # after adding or changing any UI copy
npm run typecheck:infra    # after editing sst.config.ts
npm run test:integration   # after touching db/ layer (needs a database)
npm run test:e2e           # playwright, slow - only on request
npm run db:check-drift     # after any migration work
```

Never run `npm run build` casually - it is slow. Prefer `typecheck`.

---

## Hard rules

- **Never run `git commit` or `git push`.** Report what changed and let the user
  commit. When the user does commit, branch commits are `wip`; the PR title
  carries the real message (squash-merge).
- **Start every change on a fresh branch from an up-to-date main.** Before the
  first edit of a new task, run `git status`. If the working tree is clean:
  `git switch main`, `git pull origin main`, then
  `git switch -c <type>/<kebab-name-of-the-change>` (`fix/`, `feat/`, `chore/`
  - named after what the user asked for), and only then edit. Never start work
  on whatever branch happens to be checked out: it is usually one whose PR was
  already squash-merged, and its stale `wip` commit then shows up again in the
  next PR. If the tree is NOT clean, do not switch - the changes belong to the
  task in progress; carry on there. Switching and pulling are fine; committing
  and pushing stay the user's (rule below).
- **After editing `prisma/schema.prisma`, STOP.** Do not run `prisma migrate`.
  Report the schema change and wait for the user to run the migration. I run
  every migration myself, and I run it ONE STEP AT A TIME: give me the EXACT
  command for the current step and nothing else, then stop and wait for my
  output. Do not list the remaining steps, do not preview them, do not say what
  comes next - I have not run this one yet, and its result can change what the
  next one should be. Fill the name argument in for me; a description of what to
  do is not a command. Prefer a script that already exists in
  `package.json` (`db:create-migration`, `db:migrate`, `db:migrate:up`,
  `db:generate`, `db:check-drift`) over a raw `npx prisma` call, and reach for
  `npx` only when no script covers it. Always state explicitly whether
  `db:generate` is needed as its own step, and check the generated client rather
  than assuming: in THIS repo (Prisma 7 + `prisma.config.ts`) `migrate dev` does
  NOT regenerate it - the output carries no `Generated Prisma Client` line and
  `src/generated/prisma/enums.ts` stays stale - so `db:generate` is its own step
  after every migrate. Say what each step should print so I
  can tell a success from a silent no-op. This is the same one-at-a-time rule as
  questions and test steps: one command, my answer, then the next.
- **Never deploy.** No `sst deploy` from this machine (Windows). Deploys go
  through CodePipeline on push.
- **Never use an em dash** in code, comments, translations, docs or chat output.
  Use `-` instead.
- **Every file is CRLF.** Any file you create or edit must end its lines with
  CRLF. Two exceptions: `prisma/migrations/**`, which `prisma migrate`
  generates as LF and which is checksummed - leave those alone; and
  `patches/*.patch` (patch-package, applied on `postinstall`), which must stay
  LF to apply to the LF files in node_modules (`.gitattributes` pins it). An LF file makes
  every line of the diff look changed and buries the real change.
  `.claude/hooks/enforce-crlf.mjs` enforces this after every Write/Edit, so it
  is not something to remember - but do not fight it.
- Do not touch internal identifiers (SSM parameter names, SST resource names,
  repo names). The product was rebranded to MarketVerse; the infrastructure
  names were deliberately left alone.

---

## Repo map

```
src/app/(i18n)/[locale]/   localized routes: (public) (dashboard) (auth) admin
src/app/(fallback)/        not-found and other non-localized shells
src/app/api/               route handlers
src/features/<domain>/     actions/ components/ db/ schema/  <- the main unit
src/core/db/               prisma client, tenant client, transient errors
src/lib/                   auth, cache, currency, i18n, observability, seo
messages/{en,sr,de,es}.json  all UI copy
prisma/schema.prisma       single schema file
sst.config.ts              all infrastructure
infra/grafana/             dashboard JSON
```

A feature folder is the default place for new code. Only put something in
`src/lib/` if two or more features genuinely share it.

---

## Non-obvious invariants

These have each caused a real bug. Violating them compiles fine and fails in
production.

**Money.** Every stored price is an `Int` in USD base cents (`Product.price`,
`ProductVariant.price`, `Organization.shippingFlatRate`, `Coupon.value`).
Currency (`usd`/`eur`/`rsd`) is display-only, resolved from the `NEXT_CURRENCY`
cookie and converted via `convertCents()` + `CurrencyRate`. There is no
localStorage persistence of currency - it is seeded from the server in
`CurrencyRatesProvider`.

**Cart value.** `resolveCart()` in `src/features/cart/db/resolveCart.ts` is the
single source of truth for what a cart is worth. Coupon minimums, per-seller
shipping thresholds, the order summary and checkout all build on it. Never
compute cart value anywhere else. Never silently zero a stale line - it goes to
`unavailable`.

**Cache.** Reads use `use cache` + `cacheTag` (tags in `src/lib/cache/tags.ts`) +
`cacheLife("max")`. Because `max` never expires on its own,
`revalidateTag(tag, "max")` is stale-while-revalidate: the next read still gets
the old entry. So in a Server Action, every tag the actor reads back next (the
entity they just saved) gets `updateTag`, which expires it immediately - see
`revalidateProductCache`, `revalidateBrandCache`, `refreshOwnOrganization`.
`revalidateTag(tag, "max")` is for broad derived tags where one stale read is
acceptable (`products.publicAll` after a brand edit). Calling only
`revalidateTag` on the actor's own entity serves stale data until a hard reload.

That holds **in Server Actions only**. `updateTag` throws "can only be called
from within a Server Action" anywhere else, so a Route Handler (webhook, cron,
internal API) uses `revalidateTag(tag, { expire: 0 })` instead - same immediate
effect, no stale-while-revalidate window. A shared helper that both kinds of
caller reach needs two variants: see `revalidateProductCache` versus
`revalidateProductCacheFromRoute` in `src/features/products/db/cache.ts`. Getting
this wrong is not a cache bug, it is an exception thrown mid-request: the Stripe
webhook wrote every order and then answered 500, and the post-commit work behind
the invalidation call was skipped for good. **Never put anything irrecoverable
(accounting, audit, payouts) after an invalidation call.**

**React Query keys.** Any org-scoped query key must include `orgId` (from
`useActiveOrgId`), on the client *and* in the SSR prefetch. The two keys must
match exactly or the prefetch is wasted. Missing `orgId` causes cross-tenant
cache bleed when the user switches org. `resolveRequestContext` is
DB-authoritative for `activeOrgId`.

**Localization.** Four locales, always. Slugs are per-locale
(`ProductTranslation.slug` etc.) with `SlugHistory` for redirects. Pages with a
dynamic slug must publish a per-locale URL map to `LocalePathsHost` so the
language switcher can translate the current URL. `next-intl`'s router drops
query params when used with a pathnames map.

**Soft 404.** `cacheComponents` makes `notFound()` return HTTP 200 - the
prerendered shell flushes the status line before the page runs, so no page can
fix its own status. Real 404s come from `proxy.ts` only, in three layers:
`isUnknownLocalePath` (route table, derived from `routing.pathnames`),
`isUnservableStorefrontPath` (URL shape), then a slug/id existence lookup. Any
new route MUST be registered in `routing.pathnames` or the proxy 404s it -
`appRoutes.test.ts` walks the app directory and fails CI if you forget. On a
not-found page, `<Link>` soft-navigation does not work - use `HardNavBoundary`.

**Deletes with dependents.** The schema's referential actions do not protect
anything: `Category.parent` has no `onDelete`, so deleting a department SetNulls
its subcategories up to the root; `ProductCategory`, `ProductAttributeValue` and
`ProductVariantAttributeValue` cascade; `Product.brand` SetNulls. Every one of
those deletes succeeds and takes data with it silently, and the audit log
records an id, so there is nothing to reconstruct from. The db layer refuses
instead - `assertNotInUse` in `src/features/common/db/` throws `InUseError`, and
the admin list passes the same condition to `ActionButton`'s `blockedReason` so
the dialog explains it before the click. Any new delete path that has dependents
gets a guard. Tags are the deliberate exception: a label carries nothing.

**Verification gate.** An unverified org cannot create or edit products.
Enforced in `requirePermission`, gated in the UI with
`VerificationRequiredNotice`. Platform admins bypass it entirely.

**Permission visibility.** Pick one of three, deliberately: hide the whole
feature, show it locked with an explanation, or show a read-only banner.
`canManageOrgPayouts` is the single source for payout permissions.

**Neon cold start.** The database sleeps. The first query after idle is slow
because the instance is waking, not because the query is slow. See
`src/lib/observability/idleGap.ts` - never conflate the two in metrics.

**Migrations run against a live site.** Three rules, because a migration that
looks harmless can freeze every customer query:
- *Lock timeout is automatic.* `migrate deploy` through
  `scripts/migrate-stage.mjs` (buildspec, previews, `npm run db:migrate:stage`)
  runs with `lock_timeout=3s` on the migration engine's URL
  (`scripts/lib/migrationLockTimeout.mjs`), so a migration stuck behind a long
  query fails in seconds (Postgres `55P03`) instead of queueing every request
  behind it. Never add it to the app's URL. Prisma records such a migration as
  failed, which would stop every later deploy with `P3009`; the script marks it
  rolled back and retries (10s, then 20s, within a 120s budget), and if it still
  cannot get the lock it marks it rolled back once more and fails, so re-running
  the deploy later is enough. A migration left failed by a run that did not
  finish (`P3009`, a killed step) is marked rolled back and run again, once;
  if the server had in fact committed it before the cut, the rerun fails with
  "already exists" and the log says to record it with `migrate resolve --applied`.
  Both only for a file that fails atomically - nothing of it was applied, which
  makes `--rolled-back` correct there and only there; anything else is for a
  person. A `55P03` before any migration ran (Prisma's own advisory lock, held
  by an overlapping run) is retried as is. The step's `timeout` in
  `buildspec.yml` must stay above that budget.
- *Every migration file is one transaction.* Prisma sends a file as one
  multi-statement query: with no `BEGIN`/`COMMIT` it is one implicit
  transaction, and one `BEGIN ... COMMIT` block that ends the file (Prisma's
  AlterEnum shape) is too. SQL after a `COMMIT` is a new transaction, so a
  failure there leaves the file half applied. When Prisma generates that (an
  enum block followed by more changes), split it: the block stays, the rest
  moves into a new migration. A unit test over `prisma/migrations` fails CI
  otherwise.
- *Indexes on big tables go CONCURRENTLY, in a deploy of their own.* Once a hot
  table (`Product`, `ProductVariant`, `Order`, `OrderItem`, `CartItem`, ...) has
  roughly 100k rows, a new index on it goes in its OWN migration file
  containing only `CREATE INDEX CONCURRENTLY ...`: Prisma sends a file as one
  implicit transaction, and CONCURRENTLY cannot run inside one. Such a file
  must be the only pending migration when it deploys - merge it after the
  previous migrations are live - because it runs WITHOUT `lock_timeout` (it
  never blocks reads or writes while it waits, and a timeout would abort it).
  The script checks this and refuses, before applying anything, a deploy that
  mixes it with ordinary migrations. A failed CONCURRENTLY run is never marked
  rolled back automatically: it can leave an INVALID index behind, which a
  person drops (`SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid`)
  before `migrate resolve --rolled-back` and a new deploy. On a big table the
  build can take minutes: raise the step's `timeout` in the same PR.
- *Expand, then contract.* `buildspec.yml` runs migrations BEFORE `sst deploy`,
  so the old Lambda serves the new schema for a while. Never drop or rename a
  column or table that code on main still reads in the same deploy: add the new
  shape first, ship code that stops using the old one, remove it in a later PR.

**Prisma Studio shows the wrong clock.** Every `DateTime` column is
`timestamp without time zone` and holds UTC. The app reads them correctly - the
`PrismaPg` adapter parses them as UTC - but Prisma Studio, and any bare `pg`
client, parse them in the machine's local zone, so on a UTC+2 laptop every
timestamp in Studio reads two hours early. Measured 2026-09-12: a row stored as
`08:19:24` came back from the Prisma client as `08:19:24Z` and from Studio as
`06:19:24Z`. Nothing is wrong with the data. Do not "fix" it, and do not judge
whether a write just happened by the clock in Studio - compare the ORDER of
rows, or read through the app. No raw SQL in this repo binds a JS `Date`
(the bestseller window uses the database's own `NOW()`), which is the one thing
that would turn this into a real write bug.

---

## Conventions

**Forms.** All admin forms: `mode: "onChange"`, Save disabled while there are
errors, `noValidate`, custom inputs render their error inline. Reference
implementation: `src/features/coupons/components/CouponForm.tsx`.

**Required fields.** Asterisk on required labels only, nothing on optional ones,
plus a `RequiredFieldsNote` legend.

**Form reset on navigation.** Reset on `useNavigationGeneration`, never on
`usePathname` - the pathname is identical when returning to the same route and
the warm Router Cache keeps stale edits. Reference: `products/new`.

**Field arrays.** Controls inside `.map()` that read
`form.watch(\`arr.${i}.f\`)` do not re-render on `setValue`. Use a top-level
`useWatch`.

**Tables.** Numeric cells right-aligned with `tabular-nums`. Status centered.
Action icon rows right-aligned with `pr-2.5`. The header must live inside the
overflow container. That container is always `TableScroll`
(`src/components/ui/table-scroll.tsx`), for the live table and its skeleton
alike - never a hand-written `overflow-auto` div; `table-scroll.test.ts` fails
on a raw `role="table"` or an unwrapped `<table>`. `height` picks `fill` (page
table), `capped` (preview, max 24rem) or `auto` (inline, sideways only);
`nativeTable` for a real `<table>`; `bordered={false}` inside a bordered panel. Its scrollbars are Radix overlays that take no width:
a native Windows scrollbar either leaves an empty strip inside the right border
(`scrollbar-gutter: stable`) or narrows every column when rows start to
overflow. A virtualizer's `parentRef` goes on `TableScroll`'s `ref`, which is
the viewport that actually scrolls.

**"Add X" button.** Page header action is always
`<Button asChild><Link>{t("addX")}</Link></Button>` - no size prop, no icon,
label reads "Add X" not "New X".

**Loading states.** Every data-heavy route gets a `loading.tsx` skeleton. CTAs
use `PendingLinkButton`. Action buttons swap both the icon (spinner) and the
label (gerund) while pending, driven by a `pending {id, kind}` state, not a bare
`isPending`.

**Confirmation dialogs.** `ActionButton` is the only one - never hand-roll an
`<AlertDialog>` with a spinner in its footer. Two rules it holds:

*One action, one spinner.* The swap above belongs to the button that RUNS the
action. A button that only opens a dialog is a resting control: disabled while
the action runs (`ActionButton` clones the child and injects that itself),
otherwise unchanged. A second spinner behind the overlay's blur is redundant,
and a label swap there changes the button's width, so the page visibly shifts in
the corner of the user's eye.

*The caller owns `open`.* Closing is part of the result: usually the confirmed
row unmounts and takes the dialog with it, and where the record survives the
caller closes it on the settled frame (`useWhenSettled`). A FAILED action
therefore leaves the dialog open, with the reason in a toast beside it.

**Icon-only buttons.** Always `<IconButton label={...}>`
(`src/components/IconButton.tsx`), never `<Button size="icon">`. The label is
the accessible name AND the tooltip - one string, so they cannot drift; no
native `title`, no separate sr-only span. Desktop shows it on hover and on
keyboard focus; touch shows it on a long press (~500ms) that does not run the
action, a short tap still runs it. ESLint (`no-restricted-syntax`) enforces it.
Agreed exceptions, each with an `eslint-disable` naming the reason: the close X
of dialogs, sheets and drawers, quantity +/-, calendar month arrows - the
symbol is the label, and they keep an sr-only name.

**Layout.** The shell never scrolls horizontally: `overflow-clip` on shell and
main, and `min-w-0` alongside it (clip is not a scroll container, so it does not
get automatic min-size 0). Page blur belongs to dialog/sheet overlays only,
never to `data-scroll-locked`.

**Scrollbars.** One look everywhere, from one source:
`src/lib/scrollbars/scrollbarStyle.ts` holds the CSS for every native scrollbar
(page shells, sidebars, dialogs, textareas, Clerk) and the platform detection.
Every document includes it - both root layouts and `global-error.tsx` via
`<ScrollbarScript />`, the proxy's static 404 (`notFoundResponse`) as a string;
a new document without it fails CI. No scrollbar rule goes in `globals.css`.
`ScrollArea` (`src/components/ui/scroll-area.tsx`) draws the same thumb as an
overlay from the same `--scrollbar-thumb*` tokens. Use
`ScrollArea` wherever the scrollbar's width would show - next to a border or a
sticky header, or above a grid whose columns would jump (product grids, the
public listing shell and its `loading.tsx`); tables get it through `TableScroll`.
Its `ref` is the viewport that scrolls. Never `scrollbar-gutter`: it reserves an
empty strip whenever nothing scrolls. Never set `scrollbar-width` or
`scrollbar-color` on a component: Chromium then ignores the `::-webkit-scrollbar`
rules for that element and draws the Windows arrow scrollbar. The webkit rules
apply only under `html[data-scrollbars="classic"]`, measured before first paint
by `ScrollbarScript` (both root layouts), so macOS and mobile keep their native
overlay - and there `ScrollArea` hides its own bars and hands its viewport back
to the system scrollbar, so a device never mixes two kinds. Both kinds grow the
thumb 6px -> 8px under the pointer inside a fixed 10px lane; keep them in step.
`scrollbars.test.ts` guards all of this.

**Select.** `position="popper"` is the shared default. Do not re-fix width and
overlap per call site.

---

## Working style

- For anything touching more than about three files, enter plan mode first and
  get the plan approved before writing code.
- Feature specs are kept outside this repo. When I point you at one, read it
  fully and treat its OPEN QUESTIONS block as questions to ask, not gaps to fill
  in on your own.
- When asking the user to test something with new data (a tag, a product), give
  concrete example values for every field, including all four translations.
- Ask one question at a time and wait for the answer.
- Migration drift reporting "modified after applied" is almost always a
  duplicate rolled-back row in `_prisma_migrations`. Delete the duplicate row.
  Never run `migrate resolve --rolled-back` on an applied migration.
