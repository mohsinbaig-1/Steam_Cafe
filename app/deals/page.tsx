"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useCart } from "@/components/cart/CartProvider";
import { DEALS, getDealRegularPrice } from "@/lib/deals";
import { getProduct, products as defaultProducts } from "@/lib/products";
import { money } from "@/lib/cart";
import type { Deal, Product } from "@/types";

export default function DealsPage() {
  const { addItems } = useCart();
  const [catalog, setCatalog] = useState<Product[]>(defaultProducts);
  const [addedDealId, setAddedDealId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/products")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: unknown) => {
        if (!cancelled && Array.isArray(data) && data.length > 0) {
          setCatalog(data as Product[]);
        }
      })
      .catch(() => {
        // Fallback to static products
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const productMap = new Map(catalog.map((p) => [p.id, p]));

  const addDealToCart = (deal: Deal) => {
    const entries = deal.items
      .map((item) => {
        const product = productMap.get(item.productId) ?? getProduct(item.productId);
        return product ? { product, quantity: item.quantity } : null;
      })
      .filter((entry): entry is { product: Product; quantity: number } => Boolean(entry));

    if (entries.length > 0) {
      addItems(entries);
      setAddedDealId(deal.id);
      window.setTimeout(() => setAddedDealId(null), 1500);
    }
  };

  return (
    <main>
      <section className="menu-hero">
        <div className="container">
          <p className="section-label">STEAM CAFE DEALS</p>
          <h1>More flavour, <span>better value.</span></h1>
          <p>Enjoy curated bundles made for sharing. Bundle discounts are automatically applied in your cart and checkout.</p>
        </div>
      </section>
      <section className="section">
        <div className="container" style={{ display: "grid", gap: "24px" }}>
          {DEALS.map((deal) => {
            const regularPrice = getDealRegularPrice(
              deal,
              new Map(catalog.map((p) => [p.id, p.price]))
            );
            const savings = Math.max(0, regularPrice - deal.dealPrice);
            const isAdded = addedDealId === deal.id;

            return (
              <div className="deal-banner" key={deal.id}>
                <div>
                  <p className="section-label">{deal.badge}</p>
                  <h2>{deal.name}</h2>
                  <p>{deal.description}</p>
                  <div style={{ display: "flex", alignItems: "baseline", gap: "12px", marginBottom: "18px", flexWrap: "wrap" }}>
                    <strong>{money(deal.dealPrice)}</strong>
                    {savings > 0 && (
                      <>
                        <span style={{ textDecoration: "line-through", color: "#888", fontSize: "0.95rem" }}>
                          {money(regularPrice)}
                        </span>
                        <span style={{ background: "rgba(34, 197, 94, 0.16)", color: "#4ade80", padding: "3px 10px", borderRadius: "999px", fontSize: "0.8rem", fontWeight: 700 }}>
                          Save {money(savings)}
                        </span>
                      </>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "center" }}>
                    <button
                      className="btn btn-primary"
                      type="button"
                      onClick={() => addDealToCart(deal)}
                    >
                      {isAdded ? (
                        <>Added to Cart <i className="fa-solid fa-check" /></>
                      ) : (
                        <>Add Deal to Cart <i className="fa-solid fa-plus" /></>
                      )}
                    </button>
                    {isAdded && (
                      <Link href="/cart" className="btn btn-outline">
                        View Cart <i className="fa-solid fa-arrow-right" />
                      </Link>
                    )}
                  </div>
                </div>
                <div className="deal-emoji" aria-hidden="true">{deal.emoji}</div>
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}
