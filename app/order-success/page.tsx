"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { money } from "@/lib/cart";
import { readOrders } from "@/lib/orders";
import { Fulfillment, Order } from "@/types";

interface ApiOrderItem {
  productId?: number;
  id?: number;
  name: string;
  unitPrice?: number;
  price?: number;
  quantity: number;
  emoji?: string;
}

interface ApiOrder {
  _id?: string;
  id?: string;
  items?: ApiOrderItem[];
  subtotal?: number;
  discount?: number;
  appliedDeals?: string[];
  deliveryFee?: number;
  total?: number;
  fulfillment?: Fulfillment;
  paymentMethod?: string;
  notes?: string;
  status?: string;
  createdAt?: string;
}

const STEP_INDEX: Record<string, number> = {
  Pending: 0,
  Preparing: 1,
  Ready: 2,
  Delivered: 3
};

export default function OrderSuccessPage() {
  const [order, setOrder] = useState<Order | null>(null);

  useEffect(() => {
    const orders = readOrders();
    const latestLocal = orders.at(-1) ?? null;
    const params = new URLSearchParams(window.location.search);
    const targetId = params.get("orderId") || latestLocal?.id;

    if (latestLocal && (!params.get("orderId") || latestLocal.id === params.get("orderId"))) {
      setOrder(latestLocal);
    }

    const token = window.sessionStorage.getItem("steamCafeAuthToken");
    if (token && targetId && /^[0-9a-fA-F]{24}$/.test(targetId)) {
      fetch(`/api/v1/orders/${targetId}`, {
        headers: { Authorization: `Bearer ${token}` }
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((d: ApiOrder | null) => {
          if (!d) return;
          setOrder({
            id: d._id?.toString() || d.id || targetId,
            items: (d.items || []).map((it) => ({
              id: it.productId || it.id || 0,
              name: it.name || "Item",
              price: it.unitPrice ?? it.price ?? 0,
              quantity: it.quantity || 1,
              emoji: it.emoji ?? "🍔"
            })),
            subtotal: d.subtotal ?? 0,
            discount: d.discount ?? 0,
            appliedDeals: d.appliedDeals ?? [],
            deliveryFee: d.deliveryFee ?? 0,
            total: d.total ?? 0,
            fulfillment: d.fulfillment || { type: "delivery" },
            paymentMethod: d.paymentMethod || "cash",
            notes: d.notes || "",
            status: d.status || "Pending",
            createdAt: d.createdAt ? new Date(d.createdAt).toISOString() : new Date().toISOString()
          });
        })
        .catch(() => {
          // keep cached order
        });
    }
  }, []);

  const currentStatus = order?.status ?? "Pending";
  const isCancelled = currentStatus === "Cancelled";
  const activeIndex = STEP_INDEX[currentStatus] ?? 0;

  return (
    <main className="success-page">
      <div className="success-container">
        <div className="success-icon">
          <i className={`fa-solid ${isCancelled ? "fa-xmark" : "fa-check"}`} />
        </div>
        <span className="section-tag">STEAM CAFE</span>
        <h1>{isCancelled ? "Order Cancelled" : "Order Confirmed!"}</h1>
        <p className="success-message">
          {isCancelled
            ? "This order has been cancelled."
            : "Thank you for ordering from Steam Cafe. Your order has been received successfully."}
        </p>
        <div className="order-id-box">
          <span>ORDER NUMBER</span>
          <strong>{order?.id ?? "No recent order"}</strong>
        </div>

        {!isCancelled && (
          <div className="order-status">
            <StatusStep icon="fa-receipt" label="Order Placed" active={activeIndex >= 0} />
            <div className="status-line" />
            <StatusStep icon="fa-fire-burner" label="Preparing" active={activeIndex >= 1} />
            <div className="status-line" />
            <StatusStep
              icon={order?.fulfillment.type === "pickup" ? "fa-store" : "fa-motorcycle"}
              label={order?.fulfillment.type === "pickup" ? "Ready for Pickup" : "On the Way"}
              active={activeIndex >= 2}
            />
            <div className="status-line" />
            <StatusStep icon="fa-house" label="Delivered" active={activeIndex >= 3} />
          </div>
        )}

        <div className="order-details-card">
          <div className="details-header">
            <div>
              <span className="section-tag">ORDER DETAILS</span>
              <h2>Your Order</h2>
            </div>
            <span className="status-badge">{currentStatus}</span>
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
                  <strong className="order-item-price">{money(item.price * item.quantity)}</strong>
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
          {order?.discount && order.discount > 0 ? (
            <div className="detail-row" style={{ color: "#4ade80" }}>
              <span>Deal Discount</span>
              <strong>−{money(order.discount)}</strong>
            </div>
          ) : null}
          <div className="detail-row">
            <span>Delivery Fee</span>
            <strong>{money(order?.deliveryFee ?? 0)}</strong>
          </div>
          <div className="details-divider" />
          <div className="detail-total">
            <span>Total</span>
            <strong>{money(order?.total ?? 0)}</strong>
          </div>
        </div>

        {order && (
          <div className="fulfillment-card">
            <div className="fulfillment-icon">
              <i className={`fa-solid ${order.fulfillment.type === "pickup" ? "fa-store" : "fa-motorcycle"}`} />
            </div>
            <div className="fulfillment-info">
              <span className="section-tag">FULFILLMENT</span>
              <h3>{order.fulfillment.type === "pickup" ? "Pickup" : "Delivery"}</h3>
              <p>
                {order.fulfillment.type === "pickup"
                  ? `Your order will be prepared for pickup from the ${order.fulfillment.branch || "main"} Steam Cafe branch.`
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

function StatusStep({ icon, label, active = false }: { icon: string; label: string; active?: boolean }) {
  return (
    <div className={`status-step ${active ? "active" : ""}`}>
      <div className="status-icon">
        <i className={`fa-solid ${icon}`} />
      </div>
      <span>{label}</span>
    </div>
  );
}
