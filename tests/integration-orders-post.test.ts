import { beforeEach, describe, expect, it, vi } from "vitest";

const mockProductFind = vi.fn();
const mockInventoryFindOneAndUpdate = vi.fn();
const mockOrderInit = vi.fn().mockResolvedValue(undefined);
const mockOrderFindOne = vi.fn();
const mockOrderFind = vi.fn();
const mockOrderCreate = vi.fn();

const mockCheckRateLimit = vi.fn();
const mockGetCache = vi.fn();
const mockSetCache = vi.fn().mockResolvedValue(true);
const mockDeleteCache = vi.fn().mockResolvedValue(true);
const mockDeleteCachePattern = vi.fn().mockResolvedValue(1);
const mockGetOrSetCache = vi.fn();
const mockAcquireLock = vi.fn();
const mockReleaseLock = vi.fn().mockResolvedValue(true);
const mockPublishOrderEvent = vi.fn().mockResolvedValue(undefined);
const mockVerifyCardPaymentIntent = vi.fn();

vi.mock("@/lib/server/db", () => ({
  connectToDatabase: vi.fn().mockResolvedValue(undefined)
}));

vi.mock("@/lib/server/catalog", () => ({
  ensureCatalogAndInventory: vi.fn().mockResolvedValue(undefined)
}));

vi.mock("@/lib/server/transactions", () => ({
  runWithTransactionFallback: vi.fn(async (work: () => Promise<unknown>) => work())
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
  getCache: mockGetCache,
  setCache: mockSetCache,
  deleteCache: mockDeleteCache,
  deleteCachePattern: mockDeleteCachePattern,
  getOrSetCache: mockGetOrSetCache,
  acquireDistributedLock: mockAcquireLock,
  releaseDistributedLock: mockReleaseLock,
  publishOrderEvent: mockPublishOrderEvent
}));

vi.mock("@/lib/server/payments", () => {
  class PaymentError extends Error {
    readonly status: number;
    constructor(message: string, status = 400) {
      super(message);
      this.status = status;
    }
  }
  return {
    PaymentError,
    verifyCardPaymentIntent: mockVerifyCardPaymentIntent
  };
});

vi.mock("@/models/Product", () => ({
  ProductModel: { find: mockProductFind }
}));

vi.mock("@/models/Inventory", () => ({
  InventoryModel: { findOneAndUpdate: mockInventoryFindOneAndUpdate }
}));

vi.mock("@/models/Order", () => ({
  OrderModel: {
    init: mockOrderInit,
    findOne: mockOrderFindOne,
    find: mockOrderFind,
    create: mockOrderCreate
  }
}));

