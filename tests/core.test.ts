import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { calculateDealSummary, DEALS, getDealRegularPrice } from "../lib/deals";
import { itemCount, money, subtotal, DELIVERY_FEE } from "../lib/cart";
import { isValidEmail, isValidPhone } from "../lib/validation";
import { OrderInputError, parseOrderInput, parseProductId } from "../lib/server/orders";
import {
  authenticateRequest,
  AuthenticationError,
  AuthorizationError,
  requireRole,
  signUserToken
} from "../lib/server/auth";
import { comparePassword, hashPassword } from "../lib/server/passwords";

describe("Deals pricing & bundle calculation", () => {
  it("applies Steam Family Deal discount accurately (Rs. 2,037 -> Rs. 1,499)", () => {
    const familyDeal = DEALS.find((d) => d.id === "family-deal");
    assert.ok(familyDeal);
    assert.equal(getDealRegularPrice(familyDeal), 2037);

    const summary = calculateDealSummary([
      { productId: 1, quantity: 1, unitPrice: 499 },
      { productId: 5, quantity: 1, unitPrice: 899 },
      { productId: 11, quantity: 1, unitPrice: 399 },
      { productId: 14, quantity: 2, unitPrice: 120 }
    ]);

    assert.equal(summary.discount, 538);
    assert.deepEqual(summary.appliedDeals, ["Steam Family Deal"]);
    assert.equal(2037 - summary.discount, 1499);
  });

  it("applies multiple deals when sufficient items exist and gives zero discount otherwise", () => {
    const none = calculateDealSummary([{ productId: 1, quantity: 1, unitPrice: 499 }]);
    assert.equal(none.discount, 0);
    assert.deepEqual(none.appliedDeals, []);

    const combo = calculateDealSummary([
      { productId: 1, quantity: 2, unitPrice: 499 },
      { productId: 11, quantity: 1, unitPrice: 399 },
      { productId: 14, quantity: 2, unitPrice: 120 }
    ]);
    assert.equal(combo.discount, 338);
    assert.deepEqual(combo.appliedDeals, ["Zinger Duo Combo"]);
  });
});

describe("Cart helpers & validation", () => {
  it("calculates itemCount, subtotal, and money formatting", () => {
    const items = [
      { id: 1, name: "Steam Zinger Burger", price: 499, quantity: 2 },
      { id: 14, name: "Cold Drink", price: 120, quantity: 1 }
    ];
    assert.equal(itemCount(items), 3);
    assert.equal(subtotal(items), 1118);
    assert.equal(DELIVERY_FEE, 100);
    assert.equal(money(1118), "Rs. 1,118");
  });

  it("validates Pakistani phone numbers and emails", () => {
    assert.equal(isValidEmail("customer@steamcafe.com"), true);
    assert.equal(isValidEmail("not-an-email"), false);
    assert.equal(isValidPhone("03001234567"), true);
    assert.equal(isValidPhone("+92 300-1234567"), true);
    assert.equal(isValidPhone("12345"), false);
  });
});

describe("Order input parsing", () => {
  it("accepts valid delivery and pickup orders (with optional pickup contact)", () => {
    const delivery = parseOrderInput({
      items: [{ productId: 1, quantity: 2 }],
      fulfillment: {
        type: "delivery",
        name: "Adeel",
        phone: "03001234567",
        address: "House 12, Street 4",
        city: "Lahore",
        area: "DHA"
      },
      paymentMethod: "cash",
      notes: "Extra sauce"
    });
    assert.equal(delivery.fulfillment.type, "delivery");
    assert.equal(delivery.items[0].quantity, 2);

    const pickup = parseOrderInput({
      items: [{ productId: 5, quantity: 1 }],
      fulfillment: {
        type: "pickup",
        branch: "main",
        name: "Adeel",
        phone: "03001234567"
      },
      paymentMethod: "cash"
    });
    assert.equal(pickup.fulfillment.type, "pickup");
    assert.equal(pickup.fulfillment.name, "Adeel");
    assert.equal(pickup.fulfillment.phone, "03001234567");
  });

  it("rejects duplicate productIds and invalid product IDs", () => {
    assert.throws(
      () =>
        parseOrderInput({
          items: [
            { productId: 1, quantity: 1 },
            { productId: 1, quantity: 2 }
          ],
          fulfillment: { type: "pickup", branch: "main" },
          paymentMethod: "cash"
        }),
      OrderInputError
    );

    assert.throws(() => parseProductId("0"), OrderInputError);
    assert.throws(() => parseProductId("abc"), OrderInputError);
    assert.equal(parseProductId("5"), 5);
  });
});

describe("Server authentication & password hashing", () => {
  it("hashes and compares passwords with bcryptjs", async () => {
    const hash = await hashPassword("secret123");
    assert.notEqual(hash, "secret123");
    assert.equal(await comparePassword("secret123", hash), true);
    assert.equal(await comparePassword("wrong", hash), false);
  });

  it("signs and verifies JWTs and enforces RBAC roles", async () => {
    process.env.JWT_SECRET = "unit-test-secret-key-at-least-32-chars";
    const token = await signUserToken({
      id: "user_123",
      email: "admin@steamcafe.com",
      role: "admin"
    });

    const req = new Request("http://localhost:3000/api/v1/orders", {
      headers: { Authorization: `Bearer ${token}` }
    });
    const user = await authenticateRequest(req);
    assert.equal(user.id, "user_123");
    assert.equal(user.role, "admin");
    assert.equal(requireRole(user, "staff", "admin").id, "user_123");

    assert.throws(
      () => requireRole({ id: "u2", role: "customer" }, "staff", "admin"),
      AuthorizationError
    );

    await assert.rejects(
      () => authenticateRequest(new Request("http://localhost:3000/api/v1/orders")),
      AuthenticationError
    );
  });
});
