"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useOrderStream, type ClientOrderStreamEvent } from "@/lib/client/useOrderStream";
import { money } from "@/lib/cart";
import { readOrders } from "@/lib/orders";
import { Order } from "@/types";

const STEP_ORDER = ["pending", "preparing", "ready", "delivered"] as const;

function resolveStepIndex(status?: string): number {
  const normalized = (status || "pending").toLowerCase();
  if (normalized === "cancelled" || normalized === "canceled") return -1;
  if (normalized === "completed" || normalized === "delivered") return 3;
  if (normalized === "ready") return 2;
  if (normalized === "preparing") return 1;
  return 0;
}

export default function OrderSuccessPage() {
  const [order, setOrder] = useState<Order | null>(null);
  const [hasToken, setHasToken] = useState(false);

  useEffect(() => {
    const orders = readOrders();
    const latest = orders.at(-1) ?? null;
    setOrder(latest);

    const token =
      typeof window !== "undefined" ? window.sessionStorage.getItem("steamCafeAuthToken") : null;
    setHasToken(Boolean(token));

    if (token && latest?.id && /^[a-f0-9]{24}$/i.test(latest.id)) {
      fetch(`/api/v1/orders/${latest.id}`, {
        headers: { Authorization: `Bearer ${token}` }
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data && typeof data === "object") {
            setOrder((prev) =>
              prev
                ? {
                    ...prev,
                    status: data.status ?? prev.status,
                    paymentStatus: data.paymentStatus ?? prev.paymentStatus
                  }
                : prev
            );
          }
        })
        .catch(() => {});
    }
  }, []);

  const handleStreamEvent = useCallback((event: ClientOrderStreamEvent) => {
    const incoming = event.order as { _id?: string; id?: string; status?: string; paymentStatus?: Order["paymentStatus"] };
    const incomingId = incoming._id || incoming.id;
    setOrder((prev) => {
      if (!prev || !incomingId || prev.id !== String(incomingId)) return prev;
      return {
        ...prev,
        status: incoming.status ?? prev.status,
        paymentStatus: incoming.paymentStatus ?? prev.paymentStatus
      };
    });
  }, []);

  useOrderStream(hasToken && Boolean(order?.id), handleStreamEvent);

  const stepIndex = resolveStepIndex(order?.status);
  const isCancelled = stepIndex === -1;

  return (
    <main className="success-page">
      <div className="success-container">
        <div className="success-icon">
          <i className={`fa-solid ${isCancelled ? "fa-ban" : "fa-check"}`} />
        </div>
        <span className="section-tag">STEAM CAFE</span>
        <h1>{isCancelled ? "Order Cancelled" : "Order Confirmed!"}</h1>
        <p className="success-message">
          {isCancelled
            ? "This order has been cancelled and stock has been restored."
            : "Thank you for ordering from Steam Cafe. Your order has been received successfully."}
        </p>
        <div className="order-id-box">
          <span>ORDER NUMBER</span>
          <strong>{order?.id ?? "No recent order"}</strong>
        </div>
        {!isCancelled && (
          <div className="order-status">
            <StatusStep icon="fa-receipt" label="Order Placed" active={stepIndex >= 0} />
            <div className="status-line" />
            <StatusStep icon="fa-fire-burner" label="Preparing" active={stepIndex >= 1} />
            <div className="status-line" />
            <StatusStep
              icon="fa-motorcycle"
              label={order?.fulfillment.type === "pickup" ? "Ready for Pickup" : "On the Way"}
              active={stepIndex >= 2}
            />
            <div className="status-line" />
            <StatusStep icon="fa-house" label="Delivered" active={stepIndex >= STEP_ORDER.length - 1} />
          </div>
        )}
        <div className="order-details-card">
          <div className="details-header">
            <div>
              <span className="section-tag">ORDER DETAILS</span>
              <h2>Your Order</h2>
            </div>
            <span className="status-badge">{order?.status ?? "Pending"}</span>
          </div>
          <div className="order-items">
            {order ? (
              order.items.map((item) => (
                <div className="order-item" key={item.id}>
                  <div className="order-item-image">{item.emoji ?? "🍔"}</div>
                  <div className="order-item-info">
                    <strong>{item.name}</strong>
                    <span>Quantity: {item.quantity}</span>
                  </div>
                  <strong className="order-item-price">
                    {money(item.price * item.quantity)}
                  </strong>
                </div>
              ))
            ) : (
              <p>No order information was found.</p>
            )}
          </div>
          <div className="details-divider" />
          <div className="detail-row">
            <span>Subtotal</span>
            <strong>{money(order?.subtotal ?? 0)}</strong>
          </div>
          {(order?.bundleDiscount ?? 0) > 0 && (
            <div className="detail-row" style={{ color: "#86efac" }}>
              <span>Bundle Deal</span>
              <strong>-{money(order?.bundleDiscount)}</strong>
            </div>
          )}
          {(order?.promoDiscount ?? 0) > 0 && (
            <div className="detail-row" style={{ color: "#86efac" }}>
              <span>Promo ({order?.promoCode || "Code"})</span>
              <strong>-{money(order?.promoDiscount)}</strong>
            </div>
          )}
          <div className="detail-row">
            <span>Delivery Fee</span>
            <strong>{order && order.deliveryFee === 0 ? "Free" : money(order?.deliveryFee ?? 0)}</strong>
          </div>
          {order && (
            <div className="detail-row">
              <span>Payment</span>
              <strong style={{ textTransform: "capitalize" }}>
                {order.paymentMethod}
                {order.cardLast4 ? ` (•••• ${order.cardLast4})` : ""}
                {order.paymentStatus ? ` · ${order.paymentStatus}` : ""}
              </strong>
            </div>
          )}
          <div className="details-divider" />
          <div className="detail-total">
            <span>Total</span>
            <strong>{money(order?.total ?? 0)}</strong>
          </div>
        </div>
        {order && (
          <div className="fulfillment-card">
            <div className="fulfillment-icon">
              <i
                className={`fa-solid ${
                  order.fulfillment.type === "pickup" ? "fa-store" : "fa-motorcycle"
                }`}
              />
            </div>
            <div className="fulfillment-info">
              <span className="section-tag">FULFILLMENT</span>
              <h3>{order.fulfillment.type === "pickup" ? "Pickup" : "Delivery"}</h3>
              <p>
                {order.fulfillment.type === "pickup"
                  ? "Your order will be prepared for pickup from the selected Steam Cafe branch."
                  : `Your order will be delivered to ${order.fulfillment.address}, ${order.fulfillment.city}.`}
              </p>
            </div>
          </div>
        )}
        <div className="success-actions">
          <Link href="/menu" className="primary-btn">
            <i className="fa-solid fa-utensils" /> Order More
          </Link>
          <Link href="/order-history" className="secondary-btn">
            View Order History
          </Link>
        </div>
      </div>
    </main>
  );
}

function StatusStep({
  icon,
  label,
  active = false
}: {
  icon: string;
  label: string;
  active?: boolean;
}) {
  return (
    <div className={`status-step ${active ? "active" : ""}`}>
      <div className="status-icon">
        <i className={`fa-solid ${icon}`} />
      </div>
      <span>{label}</span>
    </div>
  );
}
