"use client";

import { useState } from "react";
import { useCart } from "@/components/cart/CartProvider";
import { Product } from "@/types";

export function ProductCard({ product }: { product: Product }) {
  const { items, add } = useCart();
  const [justAdded, setJustAdded] = useState(false);

  const availableQty = product.availableQuantity ?? product.stock;
  const inStock =
    product.available !== false &&
    product.inStock !== false &&
    (availableQty === undefined || availableQty > 0);
  const inCartQty = items.find((item) => item.id === product.id)?.quantity ?? 0;
  const atStockLimit = availableQty !== undefined && inCartQty >= availableQty;
  const isLowStock = inStock && availableQty !== undefined && availableQty <= 5;

  const handleAdd = () => {
    if (!inStock || atStockLimit) return;
    add(product);
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 800);
  };

  return (
    <article className={`menu-product-card${!inStock ? " out-of-stock" : ""}`}>
      <div className="menu-product-image">
        {product.badge && <span className="menu-product-badge">{product.badge}</span>}
        {!inStock && <span className="menu-stock-badge out">Out of Stock</span>}
        {isLowStock && <span className="menu-stock-badge low">Only {availableQty} left</span>}
        <div className="menu-product-emoji">{product.emoji}</div>
      </div>
      <div className="menu-product-info">
        <div className="menu-product-rating">
          <i className="fa-solid fa-star" /> {product.rating}
        </div>
        <h3>{product.name}</h3>
        <p>{product.description}</p>
        <div className="menu-product-bottom">
          <span className="menu-product-price">Rs. {(product.price ?? 0).toLocaleString()}</span>
          <button
            className="menu-add-button"
            type="button"
            disabled={!inStock || atStockLimit}
            onClick={handleAdd}
            style={
              !inStock || atStockLimit
                ? { opacity: 0.45, cursor: "not-allowed" }
                : justAdded
                  ? { background: "#16a34a", color: "#fff", borderColor: "#16a34a" }
                  : undefined
            }
          >
            {!inStock ? (
              "Sold Out"
            ) : atStockLimit ? (
              "Max in Cart"
            ) : justAdded ? (
              <>
                <i className="fa-solid fa-check" /> Added
              </>
            ) : (
              <>
                <i className="fa-solid fa-plus" /> Add{inCartQty > 0 ? ` (${inCartQty})` : ""}
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}
