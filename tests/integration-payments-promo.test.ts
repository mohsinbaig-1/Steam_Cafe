import crypto from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockProductFind = vi.fn();
const mockOrderFindOneAndUpdate = vi.fn();
const mockCheckRateLimit = vi.fn().mockResolvedValue({ allowed: true, remaining: 10 });
const mockDeleteCache = vi.fn().mockResolvedValue(true);
const mockSetCache = vi.fn().mockResolvedValue(true);
const mockPublishOrderEvent = vi.fn().mockResolvedValue(undefined);
const mockSubscribeOrderEvents = vi.fn();

vi.mock("@/lib/server/db", () => ({
  connectToDatabase: vi.fn().mockResolvedValue(undefined)
}));

vi.mock("@/lib/server/catalog", () => ({
  ensureCatalogAndInventory: vi.fn().mockResolvedValue(undefined)
}));

vi.mock("@/lib/server/auth", () => {
  class AuthenticationError extends Error {
    readonly status = 401;
  }
  class AuthorizationError extends Error {
    readonly status = 403;
  }
  return {
    AuthenticationError,
    AuthorizationError,
    authenticateRequest: vi.fn()
  };
});

vi.mock("@/lib/server/redis", () => ({
  checkRateLimit: mockCheckRateLimit,
  deleteCache: mockDeleteCache,
  setCache: mockSetCache,
  publishOrderEvent: mockPublishOrderEvent,
  subscribeOrderEvents: mockSubscribeOrderEvents
}));

vi.mock("@/models/Product", () => ({
  ProductModel: { find: mockProductFind }
}));

vi.mock("@/models/Order", () => ({
  OrderModel: { findOneAndUpdate: mockOrderFindOneAndUpdate }
}));

describe("Integration: Promo Validation, Payment Intents, Webhooks & SSE Stream", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.JWT_SECRET = "integration-test-secret-key-32-chars-min";
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
  });

  it("POST /api/v1/promo/validate returns server-calculated discounts and rejects invalid codes", async () => {
    mockProductFind.mockReturnValue({
      lean: vi.fn().mockResolvedValue([{ productId: 2, price: 380 }])
    });

    const { POST } = await import("@/app/api/v1/promo/validate/route");
    const validRes = await POST(
      new Request("http://localhost/api/v1/promo/validate", {
        method: "POST",
        body: JSON.stringify({
          items: [{ productId: 2, quantity: 2 }],
          fulfillmentType: "delivery",
          promoCode: "STEAM10"
        })
      })
    );
    expect(validRes.status).toBe(200);
    const validJson = await validRes.json();
    expect(validJson.promoDiscount).toBe(76);
    expect(validJson.total).toBe(784);

    const invalidRes = await POST(
      new Request("http://localhost/api/v1/promo/validate", {
        method: "POST",
        body: JSON.stringify({
          items: [{ productId: 2, quantity: 2 }],
          fulfillmentType: "delivery",
          promoCode: "FAKE99"
        })
      })
    );
    expect(invalidRes.status).toBe(400);
  });

  it("POST /api/v1/payments/create-intent creates sandbox PaymentIntent matching server total", async () => {
    const { authenticateRequest } = await import("@/lib/server/auth");
    vi.mocked(authenticateRequest).mockResolvedValueOnce({ id: "u-pay", role: "customer" });

    mockProductFind.mockReturnValue({
      lean: vi.fn().mockResolvedValue([{ productId: 4, price: 560 }])
    });

    const { POST } = await import("@/app/api/v1/payments/create-intent/route");
    const res = await POST(
      new Request("http://localhost/api/v1/payments/create-intent", {
        method: "POST",
        body: JSON.stringify({
          items: [{ productId: 4, quantity: 1 }],
          fulfillmentType: "delivery",
          card: {
            holderName: "Test User",
            cardNumber: "4242 4242 4242 4242",
            expiry: "12/29",
            cvc: "123"
          }
        })
      })
    );

    expect(res.status).toBe(201);
    const json = await res.json();
    // 560 + 100 delivery (< 800) = 660
    expect(json.amount).toBe(660);
    expect(json.mode).toBe("sandbox");
    expect(json.paymentIntentId).toMatch(/^pi_sandbox_660_4242_/);
  });

  it("POST /api/v1/payments/webhook verifies Stripe signature and marks order paid + emits SSE", async () => {
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_integration_secret";
    const payload = JSON.stringify({
      type: "payment_intent.succeeded",
      data: { object: { id: "pi_stripe_123" } }
    });
    const ts = "1700000000";
    const sig = crypto
      .createHmac("sha256", "whsec_integration_secret")
      .update(`${ts}.${payload}`)
      .digest("hex");

    mockOrderFindOneAndUpdate.mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        _id: "ord-stripe-1",
        userId: "u-1",
        paymentStatus: "paid"
      })
    });

    const { POST } = await import("@/app/api/v1/payments/webhook/route");
    const badRes = await POST(
      new Request("http://localhost/api/v1/payments/webhook", {
        method: "POST",
        headers: { "stripe-signature": `t=${ts},v1=wrong` },
        body: payload
      })
    );
    expect(badRes.status).toBe(400);

    const okRes = await POST(
      new Request("http://localhost/api/v1/payments/webhook", {
        method: "POST",
        headers: { "stripe-signature": `t=${ts},v1=${sig}` },
        body: payload
      })
    );
    expect(okRes.status).toBe(200);
    expect(mockPublishOrderEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: "order.updated", userId: "u-1" })
    );
  });

  it("GET /api/v1/orders/stream filters SSE events per customer and delivers all to staff", async () => {
    const { authenticateRequest } = await import("@/lib/server/auth");
    vi.mocked(authenticateRequest).mockResolvedValueOnce({ id: "cust-1", role: "customer" });

    let capturedListener: ((e: unknown) => void) | null = null;
    const unsubscribeMock = vi.fn();
    mockSubscribeOrderEvents.mockImplementation((listener: (e: unknown) => void) => {
      capturedListener = listener;
      return unsubscribeMock;
    });

    const abortController = new AbortController();
    const { GET } = await import("@/app/api/v1/orders/stream/route");
    const res = await GET(
      new Request("http://localhost/api/v1/orders/stream", {
        signal: abortController.signal
      })
    );

    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();

    const firstChunk = await reader.read();
    expect(decoder.decode(firstChunk.value)).toContain("event: connected");

    // Event for another customer should be ignored; event for cust-1 should be streamed
    capturedListener!({
      type: "order.updated",
      order: { _id: "other" },
      userId: "cust-2",
      timestamp: new Date().toISOString()
    });
    capturedListener!({
      type: "order.updated",
      order: { _id: "mine", status: "Preparing" },
      userId: "cust-1",
      timestamp: new Date().toISOString()
    });

    const secondChunk = await reader.read();
    const text = decoder.decode(secondChunk.value);
    expect(text).toContain("event: order.updated");
    expect(text).toContain("mine");
    expect(text).not.toContain("other");

    abortController.abort();
    expect(unsubscribeMock).toHaveBeenCalled();
  });
});
