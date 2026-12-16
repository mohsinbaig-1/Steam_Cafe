import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CART_KEY, itemCount, money, readCart, saveCart, subtotal } from "@/lib/cart";
import { isValidEmail, isValidPhone } from "@/lib/validation";
import {
  AuthenticationError,
  AuthorizationError,
  authenticateRequest,
  requireRole,
  signUserToken
} from "@/lib/server/auth";
import {
  CatalogInputError,
  parseCreateProductInput,
  parseUpdateProductInput,
  toCatalogProduct
} from "@/lib/server/catalog";
import { checkRateLimit, publishOrderEvent, subscribeOrderEvents } from "@/lib/server/redis";

describe("Cart & Validation Unit Tests", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("formats currency values safely with money()", () => {
    expect(money(undefined)).toBe("Rs. 0");
    expect(money(null)).toBe("Rs. 0");
    expect(money("invalid")).toBe("Rs. 0");
    expect(money(1499)).toBe("Rs. 1,499");
  });

  it("computes itemCount and subtotal accurately", () => {
    const items = [
      { id: 1, name: "Chicken Burger", price: 260, quantity: 2 },
      { id: 4, name: "Tower Burger", price: 560, quantity: 1 }
    ];
    expect(itemCount(items)).toBe(3);
    expect(subtotal(items)).toBe(1080);
  });

  it("reads and saves valid cart items while filtering malformed localStorage entries", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v)
      }
    });

    store.set(
      CART_KEY,
      JSON.stringify([
        { id: 2, name: "Zinger Burger", price: 380, quantity: 2 },
        { id: "bad", name: "Broken", price: 100, quantity: 1 },
        { id: 3, name: "Zero Qty", price: 100, quantity: 0 }
      ])
    );

    const valid = readCart();
    expect(valid).toEqual([{ id: 2, name: "Zinger Burger", price: 380, quantity: 2 }]);

    saveCart(valid);
    expect(JSON.parse(store.get(CART_KEY) || "[]")).toHaveLength(1);
  });

  it("validates email and Pakistani phone number patterns", () => {
    expect(isValidEmail("ali@steamcafe.com")).toBe(true);
    expect(isValidEmail("bad-email")).toBe(false);

    expect(isValidPhone("0308-6993111")).toBe(true);
    expect(isValidPhone("+92 310 6993111")).toBe(true);
    expect(isValidPhone("12345")).toBe(false);
  });
});

describe("Auth JWT & RBAC Unit Tests", () => {
  beforeEach(() => {
    process.env.JWT_SECRET = "unit-test-jwt-secret-must-be-at-least-32-chars";
  });

  it("signs and verifies HS256 JWT tokens and rejects malformed headers", async () => {
    const token = await signUserToken({
      id: "user-42",
      email: "staff@steamcafe.com",
      role: "staff"
    });

    const user = await authenticateRequest(
      new Request("http://localhost/api/v1/orders", {
        headers: { Authorization: `Bearer ${token}` }
      })
    );
    expect(user).toEqual({
      id: "user-42",
      email: "staff@steamcafe.com",
      role: "staff"
    });

    await expect(
      authenticateRequest(new Request("http://localhost/api/v1/orders"))
    ).rejects.toThrow(AuthenticationError);

    await expect(
      authenticateRequest(
        new Request("http://localhost/api/v1/orders", {
          headers: { Authorization: "Basic abc" }
        })
      )
    ).rejects.toThrow(AuthenticationError);
  });

  it("enforces role-based authorization with requireRole()", () => {
    expect(() =>
      requireRole({ id: "u1", role: "customer" }, "staff", "admin")
    ).toThrow(AuthorizationError);

    expect(requireRole({ id: "u2", role: "admin" }, "staff", "admin").role).toBe("admin");
  });
});

describe("Catalog Validation & Redis Fallback Unit Tests", () => {
  it("parses valid create/update product payloads and rejects invalid categories", () => {
    const created = parseCreateProductInput({
      name: "Test Roll",
      category: "rolls",
      price: 350,
      emoji: "🌯",
      description: "Fresh paratha roll",
      availableQuantity: 25
    });
    expect(created.name).toBe("Test Roll");
    expect(created.availableQuantity).toBe(25);

    expect(() =>
      parseCreateProductInput({
        name: "Invalid",
        category: "desserts",
        price: 100,
        emoji: "🍰",
        description: "Unsupported category"
      })
    ).toThrow(CatalogInputError);

    const updated = parseUpdateProductInput({ price: 400, available: false });
    expect(updated).toEqual({ price: 400, available: false });

    expect(() => parseUpdateProductInput({})).toThrow(CatalogInputError);

    const mapped = toCatalogProduct(
      {
        productId: 4,
        name: "Tower Burger",
        category: "burgers",
        price: 560,
        rating: 4.9,
        emoji: "🍔",
        description: "Tower burger",
        available: true
      },
      new Map([[4, 0]])
    );
    expect(mapped.inStock).toBe(false);
    expect(mapped.availableQuantity).toBe(0);
  });

  it("enforces in-memory rate limits and local pub/sub fallback when Redis is offline", async () => {
    const key = `unit-rl-${Date.now()}`;
    const first = await checkRateLimit(key, 2, 60);
    const second = await checkRateLimit(key, 2, 60);
    const third = await checkRateLimit(key, 2, 60);

    expect(first.allowed).toBe(true);
    expect(second.allowed).toBe(true);
    expect(third.allowed).toBe(false);
    expect(third.remaining).toBe(0);

    const received: string[] = [];
    const unsubscribe = subscribeOrderEvents((event) => {
      received.push(event.type);
    });

    await publishOrderEvent({
      type: "order.created",
      order: { id: "o-1" },
      userId: "u-1",
      timestamp: new Date().toISOString()
    });
    unsubscribe();

    expect(received).toEqual(["order.created"]);
  });
});
