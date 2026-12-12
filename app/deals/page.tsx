"use client";

import Link from "next/link";
import { useState } from "react";
import { useCart } from "@/components/cart/CartProvider";
import { money } from "@/lib/cart";
import { DEAL_BUNDLES, PROMO_CODES, type DealBundle } from "@/lib/deals";
import { getProduct } from "@/lib/products";
import type { Product } from "@/types";

export default function DealsPage() {
  const { addMany } = useCart();
  const [addedDealId, setAddedDealId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const handleAddDeal = (bundle: DealBundle) => {
    const entries: Array<{ product: Product; quantity: number }> = [];
    for (const item of bundle.items) {
      const product = getProduct(item.productId);
      if (product) {
        entries.push({ product, quantity: item.quantity });
      }
    }
    if (entries.length > 0) {
      addMany(entries);
      setAddedDealId(bundle.id);
      window.setTimeout(() => {
        setAddedDealId((curr) => (curr === bundle.id ? null : curr));
      }, 2000);
    }
  };

  const handleCopyCode = (code: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    setCopiedCode(code);
    window.setTimeout(() => {
      setCopiedCode((curr) => (curr === code ? null : curr));
    }, 1800);
  };

  return (
    <main>
      <section className="menu-hero">
        <div className="container">
          <p className="section-label">STEAM CAFE DEALS</p>
          <h1>
            More flavour, <span>better value.</span>
          </h1>
          <p>Combo offers are being updated. Browse the current food menu and check back for future deals.</p>
        </div>
      </section>

      <section className="section">
        <div className="container" style={{ display: "grid", gap: "24px" }}>
          {DEAL_BUNDLES.length === 0 ? (
            <div className="deal-banner">
              <div>
                <p className="section-label">MENU UPDATE</p>
                <h2>Combo offers are being updated</h2>
                <p>Browse the current menu for individual items while we confirm today&apos;s combos.</p>
                <Link href="/menu" className="btn btn-primary">
                  View Menu <i className="fa-solid fa-arrow-right" />
                </Link>
              </div>
            </div>
          ) : DEAL_BUNDLES.map((bundle) => {
            const savings = bundle.originalPrice - bundle.bundlePrice;
            const isAdded = addedDealId === bundle.id;
            return (
              <div className="deal-banner" key={bundle.id}>
                <div>
                  <p className="section-label">{bundle.tag}</p>
                  <h2>{bundle.title}</h2>
                  <p>{bundle.description}</p>
                  <div style={{ display: "flex", alignItems: "baseline", gap: "12px", marginBottom: "18px", flexWrap: "wrap" }}>
                    <strong style={{ fontSize: "1.6rem", color: "#f5a623" }}>
                      {money(bundle.bundlePrice)}
                    </strong>
                    <span style={{ textDecoration: "line-through", color: "#888", fontSize: "0.95rem" }}>
                      {money(bundle.originalPrice)}
                    </span>
                    <span
                      style={{
                        background: "rgba(34, 197, 94, 0.16)",
                        color: "#86efac",
                        padding: "4px 10px",
                        borderRadius: "999px",
                        fontSize: "0.78rem",
                        fontWeight: 700
                      }}
                    >
                      Save {money(savings)}
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "center" }}>
                    <button
                      className="btn btn-primary"
                      type="button"
                      onClick={() => handleAddDeal(bundle)}
                    >
                      {isAdded ? (
                        <>
                          Added to Cart <i className="fa-solid fa-check" />
                        </>
                      ) : (
                        <>
                          Add Deal to Cart <i className="fa-solid fa-plus" />
                        </>
                      )}
                    </button>
                    {isAdded && (
                      <Link href="/checkout" className="btn btn-outline">
                        Go to Checkout <i className="fa-solid fa-arrow-right" />
                      </Link>
                    )}
                  </div>
                </div>
                <div className="deal-emoji" aria-hidden="true">
                  {bundle.emoji}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="section" style={{ paddingTop: 0 }}>
        <div className="container">
          <div style={{ marginBottom: "20px" }}>
            <p className="section-label">PROMO CODES</p>
            <h2>Extra savings at checkout</h2>
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
              gap: "16px"
            }}
          >
            {Object.values(PROMO_CODES).map((promo) => (
              <div
                key={promo.code}
                style={{
                  background: "#141414",
                  border: "1px dashed rgba(245, 166, 35, 0.45)",
                  borderRadius: "14px",
                  padding: "18px",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: "12px"
                }}
              >
                <div>
                  <strong style={{ fontFamily: "monospace", fontSize: "1.15rem", color: "#f5a623" }}>
                    {promo.code}
                  </strong>
                  <p style={{ color: "#bbb", fontSize: "0.88rem", margin: "6px 0 0" }}>
                    {promo.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyCode(promo.code)}
                  style={{
                    alignSelf: "flex-start",
                    background: "#1f1f1f",
                    color: "#fff",
                    border: "1px solid rgba(255,255,255,0.14)",
                    padding: "7px 12px",
                    borderRadius: "8px",
                    fontSize: "0.8rem",
                    cursor: "pointer"
                  }}
                >
                  {copiedCode === promo.code ? "Copied!" : "Copy Code"}
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
