"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { products as fallbackProducts } from "@/lib/products";
import { ProductCard } from "@/components/menu/ProductCard";
import type { Product } from "@/types";

const filters: Array<[string, string]> = [
  ["all", "All"],
  ["burgers", "🍔 Burgers"],
  ["pizza", "🍕 Pizza"],
  ["chicken", "🍗 Chicken"],
  ["fries", "🍟 Fries"],
  ["drinks", "🥤 Drinks"]
];

export default function MenuPage() {
  const [category, setCategory] = useState<string>("all");
  const [initialized, setInitialized] = useState(false);
  const [search, setSearch] = useState("");
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [offlineError, setOfflineError] = useState("");

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("category");
    if (value && filters.some(([categoryName]) => categoryName === value)) {
      setCategory(value);
    }
    setInitialized(true);
  }, []);

  const loadMenu = useCallback(async (selectedCategory: string, signal?: AbortSignal) => {
    setLoading(true);
    setOfflineError("");
    const query =
      selectedCategory !== "all" ? `?category=${encodeURIComponent(selectedCategory)}` : "";

    try {
      const response = await fetch(`/api/v1/products${query}`, { signal });
      if (!response.ok) {
        throw new Error(`Unable to load live menu (${response.status}).`);
      }
      const data: unknown = await response.json();
      if (!Array.isArray(data)) {
        throw new Error("Invalid menu response.");
      }
      setCatalog(data as Product[]);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setOfflineError("Live stock is currently unavailable. Showing cached offline menu.");
      setCatalog(
        selectedCategory === "all"
          ? fallbackProducts
          : fallbackProducts.filter((product) => product.category === selectedCategory)
      );
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!initialized) return;
    const controller = new AbortController();
    loadMenu(category, controller.signal);
    return () => controller.abort();
  }, [category, initialized, loadMenu]);

  const filtered = useMemo(() => {
    const term = search.toLowerCase().trim();
    return catalog.filter((product) => {
      const matchesCategory = category === "all" || product.category === category;
      if (!matchesCategory) return false;
      if (!term) return true;
      return `${product.name} ${product.description}`.toLowerCase().includes(term);
    });
  }, [catalog, category, search]);

  return (
    <main>
      <section className="menu-hero">
        <div className="container">
          <p className="section-label">STEAM CAFE MENU</p>
          <h1>
            What are you <span>craving?</span>
          </h1>
          <p>Explore our delicious selection of burgers, pizzas, chicken, fries and drinks.</p>
        </div>
      </section>
      <section className="menu-main">
        <div className="container">
          <div className="menu-search">
            <i className="fa-solid fa-magnifying-glass" />
            <input
              aria-label="Search menu"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search your favourite food..."
            />
          </div>
          <div className="menu-categories">
            {filters.map(([value, label]) => (
              <button
                type="button"
                key={value}
                className={`category-filter ${category === value ? "active" : ""}`}
                onClick={() => setCategory(value)}
              >
                {label}
              </button>
            ))}
          </div>
          {offlineError && (
            <div className="menu-status-banner" role="status">
              <span>
                <i className="fa-solid fa-triangle-exclamation" /> {offlineError}
              </span>
              <button type="button" onClick={() => loadMenu(category)}>
                Retry
              </button>
            </div>
          )}
          <div className="menu-header">
            <div>
              <p className="section-label">OUR MENU</p>
              <h2>
                {category === "all"
                  ? "All Items"
                  : filters.find(([value]) => value === category)?.[1].replace(/[^a-zA-Z ]/g, "")}
              </h2>
            </div>
            <span id="product-count">
              {loading ? "Loading..." : `${filtered.length} items`}
            </span>
          </div>
          {loading ? (
            <div className="menu-product-grid" aria-busy="true" aria-label="Loading menu">
              {Array.from({ length: 8 }).map((_, index) => (
                <div className="menu-skeleton-card" key={index} />
              ))}
            </div>
          ) : (
            <>
              <div className="menu-product-grid">
                {filtered.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
              {filtered.length === 0 && (
                <div className="no-results">
                  <div>🍽️</div>
                  <h3>No food found</h3>
                  <p>Try another search or category.</p>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </main>
  );
}
