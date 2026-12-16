import { describe, expect, it } from "vitest";
import { calculateOrderPricing } from "@/lib/deals";

describe("Deals & Promo Code Pricing", () => {
  it("does not apply retired combo discounts to the current menu", () => {
    const pricing = calculateOrderPricing(
      [
        { productId: 1, unitPrice: 260, quantity: 1 },
        { productId: 16, unitPrice: 700, quantity: 1 }
      ],
      "pickup",
      100
    );

    expect(pricing.subtotal).toBe(960);
    expect(pricing.bundleDiscount).toBe(0);
    expect(pricing.total).toBe(960);
    expect(pricing.appliedBundles).toEqual([]);
  });

  it("applies STEAM10 promo code to the current menu subtotal", () => {
    const pricing = calculateOrderPricing(
      [{ productId: 2, unitPrice: 380, quantity: 2 }],
      "delivery",
      100,
      "steam10"
    );

    expect(pricing.subtotal).toBe(760);
    expect(pricing.promoCode).toBe("STEAM10");
    expect(pricing.promoDiscount).toBe(76);
    expect(pricing.deliveryFee).toBe(100);
    expect(pricing.total).toBe(784);
  });

  it("waives delivery fee with FREEDELIVERY and rejects it for pickup", () => {
    const deliveryPricing = calculateOrderPricing(
      [{ productId: 1, unitPrice: 260, quantity: 1 }],
      "delivery",
      100,
      "FREEDELIVERY"
    );
    expect(deliveryPricing.deliveryFee).toBe(0);
    expect(deliveryPricing.promoDiscount).toBe(100);
    expect(deliveryPricing.total).toBe(260);

    const pickupPricing = calculateOrderPricing(
      [{ productId: 1, unitPrice: 260, quantity: 1 }],
      "pickup",
      100,
      "FREEDELIVERY"
    );
    expect(pickupPricing.promoError).toMatch(/delivery/i);
  });

  it("applies Free Home Delivery automatically on orders Rs. 800+", () => {
    const freeDeliveryPricing = calculateOrderPricing(
      [{ productId: 17, unitPrice: 1200, quantity: 1 }],
      "delivery",
      100
    );
    expect(freeDeliveryPricing.subtotal).toBe(1200);
    expect(freeDeliveryPricing.deliveryFee).toBe(0);
    expect(freeDeliveryPricing.total).toBe(1200);
  });

  it("rejects WELCOME150 when order is below minimum spend", () => {
    const pricing = calculateOrderPricing(
      [{ productId: 1, unitPrice: 260, quantity: 1 }],
      "pickup",
      100,
      "WELCOME150"
    );

    expect(pricing.promoDiscount).toBe(0);
    expect(pricing.promoError).toMatch(/600/);
  });
});
