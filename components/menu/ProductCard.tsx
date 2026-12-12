"use client";

import Image from "next/image";
import { useState } from "react";
import { useCart } from "@/components/cart/CartProvider";
import type { Product } from "@/types";

const categoryImages: Partial<Record<Product["category"], string>> = {
  burgers: "/images/menu/burger.jpg",
  pizza: "/images/menu/pizza.jpg",
  chicken: "/images/menu/wings.jpg",
  rolls: "/images/menu/rolls.jpg",
  sandwiches: "/images/menu/sandwich.jpg",
  fries: "/images/menu/fries.jpg"
};

function getProductImage(product: Product) {
  if (product.name === "Tower Burger") return "/images/menu/tower-burger.jpg";
  if (product.name.toLowerCase().includes("nuggets")) return "/images/menu/chicken-bites.jpg";
  return categoryImages[product.category];
}

export function ProductCard({ product }: { product: Product }) {
  const { items, add } = useCart();
  const [justAdded, setJustAdded] = useState(false);

  const availableQty = product.availableQuantity;
  const inStock = product.inStock !== false && (availableQty === undefined || availableQty > 0);
  const inCartQty = items.find((item) => item.id === product.id)?.quantity ?? 0;
  const atStockLimit = availableQty !== undefined && inCartQty >= availableQty;
  const isLowStock = inStock && availableQty !== undefined && availableQty <= 5;
  const image = getProductImage(product);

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
        {image ? (
          <Image
            className="menu-product-photo"
            src={image}
            alt={product.name}
            fill
            sizes="(max-width: 700px) 100vw, 33vw"
          />
        ) : (
          <div className="menu-product-emoji">{product.emoji}</div>
        )}
      </div>
      <div className="menu-product-info">
        {product.rating > 0 && (
          <div className="menu-product-rating">
            <i className="fa-solid fa-star" /> {product.rating}
          </div>
        )}
        <h3>{product.name}</h3>
        <p>{product.description}</p>
        <div className="menu-product-bottom">
          <span className="menu-product-price">Rs. {(product.price ?? 0).toLocaleString()}</span>
          <button
            className="menu-add-button"
            type="button"
            disabled={!inStock || atStockLimit}
            onClick={handleAdd}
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
