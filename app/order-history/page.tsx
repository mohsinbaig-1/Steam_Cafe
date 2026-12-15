"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useOrderStream, type ClientOrderStreamEvent } from "@/lib/client/useOrderStream";
import { money } from "@/lib/cart";
import { readOrders } from "@/lib/orders";
import { Fulfillment, Order, PaymentStatus } from "@/types";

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
  bundleDiscount?: number;
  promoDiscount?: number;
  discount?: number;
  promoCode?: string;
  deliveryFee?: number;
  total?: number;
  fulfillment?: Fulfillment;
  paymentMethod?: string;
  paymentStatus?: PaymentStatus;
  cardLast4?: string;
  notes?: string;
  status?: string;
  createdAt?: string;
}

const filters = ["all", "pending", "preparing", "ready", "completed", "cancelled"];

const normalizedStatus = (status: string) => {
  const value = status.toLowerCase();
  if (value === "preparing" || value === "ready") return value;
  if (["completed", "delivered", "complete"].includes(value)) return "completed";
  if (["cancelled", "canceled", "cancel"].includes(value)) return "cancelled";
  return "pending";
};

function mapApiOrder(d: ApiOrder): Order {
  return {
    id: d._id?.toString() || d.id || "SC-ORDER",
    items: (d.items || []).map((it) => ({
      id: it.productId || it.id || 0,
      name: it.name || "Item",
      price: it.unitPrice ?? it.price ?? 0,
      quantity: it.quantity || 1,
      emoji: it.emoji ?? "🍔"
    })),
    subtotal: d.subtotal ?? 0,
    bundleDiscount: d.bundleDiscount ?? 0,
    promoDiscount: d.promoDiscount ?? 0,
    discount: d.discount ?? 0,
    promoCode: d.promoCode || "",
    deliveryFee: d.deliveryFee ?? 0,
    total: d.total ?? 0,
    fulfillment: d.fulfillment || { type: "delivery" },
    paymentMethod: d.paymentMethod || "cash",
    paymentStatus: d.paymentStatus,
    cardLast4: d.cardLast4,
    notes: d.notes || "",
    status: d.status || "Pending",
    createdAt: d.createdAt ? new Date(d.createdAt).toISOString() : new Date().toISOString()
  };
}

