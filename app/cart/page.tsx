"use client";

import Link from "next/link";
import { useCart } from "@/components/cart/CartProvider";
import { DELIVERY_FEE, money } from "@/lib/cart";

export default function CartPage() {
  const { items, subtotal, discount, appliedDeals, change, remove } = useCart();
  const delivery = subtotal > 0 ? DELIVERY_FEE : 0;
  const total = Math.max(0, subtotal - discount + delivery);

  return (
    <main>
      <section className="cart-hero">
        <div className="cart-hero-content">
          <span className="section-tag">STEAM CAFE</span>
          <h1>Your Cart</h1>
          <p>Review your delicious choices before placing your order.</p>
        </div>
      </section>
      <section className="cart-page">
        <div className="cart-container">
          <section className="cart-items-section">
            <div className="cart-section-header">
              <div>
                <span className="section-tag">YOUR ORDER</span>
                <h2>Cart Items</h2>
              </div>
              <Link href="/menu" className="continue-shopping">
                <i className="fa-solid fa-arrow-left" /> Continue Shopping
              </Link>
            </div>
            <div className="cart-items">
              {items.map((item) => (
                <div className="cart-item" key={item.id}>
                  <div className="cart-item-image">{item.emoji ?? "🍔"}</div>
                  <div className="cart-item-info">
                    <h3>{item.name}</h3>
                    <p>{money(item.price)} each</p>
                  </div>
                  <div className="cart-item-actions">
                    <div className="quantity-control">
                      <button
                        type="button"
                        className="quantity-btn"
                        onClick={() => change(item.id, -1)}
                        aria-label={`Decrease ${item.name}`}
                      >
                        −
                      </button>
                      <span className="quantity-value">{item.quantity}</span>
                      <button
                        type="button"
                        className="quantity-btn"
                        onClick={() => change(item.id, 1)}
                        aria-label={`Increase ${item.name}`}
                      >
                        +
                      </button>
                    </div>
                    <strong className="cart-item-price">{money(item.price * item.quantity)}</strong>
                    <button
                      type="button"
                      className="remove-btn"
                      onClick={() => remove(item.id)}
                      aria-label={`Remove ${item.name}`}
                    >
                      <i className="fa-solid fa-trash" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {items.length === 0 && (
              <div className="empty-cart">
                <div className="empty-cart-icon">
                  <i className="fa-solid fa-cart-shopping" />
                </div>
                <h2>Your cart is empty</h2>
                <p>Looks like you haven&apos;t added anything to your cart yet.</p>
                <Link href="/menu" className="primary-btn">
                  <i className="fa-solid fa-utensils" /> Explore Menu
                </Link>
              </div>
            )}
          </section>
          <aside className="cart-summary">
            <div className="summary-header">
              <span className="section-tag">ORDER SUMMARY</span>
              <h2>Summary</h2>
            </div>
            <div className="summary-row">
              <span>Subtotal</span>
              <strong>{money(subtotal)}</strong>
            </div>
            {discount > 0 && (
              <div className="summary-row" style={{ color: "#4ade80" }}>
                <span>Deal Discount ({appliedDeals.join(", ")})</span>
                <strong>−{money(discount)}</strong>
              </div>
            )}
            <div className="summary-row">
              <span>Delivery Fee</span>
              <strong>{money(delivery)}</strong>
            </div>
            <div className="summary-divider" />
            <div className="summary-total">
              <span>Total</span>
              <strong>{money(total)}</strong>
            </div>
            <Link
              href={items.length ? "/checkout" : "#"}
              aria-disabled={!items.length}
              onClick={(event) => {
                if (!items.length) event.preventDefault();
              }}
              className={`checkout-btn ${!items.length ? "disabled" : ""}`}
            >
              Proceed to Checkout <i className="fa-solid fa-arrow-right" />
            </Link>
            <div className="secure-order">
              <i className="fa-solid fa-shield-halved" />
              <div>
                <strong>Secure Ordering</strong>
                <p>Your order information is protected.</p>
              </div>
            </div>
          </aside>
        </div>
      </section>
    </main>
  );
}
