"use client";

import { useState } from "react";
import { useCart } from "@/components/cart/CartProvider";
import { Product } from "@/types";

export function ProductCard({ product }: { product: Product }) {
  const { add } = useCart();
  const [justAdded, setJustAdded] = useState(false);

  const isOutOfStock = product.available === false || (typeof product.stock === "number" && product.stock <= 0);

  const handleAdd = () => {
    if (isOutOfStock) return;
    add(product);
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 900);
  };

  return (
    <article className="menu-product-card">
      <div className="menu-product-image">
        {isOutOfStock ? (
          <span className="menu-product-badge" style={{ background: "#ef4444", color: "#fff" }}>
            Out of Stock
          </span>
        ) : (
          product.badge && <span className="menu-product-badge">{product.badge}</span>
        )}
        <div className="menu-product-emoji">{product.emoji}</div>
      </div>
      <div className="menu-product-info">
        <div className="menu-product-rating">
          <i className="fa-solid fa-star" /> {product.rating}
          {typeof product.stock === "number" && product.stock > 0 && product.stock <= 5 && (
            <span style={{ marginLeft: "8px", fontSize: "0.75rem", color: "#f59e0b" }}>
              Only {product.stock} left
            </span>
          )}
        </div>
        <h3>{product.name}</h3>
        <p>{product.description}</p>
        <div className="menu-product-bottom">
          <span className="menu-product-price">Rs. {product.price.toLocaleString()}</span>
          <button
            className="menu-add-button"
            type="button"
            disabled={isOutOfStock}
            onClick={handleAdd}
            style={
              isOutOfStock
                ? { opacity: 0.45, cursor: "not-allowed" }
                : justAdded
                  ? { background: "#16a34a", color: "#fff", borderColor: "#16a34a" }
                  : undefined
            }
          >
            {isOutOfStock ? (
              "Sold Out"
            ) : justAdded ? (
              <>
                <i className="fa-solid fa-check" /> Added
              </>
            ) : (
              <>
                <i className="fa-solid fa-plus" /> Add
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}