export default function OrderHistoryPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasToken, setHasToken] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  useEffect(() => {
    async function loadOrders() {
      const token =
        typeof window !== "undefined" ? window.sessionStorage.getItem("steamCafeAuthToken") : null;
      setHasToken(Boolean(token));

      if (token) {
        try {
          const res = await fetch("/api/v1/orders", {
            headers: { Authorization: `Bearer ${token}` }
          });
          if (res.ok) {
            const data: unknown = await res.json();
            if (Array.isArray(data)) {
              const mapped = (data as ApiOrder[]).map(mapApiOrder);
              setOrders(mapped);
              setLoading(false);
              return;
            }
          }
        } catch (e) {
          console.error("Failed to fetch cloud orders:", e);
        }
      }

      setOrders(readOrders());
      setLoading(false);
    }

    loadOrders();
  }, []);

  const handleStreamEvent = useCallback((event: ClientOrderStreamEvent) => {
    const incoming = mapApiOrder(event.order as unknown as ApiOrder);
    setOrders((prev) => {
      const exists = prev.some((o) => o.id === incoming.id);
      if (exists) {
        return prev.map((o) => (o.id === incoming.id ? { ...o, ...incoming } : o));
      }
      return [incoming, ...prev];
    });
  }, []);

  const { connected: liveConnected } = useOrderStream(hasToken, handleStreamEvent);

  const handleCancelOrder = async (order: Order) => {
    if (!confirm("Are you sure you want to cancel this pending order?")) return;
    const token =
      typeof window !== "undefined" ? window.sessionStorage.getItem("steamCafeAuthToken") : null;
    if (!token) {
      setActionMessage({ type: "err", text: "Please log in to cancel your order." });
      return;
    }

    setCancellingId(order.id);
    setActionMessage(null);
    try {
      const res = await fetch(`/api/v1/orders/${order.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ status: "Cancelled" })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Unable to cancel this order.");
      }

      const updated = mapApiOrder(data as ApiOrder);
      setOrders((prev) => prev.map((o) => (o.id === order.id ? updated : o)));
      setActionMessage({
        type: "ok",
        text:
          updated.paymentStatus === "refunded"
            ? "Order cancelled, stock restored, and card payment marked as refunded."
            : "Order cancelled and stock restored."
      });
    } catch (err) {
      setActionMessage({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to cancel order."
      });
    } finally {
      setCancellingId(null);
    }
  };

  const visible = orders
    .filter((order) => filter === "all" || normalizedStatus(order.status) === filter)
    .slice()
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return (
    <main className="history-page">
      <section className="history-hero">
        <div className="container">
          <span className="section-tag">STEAM CAFE</span>
          <h1>Your Order History</h1>
          <p>
            Review your previous orders and track status updates in real time.
            {liveConnected && " (Live updates connected)"}
          </p>
        </div>
      </section>
      <section className="history-content container">
        <div className="history-toolbar">
          <div>
            <span className="section-label">YOUR ORDERS</span>
            <h2>Recent orders</h2>
          </div>
          <div className="order-filters" role="group" aria-label="Filter orders">
            {filters.map((value) => (
              <button
                type="button"
                key={value}
                className={`filter-button ${filter === value ? "active" : ""}`}
                onClick={() => setFilter(value)}
              >
                {value === "all" ? "All Orders" : value[0].toUpperCase() + value.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {actionMessage && (
          <div className={`history-alert ${actionMessage.type}`} role="status">
            {actionMessage.text}
          </div>
        )}

        {loading ? (
          <div className="empty-history">
            <p>Loading your orders...</p>
          </div>
        ) : (
          <div className="order-history-list">
            {visible.map((order) => {
              const statusKey = normalizedStatus(order.status);
              const isPending = statusKey === "pending";
              const isCancelling = cancellingId === order.id;

              return (
                <article
                  className={`order-card ${expanded === order.id ? "expanded" : ""}`}
                  key={order.id}
                >
                  <div className="order-card-header">
                    <div>
                      <h3>{order.id}</h3>
                      <p className="order-date">
                        {new Date(order.createdAt).toLocaleDateString(undefined, {
                          day: "numeric",
                          month: "short",
                          year: "numeric"
                        })}
                      </p>
                    </div>
                    <span className={`status-badge ${statusKey}`}>{statusKey}</span>
                  </div>
                  <div className="order-card-summary">
                    <span>{order.items.reduce((total, item) => total + item.quantity, 0)} items</span>
                    <span>{order.fulfillment.type === "pickup" ? "Pickup" : "Delivery"}</span>
                    {order.paymentStatus && (
                      <span className="payment-status-chip">
                        {order.paymentStatus}
                      </span>
                    )}
                    <strong className="order-total">{money(order.total)}</strong>
                  </div>
                  <div className="order-card-footer">
                    <span>Order details</span>
                    <div className="order-card-actions">
                      {isPending && hasToken && (
                        <button
                          className="cancel-order-button"
                          type="button"
                          disabled={isCancelling}
                          onClick={() => handleCancelOrder(order)}
                        >
                          {isCancelling ? "Cancelling..." : "Cancel Order"}
                        </button>
                      )}
                      <button
                        className="details-button"
                        type="button"
                        aria-expanded={expanded === order.id}
                        onClick={() => setExpanded(expanded === order.id ? null : order.id)}
                      >
                        {expanded === order.id ? "Hide Details" : "View Details"}
                      </button>
                    </div>
                  </div>
                  <div className="order-details">
                    <h4>Items</h4>
                    {order.items.map((item) => (
                      <div className="order-item" key={item.id}>
                        <div>
                          <div className="order-item-name">{item.name}</div>
                          <div className="order-item-meta">Qty: {item.quantity}</div>
                        </div>
                        <strong className="order-item-price">
                          {money(item.price * item.quantity)}
                        </strong>
                      </div>
                    ))}
                    <div className="order-summary">
                      <SummaryRow label="Subtotal" value={money(order.subtotal)} />
                      {(order.bundleDiscount ?? 0) > 0 && (
                        <SummaryRow
                          label="Bundle deal"
                          value={`-${money(order.bundleDiscount)}`}
                        />
                      )}
                      {(order.promoDiscount ?? 0) > 0 && (
                        <SummaryRow
                          label={`Promo (${order.promoCode || "Code"})`}
                          value={`-${money(order.promoDiscount)}`}
                        />
                      )}
                      <SummaryRow label="Delivery fee" value={money(order.deliveryFee)} />
                      <SummaryRow label="Total" value={money(order.total)} total />
                    </div>
                    <div className="order-info">
                      <div className="order-info-row">
                        <span>Fulfillment</span>
                        <strong>{order.fulfillment.type === "pickup" ? "Pickup" : "Delivery"}</strong>
                      </div>
                      <div className="order-info-row">
                        <span>Payment</span>
                        <strong>
                          {order.paymentMethod}
                          {order.cardLast4 ? ` (•••• ${order.cardLast4})` : ""}
                          {order.paymentStatus ? ` · ${order.paymentStatus}` : ""}
                        </strong>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {!loading && !visible.length && (
          <div className="empty-history">
            <div className="empty-icon">
              <i className="fa-solid fa-receipt" />
            </div>
            <h2>{orders.length ? "No matching orders" : "No orders yet"}</h2>
            <p>
              {orders.length
                ? "Try another status filter to find your saved orders."
                : "Your orders will appear here after you place your first order."}
            </p>
            <div className="empty-actions">
              <Link className="btn btn-primary" href="/menu">
                Explore the Menu <i className="fa-solid fa-arrow-right" />
              </Link>
              <Link className="btn btn-secondary" href="/">
                Back to Home
              </Link>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}

function SummaryRow({
  label,
  value,
  total = false
}: {
  label: string;
  value: string;
  total?: boolean;
}) {
  return (
    <div className={`summary-row ${total ? "total" : ""}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