describe("Integration: Orders Creation, Idempotency & Retrieval (/api/v1/orders)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckRateLimit.mockResolvedValue({ allowed: true, remaining: 9 });
    mockGetCache.mockResolvedValue(null);
    mockAcquireLock.mockResolvedValue(true);
    mockOrderFindOne.mockReturnValue({ lean: vi.fn().mockResolvedValue(null) });
  });

  it("replays cached order immediately from Redis when Idempotency-Key matches", async () => {
    const { authenticateRequest } = await import("@/lib/server/auth");
    vi.mocked(authenticateRequest).mockResolvedValue({ id: "u1", role: "customer" });

    const cachedOrder = { _id: "ord-cached", total: 560, status: "Pending" };
    mockGetCache.mockResolvedValueOnce(cachedOrder);

    const { POST } = await import("@/app/api/v1/orders/route");
    const res = await POST(
      new Request("http://localhost/api/v1/orders", {
        method: "POST",
        headers: { "Idempotency-Key": "idem-123" },
        body: JSON.stringify({})
      })
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(cachedOrder);
    expect(mockOrderCreate).not.toHaveBeenCalled();
  });

  it("returns 409 when distributed lock is already held by concurrent submission", async () => {
    const { authenticateRequest } = await import("@/lib/server/auth");
    vi.mocked(authenticateRequest).mockResolvedValue({ id: "u1", role: "customer" });
    mockAcquireLock.mockResolvedValueOnce(false);

    const { POST } = await import("@/app/api/v1/orders/route");
    const res = await POST(
      new Request("http://localhost/api/v1/orders", {
        method: "POST",
        headers: { "Idempotency-Key": "idem-lock" },
        body: JSON.stringify({})
      })
    );

    expect(res.status).toBe(409);
  });

  it("creates a verified card order with promo discount, decrements inventory, invalidates cache, and publishes SSE", async () => {
    const { authenticateRequest } = await import("@/lib/server/auth");
    vi.mocked(authenticateRequest).mockResolvedValue({ id: "u1", role: "customer" });

    mockProductFind.mockReturnValue({
      lean: vi.fn().mockResolvedValue([
        { productId: 4, name: "Tower Burger", price: 560, available: true },
        { productId: 1, name: "Chicken Burger", price: 260, available: true }
      ])
    });
    mockVerifyCardPaymentIntent.mockResolvedValue({
      verified: true,
      status: "paid",
      cardLast4: "4242"
    });
    mockInventoryFindOneAndUpdate.mockResolvedValue({ availableQuantity: 90 });

    const createdDoc = {
      _id: "ord-new-1",
      userId: "u1",
      subtotal: 820,
      promoDiscount: 82,
      promoCode: "STEAM10",
      deliveryFee: 0,
      total: 738,
      paymentMethod: "card",
      paymentStatus: "paid",
      cardLast4: "4242",
      status: "Pending"
    };
    mockOrderCreate.mockResolvedValue([createdDoc]);

    const { POST } = await import("@/app/api/v1/orders/route");
    const res = await POST(
      new Request("http://localhost/api/v1/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "idem-card-1"
        },
        body: JSON.stringify({
          items: [
            { productId: 4, quantity: 1 },
            { productId: 1, quantity: 1 }
          ],
          fulfillment: {
            type: "delivery",
            name: "Ayesha",
            phone: "0308-6993111",
            address: "Main Road",
            city: "Sahiwal",
            area: "Kameer"
          },
          paymentMethod: "card",
          promoCode: "STEAM10",
          paymentIntentId: "pi_sandbox_738_4242_abc_sig"
        })
      })
    );

    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.total).toBe(738);
    expect(json.paymentStatus).toBe("paid");

    // Subtotal 820 >= 800 qualifies for Free Home Delivery; STEAM10 takes 10% (82) => total 738
    expect(mockVerifyCardPaymentIntent).toHaveBeenCalledWith({
      paymentIntentId: "pi_sandbox_738_4242_abc_sig",
      userId: "u1",
      expectedAmount: 738
    });

    // Sorted productId decrements: 1 then 4
    expect(mockInventoryFindOneAndUpdate).toHaveBeenNthCalledWith(
      1,
      { productId: 1, availableQuantity: { $gte: 1 } },
      { $inc: { availableQuantity: -1 } },
      expect.any(Object)
    );
    expect(mockInventoryFindOneAndUpdate).toHaveBeenNthCalledWith(
      2,
      { productId: 4, availableQuantity: { $gte: 1 } },
      { $inc: { availableQuantity: -1 } },
      expect.any(Object)
    );

    expect(mockDeleteCachePattern).toHaveBeenCalledWith("cache:products:*");
    expect(mockPublishOrderEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: "order.created", userId: "u1" })
    );
    expect(mockReleaseLock).toHaveBeenCalledWith("lock:order:u1:idem-card-1");
  });

  it("returns 409 when stock is insufficient during checkout", async () => {
    const { authenticateRequest } = await import("@/lib/server/auth");
    vi.mocked(authenticateRequest).mockResolvedValue({ id: "u1", role: "customer" });

    mockProductFind.mockReturnValue({
      lean: vi.fn().mockResolvedValue([
        { productId: 4, name: "Tower Burger", price: 560, available: true }
      ])
    });
    mockInventoryFindOneAndUpdate.mockResolvedValue(null);

    const { POST } = await import("@/app/api/v1/orders/route");
    const res = await POST(
      new Request("http://localhost/api/v1/orders", {
        method: "POST",
        headers: { "Idempotency-Key": "idem-oos" },
        body: JSON.stringify({
          items: [{ productId: 4, quantity: 5 }],
          fulfillment: { type: "pickup", branch: "kameer" },
          paymentMethod: "cash"
        })
      })
    );

    expect(res.status).toBe(409);
    expect(mockOrderCreate).not.toHaveBeenCalled();
    expect(mockReleaseLock).toHaveBeenCalled();
  });

  it("scopes GET /api/v1/orders to customer cache vs live staff feed", async () => {
    const { authenticateRequest } = await import("@/lib/server/auth");
    const { GET } = await import("@/app/api/v1/orders/route");

    vi.mocked(authenticateRequest).mockResolvedValue({ id: "cust-9", role: "customer" });
    mockGetOrSetCache.mockResolvedValueOnce([{ _id: "o1", userId: "cust-9" }]);

    const custRes = await GET(new Request("http://localhost/api/v1/orders"));
    expect(custRes.status).toBe(200);
    expect(mockGetOrSetCache).toHaveBeenCalledWith(
      "cache:orders:user:cust-9",
      expect.any(Function),
      30
    );

    vi.mocked(authenticateRequest).mockResolvedValue({ id: "admin-1", role: "admin" });
    mockOrderFind.mockReturnValue({
      sort: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue([{ _id: "o1" }, { _id: "o2" }])
      })
    });

    const adminRes = await GET(new Request("http://localhost/api/v1/orders"));
    expect(adminRes.status).toBe(200);
    expect(await adminRes.json()).toHaveLength(2);
  });
});
