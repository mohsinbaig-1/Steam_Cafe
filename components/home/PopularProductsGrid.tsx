"use client";

import { useEffect, useState } from "react";
import { ProductCard } from "@/components/menu/ProductCard";
import type { Product } from "@/types";

function selectPopular(items: Product[]) {
  const featured = items.filter(
    (product) =>
      product.badge === "Popular" ||
      product.badge === "Bestseller" ||
      product.badge === "New"
  );
  if (featured.length >= 4) {
    return featured.slice(0, 4);
  }
  const featuredIds = new Set(featured.map((p) => p.id));
  const extras = items.filter((product) => !featuredIds.has(product.id));
  return [...featured, ...extras].slice(0, 4);
}

export function PopularProductsGrid({ initialProducts }: { initialProducts: Product[] }) {
  const [popular, setPopular] = useState<Product[]>(() => selectPopular(initialProducts));

  useEffect(() => {
    const controller = new AbortController();

    fetch("/api/v1/products", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: unknown) => {
        if (Array.isArray(data) && data.length > 0) {
          const livePopular = selectPopular(data as Product[]);
          if (livePopular.length > 0) {
            setPopular(livePopular);
          }
        }
      })
      .catch(() => {
        // Keep initial SSR products if live API is unavailable
      });

    return () => controller.abort();
  }, []);

  return (
    <div className="product-grid">
      {popular.map((product) => (
        <ProductCard key={product.id} product={product} />
      ))}
    </div>
  );
}
