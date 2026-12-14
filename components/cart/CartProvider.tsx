"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { CartItem, Product } from "@/types";
import { itemCount, readCart, saveCart, subtotal as calcSubtotal } from "@/lib/cart";
import { calculateDealSummary } from "@/lib/deals";

type CartContextValue = {
  items: CartItem[];
  count: number;
  subtotal: number;
  discount: number;
  appliedDeals: string[];
  add: (product: Product) => void;
  addItems: (entries: Array<{ product: Product; quantity: number }>) => void;
  change: (id: number, amount: number) => void;
  remove: (id: number) => void;
  clear: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);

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
    (product: Product) => {
      updateCart((prev) => {
        const existing = prev.find((item) => item.id === product.id);
        return existing
          ? prev.map((item) =>
              item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
            )
          : [...prev, { id: product.id, name: product.name, price: product.price, emoji: product.emoji, quantity: 1 }];
      });
    },
    [updateCart]
  );

  const addItems = useCallback(
    (entries: Array<{ product: Product; quantity: number }>) => {
      updateCart((prev) => {
        let next = [...prev];
        for (const { product, quantity } of entries) {
          if (quantity <= 0) continue;
          const existing = next.find((item) => item.id === product.id);
          if (existing) {
            next = next.map((item) =>
              item.id === product.id ? { ...item, quantity: item.quantity + quantity } : item
            );
          } else {
            next.push({
              id: product.id,
              name: product.name,
              price: product.price,
              emoji: product.emoji,
              quantity
            });
          }
        }
        return next;
      });
    },
    [updateCart]
  );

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
    const dealSummary = calculateDealSummary(
      items.map((item) => ({ productId: item.id, quantity: item.quantity, unitPrice: item.price }))
    );
    const discount = Math.min(subtotalValue, dealSummary.discount);
    return {
      items,
      count: itemCount(items),
      subtotal: subtotalValue,
      discount,
      appliedDeals: dealSummary.appliedDeals,
      add,
      addItems,
      change,
      remove,
      clear
    };
  }, [items, add, addItems, change, remove, clear]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside CartProvider");
  return context;
}
