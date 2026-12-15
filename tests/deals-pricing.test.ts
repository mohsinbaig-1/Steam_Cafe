import { describe, expect, it } from "vitest";
import { calculateOrderPricing } from "@/lib/deals";

describe("Deals & Promo Code Pricing", () => {
  it("applies the Steam Family Deal bundle discount so total before delivery equals Rs. 1,499", () => {
    const pricing = calculateOrderPricing(
      [
        { productId: 1, unitPrice: 499, quantity: 1 }, // Steam Zinger Burger
        { productId: 5, unitPrice: 899, quantity: 1 }, // Steam Special Pizza
        { productId: 11, unitPrice: 399, quantity: 1 }, // Loaded Fries
        { productId: 14, unitPrice: 120, quantity: 2 } // 2x Cold Drink
      ],
      "pickup",
      100
    );

    expect(pricing.subtotal).toBe(2037);
    expect(pricing.bundleDiscount).toBe(538);
    expect(pricing.total).toBe(1499);
    expect(pricing.appliedBundles[0]?.title).toBe("Steam Family Deal");
  });

  it("stacks STEAM10 promo code on top of discounted subtotal", () => {
    const pricing = calculateOrderPricing(
      [{ productId: 2, unitPrice: 599, quantity: 2 }],
      "delivery",
      100,
      "steam10"
    );

    expect(pricing.subtotal).toBe(1198);
    expect(pricing.promoCode).toBe("STEAM10");
    expect(pricing.promoDiscount).toBe(120);
    expect(pricing.deliveryFee).toBe(100);
    expect(pricing.total).toBe(1178);
  });

  it("waives delivery fee with FREEDELIVERY and rejects it for pickup", () => {
    const deliveryPricing = calculateOrderPricing(
      [{ productId: 1, unitPrice: 499, quantity: 1 }],
      "delivery",
      100,
      "FREEDELIVERY"
    );
    expect(deliveryPricing.deliveryFee).toBe(0);
    expect(deliveryPricing.promoDiscount).toBe(100);
    expect(deliveryPricing.total).toBe(499);

    const pickupPricing = calculateOrderPricing(
      [{ productId: 1, unitPrice: 499, quantity: 1 }],
      "pickup",
      100,
      "FREEDELIVERY"
    );
    expect(pickupPricing.promoError).toMatch(/delivery/i);
  });

  it("rejects WELCOME150 when order is below minimum spend", () => {
    const pricing = calculateOrderPricing(
      [{ productId: 1, unitPrice: 499, quantity: 1 }],
      "pickup",
      100,
      "WELCOME150"
    );

    expect(pricing.promoDiscount).toBe(0);
    expect(pricing.promoError).toMatch(/600/);
  });
});
