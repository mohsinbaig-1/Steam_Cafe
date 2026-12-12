"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { money } from "@/lib/cart";
import type { Product, ProductCategory } from "@/types";

const categories: Array<{ value: ProductCategory; label: string; defaultEmoji: string }> = [
  { value: "burgers", label: "Burgers", defaultEmoji: "🍔" },
  { value: "pizza", label: "Pizza", defaultEmoji: "🍕" },
  { value: "chicken", label: "Chicken", defaultEmoji: "🍗" },
  { value: "rolls", label: "Rolls", defaultEmoji: "🌯" },
  { value: "sandwiches", label: "Sandwiches", defaultEmoji: "🥪" },
  { value: "fries", label: "Fries", defaultEmoji: "🍟" },
  { value: "drinks", label: "Drinks", defaultEmoji: "🥤" }
];

type ProductFormState = {
  name: string;
  category: ProductCategory;
  price: string;
  rating: string;
  badge: string;
  emoji: string;
  description: string;
  available: boolean;
  availableQuantity: string;
};

const emptyForm: ProductFormState = {
  name: "",
  category: "burgers",
  price: "",
  rating: "4.8",
  badge: "",
  emoji: "🍔",
  description: "",
  available: true,
  availableQuantity: "100"
};

function getAuthToken() {
  if (typeof window === "undefined") return null;
  return window.sessionStorage.getItem("steamCafeAuthToken");
}

