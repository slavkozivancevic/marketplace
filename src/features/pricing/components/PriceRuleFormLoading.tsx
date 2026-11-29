import type { PricingScope } from "./PriceRulesScreens";
import { PricingLoadingHeader } from "./PricingLoadingHeader";
import { PriceRuleFormSkeleton } from "./PriceRuleFormSkeleton";

/**
 * Route skeleton for the price-rule create and edit pages: the header here,
 * the form body in <PriceRuleFormSkeleton>, which draws the rows of the exact
 * rule being opened when the rules table handed its shape over on the click.
 */
export function PriceRuleFormLoading({
  scope,
  mode,
}: {
  scope: PricingScope;
  mode: "create" | "edit";
}) {
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <PricingLoadingHeader scope={scope} page={mode} />
      <div className="flex-1 overflow-y-auto min-h-0 px-6 pb-6">
        <PriceRuleFormSkeleton mode={mode} />
      </div>
    </div>
  );
}
