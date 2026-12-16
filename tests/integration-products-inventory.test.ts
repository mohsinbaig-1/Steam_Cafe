import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetCatalogProducts = vi.fn();
const mockGetCatalogProductById = vi.fn();
const mockGetOrSetCache = vi.fn();
const mockDeleteCache = vi.fn().mockResolvedValue(true);
const mockDeleteCachePattern = vi.fn().mockResolvedValue(1);

const mockProductFindOne = vi.fn();
const mockProductCreate = vi.fn();
const mockProductFindOneAndUpdate = vi.fn();
const mockProductFindOneAndDelete = vi.fn();
const mockInventoryFind = vi.fn();
const mockInventoryFindOne = vi.fn();
const mockInventoryFindOneAndUpdate = vi.fn();
const mockInventoryDeleteOne = vi.fn();

vi.mock("@/lib/server/db", () => ({
  connectToDatabase: vi.fn().mockResolvedValue(undefined)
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
    authenticateRequest: vi.fn(),
    requireRole: (user: { role: string }, ...roles: string[]) => {
      if (!roles.includes(user.role)) throw new AuthorizationError("Forbidden");
      return user;
    }
  };
});

vi.mock("@/lib/server/catalog", async () => {
  const actual = await vi.importActual<typeof import("@/lib/server/catalog")>(
    "@/lib/server/catalog"
  );
  return {
    ...actual,
    ensureCatalogAndInventory: vi.fn().mockResolvedValue(undefined),
    getCatalogProducts: mockGetCatalogProducts,
    getCatalogProductById: mockGetCatalogProductById
  };
});

vi.mock("@/lib/server/redis", () => ({
  getOrSetCache: mockGetOrSetCache,
  deleteCache: mockDeleteCache,
  deleteCachePattern: mockDeleteCachePattern
}));

vi.mock("@/models/Product", () => ({
  ProductModel: {
    findOne: mockProductFindOne,
    create: mockProductCreate,
    findOneAndUpdate: mockProductFindOneAndUpdate,
    findOneAndDelete: mockProductFindOneAndDelete
  }
}));

vi.mock("@/models/Inventory", () => ({
  InventoryModel: {
    find: mockInventoryFind,
    findOne: mockInventoryFindOne,
    findOneAndUpdate: mockInventoryFindOneAndUpdate,
    deleteOne: mockInventoryDeleteOne
  }
}));

