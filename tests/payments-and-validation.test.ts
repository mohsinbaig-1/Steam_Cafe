import crypto from "crypto";
import { describe, expect, it } from "vitest";
import { parseOrderInput, parseProductId, OrderInputError } from "@/lib/server/orders";
import {
  createCardPaymentIntent,
  PaymentError,
  verifyCardPaymentIntent,
  verifyStripeWebhookSignature
} from "@/lib/server/payments";

describe("Order Input & Card Payment Verification", () => {
  it("parses valid delivery order input with promoCode and paymentIntentId", () => {
    const parsed = parseOrderInput({
      items: [{ productId: 1, quantity: 2 }],
      fulfillment: {
        type: "delivery",
        name: "Ali Khan",
        phone: "03001234567",
        address: "House 12, Street 4",
        city: "Lahore",
        area: "Gulberg"
      },
      paymentMethod: "card",
      promoCode: " steam10 ",
      paymentIntentId: "pi_sandbox_test",
      notes: "Extra spicy"
    });

    expect(parsed.promoCode).toBe("STEAM10");
    expect(parsed.paymentIntentId).toBe("pi_sandbox_test");
    expect(parsed.items).toHaveLength(1);
  });

  it("rejects duplicate product IDs and invalid product IDs", () => {
    expect(() =>
      parseOrderInput({
        items: [
          { productId: 1, quantity: 1 },
          { productId: 1, quantity: 2 }
        ],
        fulfillment: { type: "pickup", branch: "main" },
        paymentMethod: "cash"
      })
    ).toThrow(OrderInputError);

    expect(() => parseProductId("0")).toThrow(OrderInputError);
    expect(parseProductId("7")).toBe(7);
  });

  it("creates and verifies a signed sandbox card payment intent and detects amount tampering", async () => {
    process.env.JWT_SECRET = "unit-test-secret-key-at-least-32-chars-long";
    delete process.env.STRIPE_SECRET_KEY;

    const intent = await createCardPaymentIntent({
      userId: "user-123",
      amount: 1499,
      card: {
        cardNumber: "4242 4242 4242 4242",
        expiry: "12/29",
        cvc: "123",
        holderName: "Ali Khan"
      }
    });

    expect(intent.mode).toBe("sandbox");
    expect(intent.cardLast4).toBe("4242");

    const verified = await verifyCardPaymentIntent({
      paymentIntentId: intent.paymentIntentId,
      userId: "user-123",
      expectedAmount: 1499
    });
    expect(verified).toEqual({ verified: true, status: "paid", cardLast4: "4242" });

    await expect(
      verifyCardPaymentIntent({
        paymentIntentId: intent.paymentIntentId,
        userId: "user-123",
        expectedAmount: 500
      })
    ).rejects.toThrow(PaymentError);
  });

  it("verifies Stripe webhook HMAC signatures accurately", () => {
    const payload = JSON.stringify({ type: "payment_intent.succeeded" });
    const secret = "whsec_test_secret";
    const ts = "1700000000";
    const sig = crypto
      .createHmac("sha256", secret)
      .update(`${ts}.${payload}`)
      .digest("hex");

    expect(verifyStripeWebhookSignature(payload, `t=${ts},v1=${sig}`, secret)).toBe(true);
    expect(verifyStripeWebhookSignature(payload, `t=${ts},v1=bad`, secret)).toBe(false);
  });
});
