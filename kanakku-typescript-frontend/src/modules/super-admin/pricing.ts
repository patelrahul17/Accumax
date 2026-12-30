import type { CatalogItem, PricingRate } from "./types";

export type PricingCategory = "Modules" | "Submodules" | "Features";

export function defaultPricingRate(
  category: PricingCategory,
  item: CatalogItem,
  index = 0,
): PricingRate {
  if (item.monthlyPrice !== undefined || item.yearlyPrice !== undefined) {
    const monthly = item.monthlyPrice ?? item.price ?? 0;
    return { monthly, yearly: item.yearlyPrice ?? monthly * 10 };
  }

  if (category === "Modules") {
    const monthly = [499, 699, 599, 399][index] ?? 499;
    const yearly = [4990, 6990, 5990, 3990][index] ?? 4990;
    return { monthly, yearly };
  }

  if (category === "Submodules") return { monthly: 99, yearly: 990 };

  const monthly = item.price ?? 0;
  return { monthly, yearly: monthly * 10 };
}
