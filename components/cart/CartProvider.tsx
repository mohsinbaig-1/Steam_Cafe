"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { CartItem, Product } from "@/types";
import { itemCount, readCart, saveCart, subtotal } from "@/lib/cart";

type CartContextValue = {
  items: CartItem[];
  count: number;
  subtotal: number;
  add: (product: Product) => void;
  addMany: (entries: Array<{ product: Product; quantity: number }>) => void;
  change: (id: number, amount: number) => void;
  remove: (id: number) => void;
  clear: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);

function appendProductToCart(prev: CartItem[], product: Product, quantityToAdd = 1): CartItem[] {
  const maxQty =
    typeof product.availableQuantity === "number" ? product.availableQuantity : Infinity;
  if (product.inStock === false || maxQty <= 0) {
    return prev;
  }

  const existing = prev.find((item) => item.id === product.id);
  const currentQty = existing?.quantity ?? 0;
  const nextQty = Math.min(maxQty, currentQty + quantityToAdd);
  if (nextQty <= currentQty) {
    return prev;
  }

  if (existing) {
    return prev.map((item) =>
      item.id === product.id ? { ...item, quantity: nextQty } : item
    );
  }

  return [
    ...prev,
    {
      id: product.id,
      name: product.name,
      price: product.price,
      emoji: product.emoji,
      quantity: nextQty
    }
  ];
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  useEffect(() => setItems(readCart()), []);

  const updateCart = (updater: (prev: CartItem[]) => CartItem[]) => {
    setItems((prev) => {
      const next = updater(prev);
      saveCart(next);
      window.dispatchEvent(new Event("steam-cafe-cart-updated"));
      return next;
    });
  };

  const value = useMemo(
    () => ({
      items,
      count: itemCount(items),
      subtotal: subtotal(items),
      add: (product: Product) => updateCart((prev) => appendProductToCart(prev, product, 1)),
      addMany: (entries: Array<{ product: Product; quantity: number }>) =>
        updateCart((prev) =>
          entries.reduce(
            (acc, entry) => appendProductToCart(acc, entry.product, entry.quantity),
            prev
          )
        ),
      change: (id: number, amount: number) =>
        updateCart((prev) =>
          prev
            .map((item) => (item.id === id ? { ...item, quantity: item.quantity + amount } : item))
            .filter((item) => item.quantity > 0)
        ),
      remove: (id: number) => updateCart((prev) => prev.filter((item) => item.id !== id)),
      clear: () => updateCart(() => [])
    }),
    [items]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside CartProvider");
  return context;
}
