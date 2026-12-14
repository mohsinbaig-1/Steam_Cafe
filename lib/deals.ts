import { getProduct } from "@/lib/products";
import type { Deal } from "@/types";

export const DEALS: Deal[] = [
  {
    id: "family-deal",
    name: "Steam Family Deal",
    badge: "FAMILY FAVOURITE",
    emoji: "🍔 🍟 🥤",
    description: "Steam Zinger Burger, Steam Special Pizza, Loaded Fries and two Cold Drinks.",
    dealPrice: 1499,
    items: [
      { productId: 1, quantity: 1 },
      { productId: 5, quantity: 1 },
      { productId: 11, quantity: 1 },
      { productId: 14, quantity: 2 }
    ]
  },
  {
    id: "zinger-duo",
    name: "Zinger Duo Combo",
    badge: "BEST VALUE",
    emoji: "🍔 🍔 🍟",
    description: "Two Steam Zinger Burgers, Loaded Fries and two Cold Drinks.",
    dealPrice: 1299,
    items: [
      { productId: 1, quantity: 2 },
      { productId: 11, quantity: 1 },
      { productId: 14, quantity: 2 }
    ]
  },
  {
    id: "pizza-party",
    name: "Pizza Feast Deal",
    badge: "SHAREABLE",
    emoji: "🍕 🍟 🍋",
    description: "Chicken Fajita Pizza, Cheese Lovers Pizza, Cheese Fries and two Fresh Lemonades.",
    dealPrice: 2199,
    items: [
      { productId: 6, quantity: 1 },
      { productId: 7, quantity: 1 },
      { productId: 13, quantity: 1 },
      { productId: 15, quantity: 2 }
    ]
  }
];

export function getDealRegularPrice(deal: Deal, unitPriceById?: Map<number, number>): number {
  return deal.items.reduce((sum, item) => {
    const price = unitPriceById?.get(item.productId) ?? getProduct(item.productId)?.price ?? 0;
    return sum + price * item.quantity;
  }, 0);
}

export interface DealSummary {
  discount: number;
  appliedDeals: string[];
}

export function calculateDealSummary(
  items: Array<{ productId: number; quantity: number; unitPrice?: number }>
): DealSummary {
  const remaining = new Map<number, number>();
  const unitPriceById = new Map<number, number>();

  for (const item of items) {
    if (item.quantity <= 0) continue;
    remaining.set(item.productId, (remaining.get(item.productId) ?? 0) + item.quantity);
    if (typeof item.unitPrice === "number") {
      unitPriceById.set(item.productId, item.unitPrice);
    }
  }

  const dealsBySavings = DEALS.map((deal) => ({
    deal,
    savings: Math.max(0, getDealRegularPrice(deal, unitPriceById) - deal.dealPrice)
  }))
    .filter((entry) => entry.savings > 0)
    .sort((a, b) => b.savings - a.savings);

  let discount = 0;
  const appliedDeals: string[] = [];

  for (const { deal, savings } of dealsBySavings) {
    while (deal.items.every((req) => (remaining.get(req.productId) ?? 0) >= req.quantity)) {
      for (const req of deal.items) {
        remaining.set(req.productId, (remaining.get(req.productId) ?? 0) - req.quantity);
      }
      discount += savings;
      appliedDeals.push(deal.name);
    }
  }

  return { discount, appliedDeals };
}
