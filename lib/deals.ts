export interface DealBundleItem {
  productId: number;
  quantity: number;
}

export interface DealBundle {
  id: string;
  title: string;
  tag: string;
  description: string;
  emoji: string;
  bundlePrice: number;
  originalPrice: number;
  items: DealBundleItem[];
}

export interface PromoCodeDefinition {
  code: string;
  description: string;
  type: "percent" | "fixed" | "free_delivery";
  value: number;
  minSubtotal?: number;
  maxDiscount?: number;
}

export const DEAL_BUNDLES: DealBundle[] = [
  {
    id: "family-deal",
    title: "Steam Family Deal",
    tag: "FAMILY FAVOURITE",
    description: "Steam Zinger Burger, Steam Special Pizza, Loaded Fries and two Cold Drinks.",
    emoji: "🍔 🍕 🍟 🥤",
    bundlePrice: 1499,
    originalPrice: 2037,
    items: [
      { productId: 1, quantity: 1 },
      { productId: 5, quantity: 1 },
      { productId: 11, quantity: 1 },
      { productId: 14, quantity: 2 }
    ]
  },
  {
    id: "duo-zinger-combo",
    title: "Duo Zinger Combo",
    tag: "BEST VALUE",
    description: "Two Steam Zinger Burgers and two chilled Cold Drinks made for sharing.",
    emoji: "🍔 🍔 🥤",
    bundlePrice: 999,
    originalPrice: 1238,
    items: [
      { productId: 1, quantity: 2 },
      { productId: 14, quantity: 2 }
    ]
  }
];

export const PROMO_CODES: Record<string, PromoCodeDefinition> = {
  STEAM10: {
    code: "STEAM10",
    description: "10% off your order (up to Rs. 500)",
    type: "percent",
    value: 10,
    maxDiscount: 500
  },
  WELCOME150: {
    code: "WELCOME150",
    description: "Rs. 150 off on orders Rs. 600+",
    type: "fixed",
    value: 150,
    minSubtotal: 600
  },
  FREEDELIVERY: {
    code: "FREEDELIVERY",
    description: "Free delivery (saves Rs. 100)",
    type: "free_delivery",
    value: 100
  }
};

export interface PricedLineItem {
  productId: number;
  unitPrice: number;
  quantity: number;
}

export interface OrderPricingResult {
  subtotal: number;
  bundleDiscount: number;
  appliedBundles: Array<{ id: string; title: string; count: number; savings: number }>;
  promoDiscount: number;
  promoCode: string;
  discount: number;
  deliveryFee: number;
  total: number;
  promoError?: string;
}

/**
 * Calculates subtotal, automatic bundle discounts, promo discounts, delivery fee, and total.
 * Shared across checkout UI and order creation API so pricing is deterministic and tamper-proof.
 */
export function calculateOrderPricing(
  items: PricedLineItem[],
  fulfillmentType: "delivery" | "pickup",
  baseDeliveryFee: number,
  rawPromoCode?: string | null
): OrderPricingResult {
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  // Track remaining quantities to greedily apply best-value bundles
  const remaining = new Map<number, number>();
  const unitPrices = new Map<number, number>();
  for (const item of items) {
    remaining.set(item.productId, (remaining.get(item.productId) ?? 0) + item.quantity);
    unitPrices.set(item.productId, item.unitPrice);
  }

  let bundleDiscount = 0;
  const appliedBundles: Array<{ id: string; title: string; count: number; savings: number }> = [];

  for (const bundle of DEAL_BUNDLES) {
    let bundleCount = 0;
    let thisBundleSavings = 0;
    while (
      bundle.items.every(
        (req) => (remaining.get(req.productId) ?? 0) >= req.quantity
      )
    ) {
      // Only apply bundle if every item in the bundle is present and its sum > bundlePrice
      const regularBundleSum = bundle.items.reduce(
        (sum, req) => sum + (unitPrices.get(req.productId) ?? 0) * req.quantity,
        0
      );
      const singleSavings = Math.max(0, regularBundleSum - bundle.bundlePrice);
      if (singleSavings <= 0) break;

      for (const req of bundle.items) {
        remaining.set(req.productId, (remaining.get(req.productId) ?? 0) - req.quantity);
      }
      bundleCount += 1;
      thisBundleSavings += singleSavings;
      bundleDiscount += singleSavings;
    }

    if (bundleCount > 0) {
      appliedBundles.push({
        id: bundle.id,
        title: bundle.title,
        count: bundleCount,
        savings: thisBundleSavings
      });
    }
  }

  let deliveryFee = fulfillmentType === "delivery" && subtotal > 0 ? baseDeliveryFee : 0;
  let promoDiscount = 0;
  let promoCode = "";
  let promoError: string | undefined;

  const normalizedCode = rawPromoCode?.trim().toUpperCase() || "";
  if (normalizedCode) {
    const promo = PROMO_CODES[normalizedCode];
    if (!promo) {
      promoError = `Promo code "${normalizedCode}" is invalid or expired.`;
    } else {
      const discountedSubtotal = Math.max(0, subtotal - bundleDiscount);
      if (promo.minSubtotal && discountedSubtotal < promo.minSubtotal) {
        promoError = `Promo code "${normalizedCode}" requires an order of at least Rs. ${promo.minSubtotal}.`;
      } else if (promo.type === "free_delivery") {
        if (fulfillmentType !== "delivery") {
          promoError = `Promo code "${normalizedCode}" only applies to delivery orders.`;
        } else {
          promoCode = promo.code;
          promoDiscount = Math.min(deliveryFee, promo.value);
          deliveryFee = Math.max(0, deliveryFee - promoDiscount);
        }
      } else if (promo.type === "percent") {
        promoCode = promo.code;
        const raw = Math.round((discountedSubtotal * promo.value) / 100);
        promoDiscount = promo.maxDiscount ? Math.min(raw, promo.maxDiscount) : raw;
      } else if (promo.type === "fixed") {
        promoCode = promo.code;
        promoDiscount = Math.min(discountedSubtotal, promo.value);
      }
    }
  }

  // Keep total discount separate from delivery fee waiver (deliveryFee already reduced above)
  const itemDiscount = bundleDiscount + (promoCode === "FREEDELIVERY" ? 0 : promoDiscount);
  const total = Math.max(0, subtotal - itemDiscount) + deliveryFee;

  return {
    subtotal,
    bundleDiscount,
    appliedBundles,
    promoDiscount,
    promoCode,
    discount: bundleDiscount + promoDiscount,
    deliveryFee,
    total,
    ...(promoError ? { promoError } : {})
  };
}
