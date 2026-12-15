"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { CartItem, Product } from "@/types";
import { itemCount, readCart, saveCart, subtotal as calcSubtotal } from "@/lib/cart";
import { calculateOrderPricing } from "@/lib/deals";

type CartContextValue = {
  items: CartItem[];
  count: number;
  subtotal: number;
  discount: number;
  appliedDeals: string[];
  add: (product: Product) => void;
  addItems: (entries: Array<{ product: Product; quantity: number }>) => void;
  addMany: (entries: Array<{ product: Product; quantity: number }>) => void;
  change: (id: number, amount: number) => void;
  remove: (id: number) => void;
  clear: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);

function appendProductToCart(prev: CartItem[], product: Product, quantityToAdd = 1): CartItem[] {
  const maxQty =
    typeof product.availableQuantity === "number"
      ? product.availableQuantity
      : typeof product.stock === "number"
        ? product.stock
        : Infinity;
  if (product.available === false || product.inStock === false || maxQty <= 0) {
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

  const updateCart = useCallback((updater: (prev: CartItem[]) => CartItem[]) => {
    setItems((prev) => {
      const next = updater(prev);
      saveCart(next);
      window.dispatchEvent(new Event("steam-cafe-cart-updated"));
      return next;
    });
  }, []);

  const add = useCallback(
    (product: Product) => updateCart((prev) => appendProductToCart(prev, product)),
    [updateCart]
  );

  const addMany = useCallback(
    (entries: Array<{ product: Product; quantity: number }>) => {
      updateCart((prev) => {
        return entries.reduce(
          (next, entry) => appendProductToCart(next, entry.product, entry.quantity),
          prev
        );
      });
    },
    [updateCart]
  );

  const addItems = addMany;

  const change = useCallback(
    (id: number, amount: number) => {
      updateCart((prev) =>
        prev
          .map((item) => (item.id === id ? { ...item, quantity: item.quantity + amount } : item))
          .filter((item) => item.quantity > 0)
      );
    },
    [updateCart]
  );

  const remove = useCallback(
    (id: number) => {
      updateCart((prev) => prev.filter((item) => item.id !== id));
    },
    [updateCart]
  );

  const clear = useCallback(() => {
    updateCart(() => []);
  }, [updateCart]);

  const value = useMemo(() => {
    const subtotalValue = calcSubtotal(items);
    const pricing = calculateOrderPricing(
      items.map((item) => ({ productId: item.id, quantity: item.quantity, unitPrice: item.price })),
      "pickup",
      0
    );
    return {
      items,
      count: itemCount(items),
      subtotal: subtotalValue,
      discount: pricing.bundleDiscount,
      appliedDeals: pricing.appliedBundles.map(({ title }) => title),
      add,
      addItems,
      addMany,
      change,
      remove,
      clear
    };
  }, [items, add, addItems, addMany, change, remove, clear]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside CartProvider");
  return context;
}
