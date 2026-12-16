"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useCart } from "@/components/cart/CartProvider";
import { DELIVERY_FEE, money } from "@/lib/cart";
import { calculateOrderPricing, FREE_DELIVERY_THRESHOLD } from "@/lib/deals";

export default function CartPage() {
  const { items, subtotal, change, remove } = useCart();

  const pricing = useMemo(
    () =>
      calculateOrderPricing(
        items.map((item) => ({
          productId: item.id,
          unitPrice: item.price,
          quantity: item.quantity
        })),
        "delivery",
        DELIVERY_FEE
      ),
    [items]
  );

  const discountedSubtotal = Math.max(0, subtotal - pricing.bundleDiscount);
  const amountForFreeDelivery = Math.max(0, FREE_DELIVERY_THRESHOLD - discountedSubtotal);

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
                    <strong className="cart-item-price">
                      {money(item.price * item.quantity)}
                    </strong>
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
            {pricing.bundleDiscount > 0 && (
              <div className="summary-row" style={{ color: "#86efac" }}>
                <span>Bundle Savings</span>
                <strong>-{money(pricing.bundleDiscount)}</strong>
              </div>
            )}
            <div className="summary-row">
              <span>
                Delivery Fee
                {subtotal > 0 && pricing.deliveryFee === 0
                  ? ` (Free Rs. ${FREE_DELIVERY_THRESHOLD}+)`
                  : ""}
              </span>
              <strong>
                {subtotal > 0 && pricing.deliveryFee === 0
                  ? "Free"
                  : money(pricing.deliveryFee)}
              </strong>
            </div>
            {subtotal > 0 && amountForFreeDelivery > 0 && (
              <p style={{ fontSize: "12px", color: "#f5a623", margin: "4px 0 0" }}>
                Add {money(amountForFreeDelivery)} more for Free Home Delivery!
              </p>
            )}
            <div className="summary-divider" />
            <div className="summary-total">
              <span>Total</span>
              <strong>{money(pricing.total)}</strong>
            </div>
            <Link
              href={items.length ? "/checkout" : "#"}
              aria-disabled={!items.length}
              className={`checkout-btn ${!items.length ? "disabled" : ""}`}
            >
              Proceed to Checkout <i className="fa-solid fa-arrow-right" />
            </Link>
            <div className="secure-order">
              <i className="fa-solid fa-shield-halved" />
              <div>
                <strong>Secure Ordering</strong>
                <p>Promo codes and card verification available at checkout.</p>
              </div>
            </div>
          </aside>
        </div>
      </section>
    </main>
  );
}