describe("Integration: Products & Inventory APIs with Redis Cache & RBAC", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetOrSetCache.mockImplementation(
      async (_key: string, fetcher: () => Promise<unknown>) => fetcher()
    );
  });

  it("GET /api/v1/products caches public catalog and restricts includeUnavailable=1 to staff/admin", async () => {
    const { authenticateRequest } = await import("@/lib/server/auth");
    const { GET } = await import("@/app/api/v1/products/route");

    mockGetCatalogProducts.mockResolvedValueOnce([{ id: 4, name: "Tower Burger", inStock: true }]);
    const publicRes = await GET(new Request("http://localhost/api/v1/products?category=burgers"));
    expect(publicRes.status).toBe(200);
    expect(mockGetOrSetCache).toHaveBeenCalledWith(
      "cache:products:burgers",
      expect.any(Function),
      300
    );

    vi.mocked(authenticateRequest).mockResolvedValueOnce({ id: "c1", role: "customer" });
    const forbiddenRes = await GET(
      new Request("http://localhost/api/v1/products?includeUnavailable=1")
    );
    expect(forbiddenRes.status).toBe(403);
  });

  it("POST /api/v1/products creates item + initial inventory and invalidates Redis cache", async () => {
    const { authenticateRequest } = await import("@/lib/server/auth");
    vi.mocked(authenticateRequest).mockResolvedValueOnce({ id: "a1", role: "admin" });

    mockProductFindOne.mockReturnValue({
      sort: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          lean: vi.fn().mockResolvedValue({ productId: 20 })
        })
      })
    });
    mockProductCreate.mockResolvedValue({});
    mockInventoryFindOneAndUpdate.mockResolvedValue({});

    const { POST } = await import("@/app/api/v1/products/route");
    const res = await POST(
      new Request("http://localhost/api/v1/products", {
        method: "POST",
        body: JSON.stringify({
          name: "Loaded Fries",
          category: "fries",
          price: 399,
          emoji: "🍟",
          description: "Crispy fries with sauce",
          availableQuantity: 45
        })
      })
    );

    expect(res.status).toBe(201);
    const created = await res.json();
    expect(created.id).toBe(21);
    expect(created.availableQuantity).toBe(45);
    expect(mockDeleteCachePattern).toHaveBeenCalledWith("cache:products:*");
    expect(mockDeleteCache).toHaveBeenCalledWith("cache:inventory:all");
  });

  it("PATCH & DELETE /api/v1/products/[id] update/remove records and invalidate caches", async () => {
    const { authenticateRequest } = await import("@/lib/server/auth");
    const { PATCH, DELETE } = await import("@/app/api/v1/products/[id]/route");

    vi.mocked(authenticateRequest).mockResolvedValue({ id: "a1", role: "admin" });
    mockProductFindOneAndUpdate.mockReturnValue({
      lean: vi.fn().mockResolvedValue({ productId: 4, available: false })
    });
    mockGetCatalogProductById.mockResolvedValue({
      id: 4,
      name: "Tower Burger",
      available: false
    });

    const patchRes = await PATCH(
      new Request("http://localhost/api/v1/products/4", {
        method: "PATCH",
        body: JSON.stringify({ available: false })
      }),
      { params: { id: "4" } }
    );
    expect(patchRes.status).toBe(200);
    expect(mockDeleteCachePattern).toHaveBeenCalledWith("cache:products:*");
    expect(mockDeleteCache).toHaveBeenCalledWith("cache:product:4");

    mockProductFindOneAndDelete.mockReturnValue({
      lean: vi.fn().mockResolvedValue({ productId: 4 })
    });
    mockInventoryDeleteOne.mockResolvedValue({ deletedCount: 1 });

    const delRes = await DELETE(
      new Request("http://localhost/api/v1/products/4", { method: "DELETE" }),
      { params: { id: "4" } }
    );
    expect(delRes.status).toBe(200);
    expect(await delRes.json()).toEqual({ deleted: true, id: 4 });
  });

  it("PATCH /api/v1/inventory/[productId] enforces staff/admin role and invalidates caches", async () => {
    const { authenticateRequest } = await import("@/lib/server/auth");
    const { PATCH } = await import("@/app/api/v1/inventory/[productId]/route");

    vi.mocked(authenticateRequest).mockResolvedValueOnce({ id: "c1", role: "customer" });
    const denied = await PATCH(
      new Request("http://localhost/api/v1/inventory/4", {
        method: "PATCH",
        body: JSON.stringify({ availableQuantity: 25 })
      }),
      { params: { productId: "4" } }
    );
    expect(denied.status).toBe(403);

    vi.mocked(authenticateRequest).mockResolvedValueOnce({ id: "s1", role: "staff" });
    mockInventoryFindOneAndUpdate.mockReturnValue({
      lean: vi.fn().mockResolvedValue({ productId: 4, availableQuantity: 25 })
    });

    const ok = await PATCH(
      new Request("http://localhost/api/v1/inventory/4", {
        method: "PATCH",
        body: JSON.stringify({ availableQuantity: 25 })
      }),
      { params: { productId: "4" } }
    );
    expect(ok.status).toBe(200);
    expect(mockDeleteCache).toHaveBeenCalledWith("cache:inventory:4");
    expect(mockDeleteCache).toHaveBeenCalledWith("cache:inventory:all");
    expect(mockDeleteCachePattern).toHaveBeenCalledWith("cache:products:*");
  });
});
