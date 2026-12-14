"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useCart } from "@/components/cart/CartProvider";
import { DELIVERY_FEE, money } from "@/lib/cart";
import { saveOrder } from "@/lib/orders";
import { isValidPhone } from "@/lib/validation";
import { Fulfillment } from "@/types";

function createIdempotencyKey() {
  return `order_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

export default function CheckoutPage() {
  const { items, subtotal, discount, appliedDeals, clear } = useCart();
  const router = useRouter();
  const [method, setMethod] = useState<"delivery" | "pickup">("delivery");
  const [payment, setPayment] = useState<"cash" | "card">("cash");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [details, setDetails] = useState({ name: "", phone: "", address: "", city: "", area: "", branch: "main", notes: "" });

  const idempotencyKeyRef = useRef<string>(createIdempotencyKey());
  const cartSignature = useMemo(
    () => items.map((item) => `${item.id}:${item.quantity}`).join("|"),
    [items]
  );

  useEffect(() => {
    idempotencyKeyRef.current = createIdempotencyKey();
  }, [cartSignature, method]);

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
        }
      } catch {
        // ignore parse error
      }
    }
  }, []);

  const update = (key: keyof typeof details, value: string) =>
    setDetails((current) => ({ ...current, [key]: value }));

  const delivery = method === "delivery" && subtotal > 0 ? DELIVERY_FEE : 0;
  const total = Math.max(0, subtotal - discount + delivery);

  const placeOrder = async () => {
    if (!items.length) {
      setMessage("Your cart is empty.");
      return;
    }

    if (payment === "card") {
      setMessage("Online card payment is not connected yet. Please choose Cash on delivery / pickup.");
      return;
    }

    if (!details.name.trim() || !details.phone.trim() || !isValidPhone(details.phone.trim())) {
      setMessage("Please provide your name and a valid Pakistani phone number (e.g. 03XX XXXXXXX).");
      return;
    }

    if (method === "delivery" && (!details.address.trim() || !details.city.trim())) {
      setMessage("Please provide a valid delivery address and city.");
      return;
    }

    const token = typeof window !== "undefined" ? window.sessionStorage.getItem("steamCafeAuthToken") : null;
    if (!token) {
      setMessage("Please log in first so your order can be saved to your account and database.");
      window.setTimeout(() => router.push("/login?redirect=/checkout"), 1200);
      return;
    }

    setSubmitting(true);
    setMessage("Submitting order to Steam Cafe...");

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
        : {
            type: "pickup",
            branch: details.branch,
            name: details.name.trim(),
            phone: details.phone.trim()
          };

    try {
      const response = await fetch("/api/v1/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
          "Idempotency-Key": idempotencyKeyRef.current
        },
        body: JSON.stringify({
          items: items.map((item) => ({ productId: item.id, quantity: item.quantity })),
          fulfillment,
          paymentMethod: payment,
          notes: details.notes.trim()
        })
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || "Failed to place order in database. Please check your connection.");
      }

      const createdId = String(data._id || data.id || `SC-${Date.now()}`);
      saveOrder({
        id: createdId,
        items,
        subtotal: data.subtotal ?? subtotal,
        discount: data.discount ?? discount,
        appliedDeals: data.appliedDeals ?? appliedDeals,
        deliveryFee: data.deliveryFee ?? delivery,
        total: data.total ?? total,
        fulfillment,
        paymentMethod: payment,
        notes: details.notes.trim(),
        status: data.status || "Pending",
        createdAt: data.createdAt || new Date().toISOString()
      });

      clear();
      idempotencyKeyRef.current = createIdempotencyKey();
      setMessage("Order placed and saved to database successfully!");
      window.setTimeout(() => router.push(`/order-success?orderId=${encodeURIComponent(createdId)}`), 800);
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
              <div className="checkout-card" style={{ borderLeft: "4px solid #f59e0b", background: "#fffbeb", padding: "16px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "12px", color: "#92400e" }}>
                  <i className="fa-solid fa-circle-info" style={{ fontSize: "1.4rem" }} />
                  <div>
                    <strong style={{ display: "block", fontSize: "1rem" }}>Please log in to complete checkout</strong>
                    <p style={{ margin: "4px 0 0", fontSize: "0.88rem", color: "#78350f" }}>
                      You need to be logged in so your order is saved into the database and your order history.{" "}
                      <Link href="/login?redirect=/checkout" style={{ textDecoration: "underline", fontWeight: 700, color: "#b45309" }}>
                        Click here to Log in / Register
                      </Link>
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="checkout-card">
              <div className="card-heading">
                <div className="heading-icon"><i className="fa-solid fa-truck" /></div>
                <div><span className="section-tag">FULFILLMENT</span><h2>Order Method</h2></div>
              </div>
              <div className="method-options">
                {(["delivery", "pickup"] as const).map((value) => (
                  <label className={`method-option ${method === value ? "active" : ""}`} key={value}>
                    <input type="radio" name="order-method" checked={method === value} onChange={() => setMethod(value)} />
                    <div className="method-icon"><i className={`fa-solid ${value === "delivery" ? "fa-motorcycle" : "fa-store"}`} /></div>
                    <div className="method-content">
                      <strong>{value === "delivery" ? "Delivery" : "Pickup"}</strong>
                      <span>{value === "delivery" ? "Get your order delivered to your address." : "Pick up your order from a Steam Cafe branch."}</span>
                    </div>
                    <i className="fa-solid fa-circle-check method-check" />
                  </label>
                ))}
              </div>
            </div>

            {method === "delivery" ? (
              <div className="checkout-card">
                <div className="card-heading">
                  <div className="heading-icon"><i className="fa-solid fa-location-dot" /></div>
                  <div><span className="section-tag">DELIVERY</span><h2>Delivery Information</h2></div>
                </div>
                <div className="form-grid">
                  {([["name", "Full Name", "Enter your full name"], ["phone", "Phone Number", "03XX XXXXXXX"], ["address", "Delivery Address", "House number, street, area..."], ["city", "City", "Your city"], ["area", "Area", "Your area"]] as const).map(([key, label, placeholder]) => (
                    <div className={`form-group ${key === "address" ? "full-width" : ""}`} key={key}>
                      <label htmlFor={key}>{label}</label>
                      {key === "address" ? (
                        <textarea id={key} rows={3} value={details[key]} onChange={(event) => update(key, event.target.value)} placeholder={placeholder} />
                      ) : (
                        <input id={key} value={details[key]} onChange={(event) => update(key, event.target.value)} placeholder={placeholder} />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="checkout-card">
                <div className="card-heading">
                  <div className="heading-icon"><i className="fa-solid fa-store" /></div>
                  <div><span className="section-tag">PICKUP</span><h2>Pickup Contact &amp; Branch</h2></div>
                </div>
                <div className="form-grid" style={{ marginBottom: "18px" }}>
                  <div className="form-group">
                    <label htmlFor="pickup-name">Full Name</label>
                    <input id="pickup-name" value={details.name} onChange={(event) => update("name", event.target.value)} placeholder="Enter your full name" />
                  </div>
                  <div className="form-group">
                    <label htmlFor="pickup-phone">Phone Number</label>
                    <input id="pickup-phone" value={details.phone} onChange={(event) => update("phone", event.target.value)} placeholder="03XX XXXXXXX" />
                  </div>
                </div>
                <div className="branch-options">
                  {[["main", "Steam Cafe - Main Branch", "Open today · 11:00 AM – 11:00 PM"], ["mall", "Steam Cafe - Mall Branch", "Open today · 11:00 AM – 12:00 AM"]].map(([value, label, text]) => (
                    <label className={`branch-option ${details.branch === value ? "active" : ""}`} key={value}>
                      <input type="radio" name="branch" checked={details.branch === value} onChange={() => update("branch", value)} />
                      <div><strong>{label}</strong><span>{text}</span></div>
                      <i className="fa-solid fa-circle-check" />
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="checkout-card">
              <div className="card-heading">
                <div className="heading-icon"><i className="fa-solid fa-credit-card" /></div>
                <div><span className="section-tag">PAYMENT</span><h2>Payment method</h2></div>
              </div>
              <div className="payment-options">
                <label className={`payment-option ${payment === "cash" ? "active" : ""}`}>
                  <input type="radio" name="payment" checked={payment === "cash"} onChange={() => setPayment("cash")} />
                  <i className="fa-solid fa-money-bill" />
                  <div><strong>Cash on delivery / pickup</strong><span>Pay when your order is ready.</span></div>
                </label>
                <label
                  className={`payment-option ${payment === "card" ? "active" : ""}`}
                  style={{ opacity: 0.55, cursor: "not-allowed" }}
                >
                  <input type="radio" name="payment" disabled checked={payment === "card"} onChange={() => setPayment("card")} />
                  <i className="fa-solid fa-credit-card" />
                  <div><strong>Card payment (Coming Soon)</strong><span>Online payment integration is not connected yet.</span></div>
                </label>
              </div>
            </div>

            <div className="checkout-card">
              <span className="section-tag">SPECIAL REQUESTS</span>
              <h2>Order notes</h2>
              <textarea className="order-notes" value={details.notes} onChange={(event) => update("notes", event.target.value)} placeholder="Anything we should know?" />
            </div>

            {message && <p className={`checkout-message show ${message.includes("successfully") ? "success" : "error"}`} role="status">{message}</p>}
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
                <strong className="checkout-item-price">{money(item.price * item.quantity)}</strong>
              </div>
            ))}
            <div className="summary-divider" />
            <div className="summary-row"><span>Subtotal</span><strong>{money(subtotal)}</strong></div>
            {discount > 0 && (
              <div className="summary-row" style={{ color: "#4ade80" }}>
                <span>Deal Discount ({appliedDeals.join(", ")})</span>
                <strong>−{money(discount)}</strong>
              </div>
            )}
            <div className="summary-row"><span>Delivery Fee</span><strong>{money(delivery)}</strong></div>
            <div className="summary-total"><span>Total</span><strong>{money(total)}</strong></div>
            <button className="place-order-btn" type="button" disabled={!items.length || submitting} onClick={placeOrder}>
              {submitting ? "Processing..." : <>Place Order <i className="fa-solid fa-check" /></>}
            </button>
            <Link href="/cart" className="back-to-cart"><i className="fa-solid fa-arrow-left" /> Back to cart</Link>
          </aside>
        </div>
      </section>
    </main>
  );
}
