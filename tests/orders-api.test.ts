import { beforeEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";

const mockOrderFindById = vi.fn();
const mockOrderFindOneAndUpdate = vi.fn();
const mockOrderFindByIdAndUpdate = vi.fn();
const mockInventoryFindOneAndUpdate = vi.fn();
const mockPublishOrderEvent = vi.fn().mockResolvedValue(undefined);
const mockDeleteCache = vi.fn().mockResolvedValue(true);
const mockDeleteCachePattern = vi.fn().mockResolvedValue(1);
const mockSetCache = vi.fn().mockResolvedValue(true);
const mockRefundPaymentIntent = vi.fn().mockResolvedValue(true);

vi.mock("@/lib/server/db", () => ({
  connectToDatabase: vi.fn().mockResolvedValue(undefined)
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
  deleteCache: mockDeleteCache,
  deleteCachePattern: mockDeleteCachePattern,
  getOrSetCache: vi.fn(),
  publishOrderEvent: mockPublishOrderEvent,
  setCache: mockSetCache
}));

vi.mock("@/lib/server/payments", () => ({
  refundPaymentIntent: mockRefundPaymentIntent
}));

vi.mock("@/models/Order", () => ({
  OrderModel: {
    findById: mockOrderFindById,
    findOneAndUpdate: mockOrderFindOneAndUpdate,
    findByIdAndUpdate: mockOrderFindByIdAndUpdate
  }
}));

vi.mock("@/models/Inventory", () => ({
  InventoryModel: {
    findOneAndUpdate: mockInventoryFindOneAndUpdate
  }
}));

describe("Order Cancellation & Inventory Restoration API", () => {
  const validOrderId = new Types.ObjectId().toString();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows a customer to cancel their own Pending order and restores inventory + refunds paid card", async () => {
    const { authenticateRequest } = await import("@/lib/server/auth");
    vi.mocked(authenticateRequest).mockResolvedValue({
      id: "cust-1",
      role: "customer",
      email: "cust@example.com"
    });

    const existingOrder = {
      _id: validOrderId,
      userId: "cust-1",
      status: "Pending",
      paymentMethod: "card",
      paymentStatus: "paid",
      paymentIntentId: "pi_sandbox_test",
      items: [
        { productId: 5, quantity: 1 },
        { productId: 1, quantity: 2 }
      ]
    };

    const cancelledOrder = {
      ...existingOrder,
      status: "Cancelled",
      paymentStatus: "refunded"
    };

    mockOrderFindById.mockReturnValue({
      lean: vi.fn().mockResolvedValue(existingOrder)
    });
    mockOrderFindOneAndUpdate.mockReturnValue({
      lean: vi.fn().mockResolvedValue(cancelledOrder)
    });
    mockInventoryFindOneAndUpdate.mockResolvedValue({});

    const { PATCH } = await import("@/app/api/v1/orders/[id]/route");
    const response = await PATCH(
      new Request(`http://localhost/api/v1/orders/${validOrderId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "Cancelled" })
      }),
      { params: { id: validOrderId } }
    );

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.status).toBe("Cancelled");
    expect(json.paymentStatus).toBe("refunded");

    // Inventory restored in productId ascending order (1 then 5)
    expect(mockInventoryFindOneAndUpdate).toHaveBeenNthCalledWith(
      1,
      { productId: 1 },
      { $inc: { availableQuantity: 2 } },
      expect.any(Object)
    );
    expect(mockInventoryFindOneAndUpdate).toHaveBeenNthCalledWith(
      2,
      { productId: 5 },
      { $inc: { availableQuantity: 1 } },
      expect.any(Object)
    );
    expect(mockRefundPaymentIntent).toHaveBeenCalledWith("pi_sandbox_test");
    expect(mockDeleteCache).toHaveBeenCalledWith("cache:inventory:all");
    expect(mockDeleteCachePattern).toHaveBeenCalledWith("cache:products:*");
    expect(mockPublishOrderEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: "order.updated", userId: "cust-1" })
    );
  });

  it("blocks customer from cancelling a Preparing order or updating to Preparing", async () => {
    const { authenticateRequest } = await import("@/lib/server/auth");
    vi.mocked(authenticateRequest).mockResolvedValue({
      id: "cust-1",
      role: "customer"
    });

    const { PATCH } = await import("@/app/api/v1/orders/[id]/route");

    const nonCancelRes = await PATCH(
      new Request(`http://localhost/api/v1/orders/${validOrderId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "Preparing" })
      }),
      { params: { id: validOrderId } }
    );
    expect(nonCancelRes.status).toBe(403);

    mockOrderFindById.mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        _id: validOrderId,
        userId: "cust-1",
        status: "Preparing",
        items: [{ productId: 1, quantity: 1 }]
      })
    });

    const nonPendingRes = await PATCH(
      new Request(`http://localhost/api/v1/orders/${validOrderId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "Cancelled" })
      }),
      { params: { id: validOrderId } }
    );
    expect(nonPendingRes.status).toBe(409);
    expect(mockInventoryFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it("prevents double-cancelling an already Cancelled order", async () => {
    const { authenticateRequest } = await import("@/lib/server/auth");
    vi.mocked(authenticateRequest).mockResolvedValue({
      id: "admin-1",
      role: "admin"
    });

    mockOrderFindById.mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        _id: validOrderId,
        userId: "cust-1",
        status: "Cancelled",
        items: [{ productId: 1, quantity: 2 }]
      })
    });

    const { PATCH } = await import("@/app/api/v1/orders/[id]/route");
    const response = await PATCH(
      new Request(`http://localhost/api/v1/orders/${validOrderId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "Cancelled" })
      }),
      { params: { id: validOrderId } }
    );

    expect(response.status).toBe(409);
    expect(mockInventoryFindOneAndUpdate).not.toHaveBeenCalled();
  });
});