export function AdminInventoryMenuTab() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [stockFilter, setStockFilter] = useState<"all" | "low" | "out" | "hidden">("all");
  const [stockDrafts, setStockDrafts] = useState<Record<number, string>>({});
  const [busyProductId, setBusyProductId] = useState<number | null>(null);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createForm, setCreateForm] = useState<ProductFormState>(emptyForm);
  const [savingCreate, setSavingCreate] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<ProductFormState>(emptyForm);
  const [savingEdit, setSavingEdit] = useState(false);

  const fetchCatalog = useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/v1/products?includeUnavailable=1", {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to load catalog and inventory.");
      }
      const list = Array.isArray(data) ? (data as Product[]) : [];
      setProducts(list);
      const drafts: Record<number, string> = {};
      for (const item of list) {
        drafts[item.id] = String(item.availableQuantity ?? 0);
      }
      setStockDrafts(drafts);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load catalog and inventory.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  const showTempNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((current) => (current === msg ? "" : current));
    }, 3000);
  };

  const stats = useMemo(() => {
    const total = products.length;
    const availableCount = products.filter((p) => p.available !== false).length;
    const hiddenCount = total - availableCount;
    const outOfStock = products.filter((p) => (p.availableQuantity ?? 0) <= 0).length;
    const lowStock = products.filter((p) => {
      const qty = p.availableQuantity ?? 0;
      return qty > 0 && qty <= 5;
    }).length;
    return { total, availableCount, hiddenCount, outOfStock, lowStock };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return products.filter((product) => {
      if (categoryFilter !== "all" && product.category !== categoryFilter) {
        return false;
      }
      const qty = product.availableQuantity ?? 0;
      if (stockFilter === "out" && qty > 0) return false;
      if (stockFilter === "low" && (qty <= 0 || qty > 5)) return false;
      if (stockFilter === "hidden" && product.available !== false) return false;

      if (q) {
        const matches =
          product.name.toLowerCase().includes(q) ||
          product.description.toLowerCase().includes(q) ||
          product.category.toLowerCase().includes(q) ||
          String(product.id).includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [products, categoryFilter, stockFilter, searchTerm]);

  const updateStock = async (productId: number, quantity: number) => {
    const token = getAuthToken();
    if (!token) return;
    if (!Number.isInteger(quantity) || quantity < 0) {
      setError("Stock quantity must be a non-negative whole number.");
      return;
    }

    setBusyProductId(productId);
    setError("");
    try {
      const res = await fetch(`/api/v1/inventory/${productId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ availableQuantity: quantity })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Unable to update inventory.");
      }

      setProducts((prev) =>
        prev.map((p) =>
          p.id === productId
            ? {
                ...p,
                availableQuantity: quantity,
                inStock: p.available !== false && quantity > 0
              }
            : p
        )
      );
      setStockDrafts((prev) => ({ ...prev, [productId]: String(quantity) }));
      showTempNotice(`Updated stock for item #${productId} to ${quantity}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update inventory.");
    } finally {
      setBusyProductId(null);
    }
  };

  const toggleAvailability = async (product: Product) => {
    const token = getAuthToken();
    if (!token) return;

    const nextAvailable = product.available === false;
    setBusyProductId(product.id);
    setError("");
    try {
      const res = await fetch(`/api/v1/products/${product.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ available: nextAvailable })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Unable to update product visibility.");
      }

      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? (data as Product) : p))
      );
      showTempNotice(
        `${product.name} is now ${nextAvailable ? "visible on the menu" : "hidden from the menu"}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update product visibility.");
    } finally {
      setBusyProductId(null);
    }
  };

  const handleCreateProduct = async (event: FormEvent) => {
    event.preventDefault();
    const token = getAuthToken();
    if (!token) return;

    const price = Number(createForm.price);
    const rating = Number(createForm.rating || "4.8");
    const availableQuantity = Number(createForm.availableQuantity || "100");

    if (!Number.isFinite(price) || price < 0) {
      setError("Please enter a valid non-negative price.");
      return;
    }
    if (!Number.isInteger(availableQuantity) || availableQuantity < 0) {
      setError("Initial stock must be a non-negative integer.");
      return;
    }

    setSavingCreate(true);
    setError("");
    try {
      const res = await fetch("/api/v1/products", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          name: createForm.name.trim(),
          category: createForm.category,
          price,
          rating,
          badge: createForm.badge.trim(),
          emoji: createForm.emoji.trim(),
          description: createForm.description.trim(),
          available: createForm.available,
          availableQuantity
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to create menu item.");
      }

      const created = data as Product;
      setProducts((prev) => [...prev, created]);
      setStockDrafts((prev) => ({
        ...prev,
        [created.id]: String(created.availableQuantity ?? 0)
      }));
      setCreateForm(emptyForm);
      setShowCreateForm(false);
      showTempNotice(`Created "${created.name}" (#${created.id}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create menu item.");
    } finally {
      setSavingCreate(false);
    }
  };

  const startEdit = (product: Product) => {
    setEditingId(product.id);
    setEditForm({
      name: product.name,
      category: product.category,
      price: String(product.price),
      rating: String(product.rating),
      badge: product.badge || "",
      emoji: product.emoji,
      description: product.description,
      available: product.available !== false,
      availableQuantity: String(product.availableQuantity ?? 0)
    });
  };

  const handleSaveEdit = async (event: FormEvent, productId: number) => {
    event.preventDefault();
    const token = getAuthToken();
    if (!token) return;

    const price = Number(editForm.price);
    const rating = Number(editForm.rating);
    if (!Number.isFinite(price) || price < 0) {
      setError("Please enter a valid non-negative price.");
      return;
    }
    if (!Number.isFinite(rating) || rating < 0 || rating > 5) {
      setError("Rating must be between 0 and 5.");
      return;
    }

    setSavingEdit(true);
    setError("");
    try {
      const res = await fetch(`/api/v1/products/${productId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          name: editForm.name.trim(),
          category: editForm.category,
          price,
          rating,
          badge: editForm.badge.trim(),
          emoji: editForm.emoji.trim(),
          description: editForm.description.trim(),
          available: editForm.available
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to update menu item.");
      }

      setProducts((prev) =>
        prev.map((p) => (p.id === productId ? (data as Product) : p))
      );
      setEditingId(null);
      showTempNotice(`Saved changes to "${editForm.name.trim()}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update menu item.");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (product: Product) => {
    if (!confirm(`Delete "${product.name}" (#${product.id}) from menu and inventory?`)) {
      return;
    }
    const token = getAuthToken();
    if (!token) return;

    setBusyProductId(product.id);
    setError("");
    try {
      const res = await fetch(`/api/v1/products/${product.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete product.");
      }

      setProducts((prev) => prev.filter((p) => p.id !== product.id));
      if (editingId === product.id) setEditingId(null);
      showTempNotice(`Deleted "${product.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete product.");
    } finally {
      setBusyProductId(null);
    }
  };

  return (
    <div>
      {error && (
        <div
          style={{
            background: "rgba(239, 68, 68, 0.15)",
            borderLeft: "4px solid #ef4444",
            padding: "14px 16px",
            borderRadius: "8px",
            color: "#fca5a5",
            marginBottom: "20px"
          }}
        >
          <i className="fa-solid fa-circle-exclamation" /> {error}
        </div>
      )}

      {notice && (
        <div
          style={{
            background: "rgba(34, 197, 94, 0.15)",
            borderLeft: "4px solid #22c55e",
            padding: "14px 16px",
            borderRadius: "8px",
            color: "#86efac",
            marginBottom: "20px"
          }}
        >
          <i className="fa-solid fa-circle-check" /> {notice}
        </div>
      )}

      {/* Inventory & Menu KPI Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
          gap: "16px",
          marginBottom: "28px"
        }}
      >
        <InventoryStat label="Menu Items" value={stats.total} icon="fa-utensils" color="#f5a623" />
        <InventoryStat label="Visible" value={stats.availableCount} icon="fa-eye" color="#22c55e" />
        <InventoryStat label="Low Stock (<=5)" value={stats.lowStock} icon="fa-triangle-exclamation" color="#eab308" />
        <InventoryStat label="Out of Stock" value={stats.outOfStock} icon="fa-ban" color="#ef4444" />
        <InventoryStat label="Hidden" value={stats.hiddenCount} icon="fa-eye-slash" color="#888" />
      </div>

      {/* Toolbar: Search, Filters, Add Product */}
      <div
        style={{
          background: "#141414",
          border: "1px solid rgba(255,255,255,0.08)",
          padding: "18px 20px",
          borderRadius: "14px",
          marginBottom: "24px",
          display: "flex",
          flexWrap: "wrap",
          gap: "14px",
          alignItems: "center",
          justifyContent: "space-between"
        }}
      >
        <div style={{ position: "relative", minWidth: "240px", flex: "1 1 260px" }}>
          <i
            className="fa-solid fa-magnifying-glass"
            style={{
              position: "absolute",
              left: "14px",
              top: "50%",
              transform: "translateY(-50%)",
              color: "#888"
            }}
          />
          <input
            type="text"
            placeholder="Search menu items by name, category, or ID..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={inputStyle({ paddingLeft: "38px" })}
          />
        </div>

        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => setCategoryFilter("all")}
            style={pillStyle(categoryFilter === "all")}
          >
            All
          </button>
          {categories.map((cat) => (
            <button
              key={cat.value}
              type="button"
              onClick={() => setCategoryFilter(cat.value)}
              style={pillStyle(categoryFilter === cat.value)}
            >
              {cat.defaultEmoji} {cat.label}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
          {(
            [
              ["all", "All Stock"],
              ["low", "Low Stock"],
              ["out", "Out of Stock"],
              ["hidden", "Hidden"]
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setStockFilter(val)}
              style={{
                background: stockFilter === val ? "rgba(245, 166, 35, 0.2)" : "transparent",
                color: stockFilter === val ? "#f5a623" : "#888",
                border:
                  stockFilter === val
                    ? "1px solid #f5a623"
                    : "1px solid rgba(255,255,255,0.08)",
                padding: "7px 11px",
                borderRadius: "8px",
                fontSize: "0.8rem",
                cursor: "pointer"
              }}
            >
              {label}
            </button>
          ))}

          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            style={{
              background: "#f5a623",
              color: "#141414",
              border: "none",
              padding: "9px 14px",
              borderRadius: "8px",
              fontSize: "0.85rem",
              fontWeight: 700,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: "6px"
            }}
          >
            <i className={`fa-solid ${showCreateForm ? "fa-xmark" : "fa-plus"}`} />
            {showCreateForm ? "Close Form" : "Add Menu Item"}
          </button>

          <button
            type="button"
            onClick={fetchCatalog}
            disabled={loading}
            style={{
              background: "#1c1c1c",
              color: "#fff",
              border: "1px solid rgba(255,255,255,0.15)",
              padding: "8px 12px",
              borderRadius: "8px",
              fontSize: "0.85rem",
              cursor: "pointer"
            }}
          >
            <i className={`fa-solid fa-arrows-rotate ${loading ? "fa-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Create New Product Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateProduct}
          style={{
            background: "#141414",
            border: "1px solid rgba(245, 166, 35, 0.4)",
            borderRadius: "14px",
            padding: "20px",
            marginBottom: "24px"
          }}
        >
          <h3 style={{ margin: "0 0 14px", fontSize: "1.1rem", color: "#f5a623" }}>
            <i className="fa-solid fa-plus-circle" /> Create New Menu Item
          </h3>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: "12px",
              marginBottom: "12px"
            }}
          >
            <div>
              <label style={labelStyle}>Name *</label>
              <input
                required
                value={createForm.name}
                onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Smokehouse Burger"
                style={inputStyle()}
              />
            </div>
            <div>
              <label style={labelStyle}>Category *</label>
              <select
                value={createForm.category}
                onChange={(e) => {
                  const nextCat = e.target.value as ProductCategory;
                  const match = categories.find((c) => c.value === nextCat);
                  setCreateForm((f) => ({
                    ...f,
                    category: nextCat,
                    emoji: match?.defaultEmoji || f.emoji
                  }));
                }}
                style={inputStyle()}
              >
                {categories.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={labelStyle}>Price (Rs.) *</label>
              <input
                required
                type="number"
                min={0}
                step={1}
                value={createForm.price}
                onChange={(e) => setCreateForm((f) => ({ ...f, price: e.target.value }))}
                placeholder="599"
                style={inputStyle()}
              />
            </div>
            <div>
              <label style={labelStyle}>Initial Stock *</label>
              <input
                required
                type="number"
                min={0}
                step={1}
                value={createForm.availableQuantity}
                onChange={(e) =>
                  setCreateForm((f) => ({ ...f, availableQuantity: e.target.value }))
                }
                style={inputStyle()}
              />
            </div>
            <div>
              <label style={labelStyle}>Emoji *</label>
              <input
                required
                value={createForm.emoji}
                onChange={(e) => setCreateForm((f) => ({ ...f, emoji: e.target.value }))}
                style={inputStyle()}
              />
            </div>
            <div>
              <label style={labelStyle}>Badge (optional)</label>
              <input
                value={createForm.badge}
                onChange={(e) => setCreateForm((f) => ({ ...f, badge: e.target.value }))}
                placeholder="Popular / New"
                style={inputStyle()}
              />
            </div>
          </div>

          <div style={{ marginBottom: "14px" }}>
            <label style={labelStyle}>Description *</label>
            <input
              required
              value={createForm.description}
              onChange={(e) => setCreateForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="Short appetising description..."
              style={inputStyle()}
            />
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
            <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.85rem", color: "#ccc", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={createForm.available}
                onChange={(e) => setCreateForm((f) => ({ ...f, available: e.target.checked }))}
                style={{ accentColor: "#f5a623" }}
              />
              Visible on customer menu immediately
            </label>

            <button
              type="submit"
              disabled={savingCreate}
              style={{
                background: "#f5a623",
                color: "#141414",
                border: "none",
                padding: "10px 18px",
                borderRadius: "8px",
                fontWeight: 700,
                cursor: "pointer"
              }}
            >
              {savingCreate ? "Creating..." : "Create Menu Item"}
            </button>
          </div>
        </form>
      )}

      {/* Catalog List */}
      {loading ? (
        <div style={{ textAlign: "center", padding: "60px", color: "#a5a5a5" }}>
          <i className="fa-solid fa-spinner fa-spin" style={{ fontSize: "2rem", color: "#f5a623", marginBottom: "12px" }} />
          <p>Loading catalog & inventory...</p>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div
          style={{
            textAlign: "center",
            padding: "50px 20px",
            background: "#141414",
            borderRadius: "14px",
            border: "1px solid rgba(255,255,255,0.08)",
            color: "#888"
          }}
        >
          No menu items match the current filter.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          {filteredProducts.map((product) => {
            const qty = product.availableQuantity ?? 0;
            const draftVal = stockDrafts[product.id] ?? String(qty);
            const isBusy = busyProductId === product.id;
            const isEditing = editingId === product.id;
            const isVisible = product.available !== false;

            const stockBadge =
              qty <= 0
                ? { label: "OUT OF STOCK", bg: "rgba(239,68,68,0.18)", color: "#fca5a5" }
                : qty <= 5
                ? { label: `LOW STOCK (${qty})`, bg: "rgba(234,179,8,0.18)", color: "#fde047" }
                : { label: `${qty} IN STOCK`, bg: "rgba(34,197,94,0.16)", color: "#86efac" };

            return (
              <div
                key={product.id}
                style={{
                  background: "#141414",
                  border: "1px solid rgba(255,255,255,0.08)",
                  borderRadius: "14px",
                  padding: "18px",
                  opacity: isVisible ? 1 : 0.78
                }}
              >
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "16px"
                  }}
                >
                  {/* Left: Item Identity */}
                  <div style={{ display: "flex", alignItems: "center", gap: "14px", flex: "1 1 280px" }}>
                    <div
                      style={{
                        width: "52px",
                        height: "52px",
                        borderRadius: "12px",
                        background: "#1d1d1d",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "1.8rem",
                        flexShrink: 0
                      }}
                    >
                      {product.emoji}
                    </div>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <span style={{ fontFamily: "monospace", fontSize: "0.78rem", color: "#888" }}>
                          #{product.id}
                        </span>
                        <strong style={{ fontSize: "1.05rem", color: "#fff" }}>{product.name}</strong>
                        <span
                          style={{
                            fontSize: "0.72rem",
                            padding: "2px 8px",
                            borderRadius: "999px",
                            background: "#222",
                            color: "#ccc",
                            textTransform: "capitalize"
                          }}
                        >
                          {product.category}
                        </span>
                        {product.badge && (
                          <span
                            style={{
                              fontSize: "0.72rem",
                              padding: "2px 8px",
                              borderRadius: "999px",
                              background: "rgba(245, 166, 35, 0.2)",
                              color: "#f5a623",
                              fontWeight: 700
                            }}
                          >
                            {product.badge}
                          </span>
                        )}
                        <span
                          style={{
                            fontSize: "0.72rem",
                            padding: "2px 8px",
                            borderRadius: "999px",
                            background: stockBadge.bg,
                            color: stockBadge.color,
                            fontWeight: 700
                          }}
                        >
                          {stockBadge.label}
                        </span>
                        {!isVisible && (
                          <span
                            style={{
                              fontSize: "0.72rem",
                              padding: "2px 8px",
                              borderRadius: "999px",
                              background: "rgba(255,255,255,0.1)",
                              color: "#bbb"
                            }}
                          >
                            HIDDEN
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: "0.85rem", color: "#999", marginTop: "4px" }}>
                        <strong style={{ color: "#f5a623" }}>{money(product.price)}</strong> ·{" "}
                        {product.description}
                      </div>
                    </div>
                  </div>

                  {/* Right: Stock Controls & Product Actions */}
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                    <button
                      type="button"
                      disabled={isBusy || qty <= 0}
                      onClick={() => updateStock(product.id, Math.max(0, qty - 1))}
                      style={smallBtnStyle()}
                      title="Decrease stock by 1"
                    >
                      -1
                    </button>
                    <input
                      type="number"
                      min={0}
                      aria-label={`Stock for ${product.name}`}
                      value={draftVal}
                      onChange={(e) =>
                        setStockDrafts((prev) => ({ ...prev, [product.id]: e.target.value }))
                      }
                      style={{
                        width: "72px",
                        background: "#1c1c1c",
                        border: "1px solid rgba(255,255,255,0.15)",
                        borderRadius: "8px",
                        color: "#fff",
                        padding: "6px 8px",
                        fontSize: "0.85rem",
                        textAlign: "center"
                      }}
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => updateStock(product.id, Number(draftVal))}
                      style={{
                        background: "#2563eb",
                        color: "#fff",
                        border: "none",
                        padding: "7px 12px",
                        borderRadius: "8px",
                        fontSize: "0.8rem",
                        fontWeight: 600,
                        cursor: "pointer"
                      }}
                    >
                      Save Stock
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => updateStock(product.id, qty + 10)}
                      style={smallBtnStyle()}
                      title="Restock +10"
                    >
                      +10
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => updateStock(product.id, qty + 50)}
                      style={smallBtnStyle()}
                      title="Restock +50"
                    >
                      +50
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => toggleAvailability(product)}
                      style={{
                        background: isVisible ? "rgba(255,255,255,0.07)" : "rgba(34,197,94,0.2)",
                        color: isVisible ? "#ddd" : "#86efac",
                        border: "1px solid rgba(255,255,255,0.12)",
                        padding: "7px 11px",
                        borderRadius: "8px",
                        fontSize: "0.8rem",
                        cursor: "pointer"
                      }}
                    >
                      {isVisible ? "Hide" : "Show"}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => (isEditing ? setEditingId(null) : startEdit(product))}
                      style={smallBtnStyle()}
                    >
                      {isEditing ? "Cancel" : "Edit"}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDelete(product)}
                      style={{
                        background: "transparent",
                        color: "#ef4444",
                        border: "1px solid rgba(239,68,68,0.45)",
                        padding: "7px 10px",
                        borderRadius: "8px",
                        fontSize: "0.8rem",
                        cursor: "pointer"
                      }}
                      title="Delete product"
                    >
                      <i className="fa-solid fa-trash" />
                    </button>
                  </div>
                </div>

                {/* Inline Edit Panel */}
                {isEditing && (
                  <form
                    onSubmit={(e) => handleSaveEdit(e, product.id)}
                    style={{
                      marginTop: "14px",
                      paddingTop: "14px",
                      borderTop: "1px solid rgba(255,255,255,0.08)"
                    }}
                  >
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                        gap: "10px",
                        marginBottom: "10px"
                      }}
                    >
                      <div>
                        <label style={labelStyle}>Name</label>
                        <input
                          required
                          value={editForm.name}
                          onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                          style={inputStyle()}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>Category</label>
                        <select
                          value={editForm.category}
                          onChange={(e) =>
                            setEditForm((f) => ({ ...f, category: e.target.value as ProductCategory }))
                          }
                          style={inputStyle()}
                        >
                          {categories.map((cat) => (
                            <option key={cat.value} value={cat.value}>
                              {cat.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label style={labelStyle}>Price (Rs.)</label>
                        <input
                          required
                          type="number"
                          min={0}
                          value={editForm.price}
                          onChange={(e) => setEditForm((f) => ({ ...f, price: e.target.value }))}
                          style={inputStyle()}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>Rating (0-5)</label>
                        <input
                          required
                          type="number"
                          min={0}
                          max={5}
                          step={0.1}
                          value={editForm.rating}
                          onChange={(e) => setEditForm((f) => ({ ...f, rating: e.target.value }))}
                          style={inputStyle()}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>Emoji</label>
                        <input
                          required
                          value={editForm.emoji}
                          onChange={(e) => setEditForm((f) => ({ ...f, emoji: e.target.value }))}
                          style={inputStyle()}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>Badge</label>
                        <input
                          value={editForm.badge}
                          onChange={(e) => setEditForm((f) => ({ ...f, badge: e.target.value }))}
                          style={inputStyle()}
                        />
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
                      <input
                        required
                        value={editForm.description}
                        onChange={(e) =>
                          setEditForm((f) => ({ ...f, description: e.target.value }))
                        }
                        style={{ ...inputStyle(), flex: "1 1 260px" }}
                      />
                      <button
                        type="submit"
                        disabled={savingEdit}
                        style={{
                          background: "#f5a623",
                          color: "#141414",
                          border: "none",
                          padding: "9px 16px",
                          borderRadius: "8px",
                          fontWeight: 700,
                          cursor: "pointer"
                        }}
                      >
                        {savingEdit ? "Saving..." : "Save Changes"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function InventoryStat({
  label,
  value,
  icon,
  color
}: {
  label: string;
  value: number;
  icon: string;
  color: string;
}) {
  return (
    <div
      style={{
        background: "#141414",
        border: "1px solid rgba(255,255,255,0.08)",
        borderRadius: "14px",
        padding: "16px 18px"
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: "0.8rem", color: "#888", fontWeight: 600 }}>{label}</span>
        <i className={`fa-solid ${icon}`} style={{ color, fontSize: "1.05rem" }} />
      </div>
      <div style={{ marginTop: "10px", fontSize: "1.7rem", fontWeight: 800, color: "#fff" }}>
        {value}
      </div>
    </div>
  );
}

function inputStyle(extra?: React.CSSProperties): React.CSSProperties {
  return {
    width: "100%",
    background: "#1c1c1c",
    border: "1px solid rgba(255,255,255,0.12)",
    padding: "9px 12px",
    borderRadius: "8px",
    color: "#fff",
    fontSize: "0.88rem",
    ...extra
  };
}

function pillStyle(active: boolean): React.CSSProperties {
  return {
    background: active ? "#f5a623" : "#1c1c1c",
    color: active ? "#141414" : "#a5a5a5",
    fontWeight: active ? 700 : 500,
    border: "1px solid rgba(255,255,255,0.1)",
    padding: "8px 12px",
    borderRadius: "8px",
    fontSize: "0.82rem",
    cursor: "pointer"
  };
}

function smallBtnStyle(): React.CSSProperties {
  return {
    background: "#1c1c1c",
    color: "#ddd",
    border: "1px solid rgba(255,255,255,0.14)",
    padding: "7px 11px",
    borderRadius: "8px",
    fontSize: "0.8rem",
    cursor: "pointer"
  };
}

const labelStyle: React.CSSProperties = {
  display: "block",
  fontSize: "0.75rem",
  color: "#888",
  marginBottom: "4px"
};
