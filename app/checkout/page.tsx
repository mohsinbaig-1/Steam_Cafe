"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useCart } from "@/components/cart/CartProvider";
import { DELIVERY_FEE, money } from "@/lib/cart";
import { calculateOrderPricing, FREE_DELIVERY_THRESHOLD } from "@/lib/deals";
import { saveOrder } from "@/lib/orders";
import { isValidPhone } from "@/lib/validation";
import { Fulfillment } from "@/types";

export default function CheckoutPage() {
  const { items, subtotal, clear } = useCart();
  const router = useRouter();
  const [method, setMethod] = useState<"delivery" | "pickup">("delivery");
  const [payment, setPayment] = useState<"cash" | "card">("cash");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [details, setDetails] = useState({
    name: "",
    phone: "",
    address: "",
    city: "",
    area: "",
    branch: "kameer",
    notes: ""
  });

  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState("");
  const [promoFeedback, setPromoFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );
  const [validatingPromo, setValidatingPromo] = useState(false);

  const [cardDetails, setCardDetails] = useState({
    holderName: "",
    cardNumber: "",
    expiry: "",
    cvc: ""
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      const token = window.sessionStorage.getItem("steamCafeAuthToken");
      setIsLoggedIn(Boolean(token));

      try {
        const storedUser = window.sessionStorage.getItem("steamCafeUser");
        if (storedUser) {
          const user = JSON.parse(storedUser);
          setDetails((current) => ({
            ...current,
            name: current.name || user.fullName || "",
            phone: current.phone || user.phone || ""
          }));
          setCardDetails((current) => ({
            ...current,
            holderName: current.holderName || user.fullName || ""
          }));
        }
      } catch {
        // ignore parse error
      }
    }
  }, []);

  const pricing = useMemo(
    () =>
      calculateOrderPricing(
        items.map((item) => ({
          productId: item.id,
          unitPrice: item.price,
          quantity: item.quantity
        })),
        method,
        DELIVERY_FEE,
        appliedPromo
      ),
    [items, method, appliedPromo]
  );

  const update = (key: keyof typeof details, value: string) =>
    setDetails((current) => ({ ...current, [key]: value }));

  const applyPromoCode = async () => {
    const code = promoInput.trim().toUpperCase();
    if (!code) {
      setAppliedPromo("");
      setPromoFeedback(null);
      return;
    }
    if (!items.length) {
      setPromoFeedback({ type: "err", text: "Add items to your cart first." });
      return;
    }

    setValidatingPromo(true);
    setPromoFeedback(null);
    try {
      const res = await fetch("/api/v1/promo/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: items.map((item) => ({ productId: item.id, quantity: item.quantity })),
          fulfillmentType: method,
          promoCode: code
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Invalid promo code.");
      }
      setAppliedPromo(data.promoCode || code);
      setPromoFeedback({
        type: "ok",
        text: `Applied ${data.promoCode || code} (-${money(data.promoDiscount || 0)})`
      });
    } catch (err) {
      setAppliedPromo("");
      setPromoFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Could not apply promo code."
      });
    } finally {
      setValidatingPromo(false);
    }
  };

  const removePromoCode = () => {
    setPromoInput("");
    setAppliedPromo("");
    setPromoFeedback(null);
  };

  const placeOrder = async () => {
    if (!items.length) {
      setMessage("Your cart is empty.");
      return;
    }
    if (
      method === "delivery" &&
      (!details.name ||
        !details.phone ||
        !details.address ||
        !details.city ||
        !isValidPhone(details.phone))
    ) {
      setMessage("Please provide valid delivery information and a valid Pakistani phone number.");
      return;
    }

    const token =
      typeof window !== "undefined" ? window.sessionStorage.getItem("steamCafeAuthToken") : null;
    if (!token) {
      setMessage("Please log in first so your order can be saved to your account and database.");
      window.setTimeout(() => router.push("/login?redirect=/checkout"), 1200);
      return;
    }

    if (payment === "card") {
      const digits = cardDetails.cardNumber.replace(/\D/g, "");
      if (
        !cardDetails.holderName.trim() ||
        digits.length < 13 ||
        !/^\d{2}\/\d{2,4}$/.test(cardDetails.expiry.trim()) ||
        !/^\d{3,4}$/.test(cardDetails.cvc.trim())
      ) {
        setMessage("Please enter valid cardholder name, card number, MM/YY expiry, and CVC.");
        return;
      }
    }

    setSubmitting(true);
    setMessage(
      payment === "card"
        ? "Authorizing card payment..."
        : "Submitting order to Steam Cafe..."
    );

    const fulfillment: Fulfillment =
      method === "delivery"
        ? {
            type: "delivery",
            name: details.name.trim(),
            phone: details.phone.trim(),
            address: details.address.trim(),
            city: details.city.trim(),
            area: details.area.trim()
          }
        : { type: "pickup", branch: details.branch };

    const idempotencyKey = `order_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

    try {
      let paymentIntentId = "";

      if (payment === "card") {
        const payRes = await fetch("/api/v1/payments/create-intent", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            items: items.map((item) => ({ productId: item.id, quantity: item.quantity })),
            fulfillmentType: method,
            promoCode: appliedPromo,
            card: cardDetails
          })
        });
        const payData = await payRes.json().catch(() => ({}));
        if (!payRes.ok) {
          throw new Error(payData.error || "Card payment authorization failed.");
        }
        paymentIntentId = payData.paymentIntentId || "";
        setMessage("Payment verified! Finalizing your order...");
      }

      const response = await fetch("/api/v1/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          "Idempotency-Key": idempotencyKey
        },
        body: JSON.stringify({
          items: items.map((item) => ({ productId: item.id, quantity: item.quantity })),
          fulfillment,
          paymentMethod: payment,
          promoCode: appliedPromo,
          paymentIntentId,
          notes: details.notes.trim()
        })
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || "Failed to place order in database. Please check your connection.");
      }

      const createdId = data._id || data.id || `SC-${Date.now()}`;
      saveOrder({
        id: String(createdId),
        items,
        subtotal: data.subtotal ?? pricing.subtotal,
        bundleDiscount: data.bundleDiscount ?? pricing.bundleDiscount,
        promoDiscount: data.promoDiscount ?? pricing.promoDiscount,
        discount: data.discount ?? pricing.discount,
        promoCode: data.promoCode ?? pricing.promoCode,
        deliveryFee: data.deliveryFee ?? pricing.deliveryFee,
        total: data.total ?? pricing.total,
        fulfillment,
        paymentMethod: payment,
        paymentStatus: data.paymentStatus ?? (payment === "card" ? "paid" : "unpaid"),
        cardLast4: data.cardLast4,
        notes: details.notes.trim(),
        status: data.status || "Pending",
        createdAt: data.createdAt || new Date().toISOString()
      });

      clear();
      setMessage("Order placed and saved to database successfully!");
      window.setTimeout(() => router.push("/order-success"), 800);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "An error occurred while placing order.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main>
      <section className="checkout-hero">
        <div className="checkout-hero-content">
          <span className="section-tag">STEAM CAFE</span>
          <h1>Checkout</h1>
          <p>Choose how you want to receive your order.</p>
        </div>
      </section>
      <section className="checkout-page">
        <div className="checkout-container">
          <section className="checkout-form">
            {!isLoggedIn && (
              <div
                className="checkout-card"
                style={{ borderLeft: "4px solid #f59e0b", background: "#fffbeb", padding: "16px" }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "12px", color: "#92400e" }}>
                  <i className="fa-solid fa-circle-info" style={{ fontSize: "1.4rem" }} />
                  <div>
                    <strong style={{ display: "block", fontSize: "1rem" }}>
                      Please log in to complete checkout
                    </strong>
                    <p style={{ margin: "4px 0 0", fontSize: "0.88rem", color: "#78350f" }}>
                      You need to be logged in so your order is saved into the database and your
                      order history.{" "}
                      <Link
                        href="/login?redirect=/checkout"
                        style={{ textDecoration: "underline", fontWeight: 700, color: "#b45309" }}
                      >
                        Click here to Log in / Register
                      </Link>
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="checkout-card">
              <div className="card-heading">
                <div className="heading-icon">
                  <i className="fa-solid fa-truck" />
                </div>
                <div>
                  <span className="section-tag">FULFILLMENT</span>
                  <h2>Order Method</h2>
                </div>
              </div>
              <div className="method-options">
                {(["delivery", "pickup"] as const).map((value) => (
                  <label className={`method-option ${method === value ? "active" : ""}`} key={value}>
                    <input
                      type="radio"
                      name="order-method"
                      checked={method === value}
                      onChange={() => setMethod(value)}
                    />
                    <div className="method-icon">
                      <i className={`fa-solid ${value === "delivery" ? "fa-motorcycle" : "fa-store"}`} />
                    </div>
                    <div className="method-content">
                      <strong>{value === "delivery" ? "Delivery" : "Pickup"}</strong>
                      <span>
                        {value === "delivery"
                          ? "Get your order delivered to your address."
                          : "Pick up your order from a Steam Cafe branch."}
                      </span>
                    </div>
                    <i className="fa-solid fa-circle-check method-check" />
                  </label>
                ))}
              </div>
            </div>

            {method === "delivery" ? (
              <div className="checkout-card">
                <div className="card-heading">
                  <div className="heading-icon">
                    <i className="fa-solid fa-location-dot" />
                  </div>
                  <div>
                    <span className="section-tag">DELIVERY</span>
                    <h2>Delivery Information</h2>
                  </div>
                </div>
                <div className="form-grid">
                  {(
                    [
                      ["name", "Full Name", "Enter your full name"],
                      ["phone", "Phone Number", "03XX XXXXXXX"],
                      ["address", "Delivery Address", "House number, street, area..."],
                      ["city", "City", "Your city"],
                      ["area", "Area", "Your area"]
                    ] as const
                  ).map(([key, label, placeholder]) => (
                    <div
                      className={`form-group ${key === "address" ? "full-width" : ""}`}
                      key={key}
                    >
                      <label htmlFor={key}>{label}</label>
                      {key === "address" ? (
                        <textarea
                          id={key}
                          rows={3}
                          value={details[key]}
                          onChange={(event) => update(key, event.target.value)}
                          placeholder={placeholder}
                        />
                      ) : (
                        <input
                          id={key}
                          value={details[key]}
                          onChange={(event) => update(key, event.target.value)}
                          placeholder={placeholder}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="checkout-card">
                <div className="card-heading">
                  <div className="heading-icon">
                    <i className="fa-solid fa-store" />
                  </div>
                  <div>
                    <span className="section-tag">PICKUP</span>
                    <h2>Select a branch</h2>
                  </div>
                </div>
                <div className="branch-options">
                  {[
                    [
                      "kameer",
                      "Steam Cafe - Adda Kameer Sharif",
                      "Kameer Business Center, Main Road · 11:00 AM – 11:00 PM"
                    ],
                    ["brw", "Steam Cafe - BRW Branch", "Open daily · 11:00 AM – 11:00 PM"]
                  ].map(([value, label, text]) => (
                    <label
                      className={`branch-option ${details.branch === value ? "active" : ""}`}
                      key={value}
                    >
                      <input
                        type="radio"
                        name="branch"
                        checked={details.branch === value}
                        onChange={() => update("branch", value)}
                      />
                      <div>
                        <strong>{label}</strong>
                        <span>{text}</span>
                      </div>
                      <i className="fa-solid fa-circle-check" />
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="checkout-card">
              <div className="card-heading">
                <div className="heading-icon">
                  <i className="fa-solid fa-credit-card" />
                </div>
                <div>
                  <span className="section-tag">PAYMENT</span>
                  <h2>Payment method</h2>
                </div>
              </div>
              <div className="payment-options">
                {(
                  [
                    ["cash", "Cash on delivery / pickup", "Pay when your order is ready."],
                    ["card", "Card payment (Instant Verification)", "Pay securely by debit or credit card."]
                  ] as const
                ).map(([value, label, text]) => (
                  <label className={`payment-option ${payment === value ? "active" : ""}`} key={value}>
                    <input
                      type="radio"
                      name="payment"
                      checked={payment === value}
                      onChange={() => setPayment(value)}
                    />
                    <i className={`fa-solid ${value === "cash" ? "fa-money-bill" : "fa-credit-card"}`} />
                    <div>
                      <strong>{label}</strong>
                      <span>{text}</span>
                    </div>
                  </label>
                ))}
              </div>

              {payment === "card" && (
                <div className="card-payment-fields">
                  <div className="form-grid">
                    <div className="form-group full-width">
                      <label htmlFor="card-holder">Cardholder Name</label>
                      <input
                        id="card-holder"
                        value={cardDetails.holderName}
                        onChange={(e) =>
                          setCardDetails((c) => ({ ...c, holderName: e.target.value }))
                        }
                        placeholder="Name on card"
                      />
                    </div>
                    <div className="form-group full-width">
                      <label htmlFor="card-number">Card Number</label>
                      <input
                        id="card-number"
                        inputMode="numeric"
                        maxLength={23}
                        value={cardDetails.cardNumber}
                        onChange={(e) =>
                          setCardDetails((c) => ({ ...c, cardNumber: e.target.value }))
                        }
                        placeholder="4242 4242 4242 4242"
                      />
                    </div>
                    <div className="form-group">
                      <label htmlFor="card-expiry">Expiry (MM/YY)</label>
                      <input
                        id="card-expiry"
                        maxLength={7}
                        value={cardDetails.expiry}
                        onChange={(e) =>
                          setCardDetails((c) => ({ ...c, expiry: e.target.value }))
                        }
                        placeholder="12/28"
                      />
                    </div>
                    <div className="form-group">
                      <label htmlFor="card-cvc">CVC</label>
                      <input
                        id="card-cvc"
                        inputMode="numeric"
                        maxLength={4}
                        value={cardDetails.cvc}
                        onChange={(e) =>
                          setCardDetails((c) => ({ ...c, cvc: e.target.value }))
                        }
                        placeholder="123"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="checkout-card">
              <span className="section-tag">SPECIAL REQUESTS</span>
              <h2>Order notes</h2>
              <textarea
                className="order-notes"
                value={details.notes}
                onChange={(event) => update("notes", event.target.value)}
                placeholder="Anything we should know?"
              />
            </div>

            {message && (
              <p
                className={`checkout-message show ${
                  message.includes("successfully") ? "success" : "error"
                }`}
                role="status"
              >
                {message}
              </p>
            )}
          </section>

          <aside className="checkout-summary">
            <div className="summary-header">
              <span className="section-tag">YOUR ORDER</span>
              <h2>Summary</h2>
            </div>
            {items.map((item) => (
              <div className="checkout-item" key={item.id}>
                <div className="checkout-item-image">{item.emoji ?? "🍔"}</div>
                <div className="checkout-item-info">
                  <strong>{item.name}</strong>
                  <span>Qty: {item.quantity}</span>
                </div>
                <strong className="checkout-item-price">
                  {money(item.price * item.quantity)}
                </strong>
              </div>
            ))}

            <div className="promo-box">
              <label htmlFor="promo-code-input" className="section-tag">
                PROMO CODE
              </label>
              <div className="promo-input-row">
                <input
                  id="promo-code-input"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value)}
                  placeholder="STEAM10, WELCOME150..."
                  disabled={Boolean(appliedPromo)}
                />
                {appliedPromo ? (
                  <button type="button" className="promo-btn remove" onClick={removePromoCode}>
                    Remove
                  </button>
                ) : (
                  <button
                    type="button"
                    className="promo-btn"
                    onClick={applyPromoCode}
                    disabled={validatingPromo || !items.length}
                  >
                    {validatingPromo ? "..." : "Apply"}
                  </button>
                )}
              </div>
              {promoFeedback && (
                <p className={`promo-feedback ${promoFeedback.type}`}>
                  {promoFeedback.text}
                </p>
              )}
            </div>

            <div className="summary-divider" />
            <div className="summary-row">
              <span>Subtotal</span>
              <strong>{money(subtotal)}</strong>
            </div>
            {pricing.bundleDiscount > 0 && (
              <div className="summary-row discount-row">
                <span>
                  Bundle Deal (
                  {pricing.appliedBundles.map((b) => b.title).join(", ")})
                </span>
                <strong>-{money(pricing.bundleDiscount)}</strong>
              </div>
            )}
            {pricing.promoDiscount > 0 && (
              <div className="summary-row discount-row">
                <span>Promo ({pricing.promoCode})</span>
                <strong>-{money(pricing.promoDiscount)}</strong>
              </div>
            )}
            <div className="summary-row">
              <span>
                Delivery Fee
                {method === "delivery" &&
                  subtotal > 0 &&
                  pricing.deliveryFee === 0 &&
                  pricing.promoCode !== "FREEDELIVERY" &&
                  ` (Free Rs. ${FREE_DELIVERY_THRESHOLD}+)`}
              </span>
              <strong>{pricing.deliveryFee === 0 && subtotal > 0 ? "Free" : money(pricing.deliveryFee)}</strong>
            </div>
            <div className="summary-total">
              <span>Total</span>
              <strong>{money(pricing.total)}</strong>
            </div>
            <button
              className="place-order-btn"
              type="button"
              disabled={!items.length || submitting}
              onClick={placeOrder}
            >
              {submitting ? (
                "Processing..."
              ) : (
                <>
                  {payment === "card" ? `Pay ${money(pricing.total)} & Place Order` : "Place Order"}{" "}
                  <i className="fa-solid fa-check" />
                </>
              )}
            </button>
            <Link href="/cart" className="back-to-cart">
              <i className="fa-solid fa-arrow-left" /> Back to cart
            </Link>
          </aside>
        </div>
      </section>
    </main>
  );
}
