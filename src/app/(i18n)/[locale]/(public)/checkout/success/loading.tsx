import { getLocale, getTranslations } from "next-intl/server";
import { getPathname } from "@/i18n/navigation";
import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import { Footer } from "@/components/layout/footer";
import { CheckoutSuccessSkeleton } from "@/features/cart/components/CheckoutSuccessSkeleton";

/**
 * The order-confirmation page resolves the Stripe session and loads the order
 * before it renders anything, which is the slowest moment in the purchase flow
 * and the one where a frozen screen reads as "did my payment go through?".
 *
 * The page itself returns a FRAGMENT - the `(public)` layout's <main> is the
 * flex column - so this must too. Wrapping it in another `flex-1 flex flex-col`
 * div would have added a nesting level the real page does not have.
 *
 * The body is <CheckoutSuccessSkeleton>: the page's own cards with their
 * real labels, and the rows the order has when the checkout handed them over.
 */
export default async function CheckoutSuccessLoading() {
  const tCrumbs = await getTranslations("breadcrumbs");
  const locale = await getLocale();
  return (
    <>
      <div className="shrink-0 px-6 pt-2 sticky-header-bg">
        {/* The trail is static copy, so it is the real one: bars of guessed
            widths put every chevron in the wrong place and never wrapped. */}
        <Breadcrumbs
          items={[
            { name: tCrumbs("home"), href: getPathname({ href: "/", locale }) },
            { name: tCrumbs("checkout"), href: getPathname({ href: "/checkout", locale }) },
            { name: tCrumbs("orderConfirmation"), href: getPathname({ href: "/checkout", locale }) },
          ]}
          seo={false}
        />
      </div>
      <div className="flex-1 overflow-y-auto min-h-0 flex flex-col">
        <CheckoutSuccessSkeleton />
        <Footer />
      </div>
    </>
  );
}
