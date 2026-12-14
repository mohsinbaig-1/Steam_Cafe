import Link from "next/link";
import { ProductCard } from "@/components/menu/ProductCard";
import { products as defaultProducts } from "@/lib/products";
import { connectToDatabase } from "@/lib/server/db";
import { InventoryModel } from "@/models/Inventory";
import { ProductModel } from "@/models/Product";
import type { Product, ProductCategory } from "@/types";

export const dynamic = "force-dynamic";

const categoryMeta: Array<{ icon: string; name: string; slug: ProductCategory }> = [
  { icon: "🍔", name: "Burgers", slug: "burgers" },
  { icon: "🍕", name: "Pizza", slug: "pizza" },
  { icon: "🍗", name: "Chicken", slug: "chicken" },
  { icon: "🍟", name: "Fries", slug: "fries" },
  { icon: "🥤", name: "Drinks", slug: "drinks" }
];

async function getHomeCatalog(): Promise<Product[]> {
  if (!process.env.MONGODB_URI) {
    return defaultProducts;
  }
  try {
    await connectToDatabase();
    const [dbProducts, inventory] = await Promise.all([
      ProductModel.find({ available: true }).sort({ productId: 1 }).lean(),
      InventoryModel.find().lean()
    ]);
    if (!dbProducts.length) return defaultProducts;
    const stockByProduct = new Map(inventory.map((inv) => [inv.productId, inv.availableQuantity]));
    return dbProducts.map((p) => ({
      id: p.productId,
      name: p.name,
      category: p.category as ProductCategory,
      price: p.price,
      rating: p.rating,
      badge: p.badge ?? "",
      emoji: p.emoji,
      description: p.description,
      available: p.available,
      stock: stockByProduct.get(p.productId) ?? 0
    }));
  } catch {
    return defaultProducts;
  }
}

export default async function HomePage() {
  const catalog = await getHomeCatalog();
  const countsByCategory = categoryMeta.reduce<Record<string, number>>((acc, cat) => {
    acc[cat.slug] = catalog.filter((product) => product.category === cat.slug).length;
    return acc;
  }, {});
  const popularProducts = catalog
    .filter((product) => product.badge === "Popular" || product.badge === "Bestseller")
    .slice(0, 4);

  return (
    <main>
      <section className="hero"><div className="container hero-container">
        <div className="hero-content">
          <p className="hero-tag"><i className="fa-solid fa-fire" /> FRESH • HOT • DELICIOUS</p>
          <h1>Fresh Food.<span>Big Flavour.</span></h1>
          <p className="hero-description">Delicious burgers, crispy chicken, loaded fries and more — made fresh for you.</p>
          <div className="hero-buttons"><Link href="/menu" className="btn btn-primary">Order Now <i className="fa-solid fa-arrow-right" /></Link><Link href="/menu" className="btn btn-outline">View Menu</Link></div>
          <div className="hero-stats"><div><strong>{catalog.length}+</strong><span>Food Items</span></div><div><strong>4.8</strong><span>Customer Rating</span></div><div><strong>30m</strong><span>Avg. Delivery</span></div></div>
        </div>
        <div className="hero-image"><div className="hero-circle" /><div className="food-placeholder">🍔</div><div className="floating-card card-one"><i className="fa-solid fa-star" /><div><strong>4.8</strong><span>Excellent</span></div></div><div className="floating-card card-two"><i className="fa-solid fa-truck-fast" /><div><strong>Fast</strong><span>Delivery</span></div></div></div>
      </div></section>
      <section className="categories section"><div className="container"><div className="section-heading"><div><p className="section-label">EXPLORE</p><h2>What are you craving?</h2></div><Link href="/menu">View All <i className="fa-solid fa-arrow-right" /></Link></div><div className="category-grid">{categoryMeta.map(({ icon, name, slug }) => <Link href={`/menu?category=${slug}`} className="category-card" key={slug}><div className="category-icon">{icon}</div><h3>{name}</h3><p>{countsByCategory[slug] ?? 0} Items</p></Link>)}</div></div></section>
      <section className="products-section section"><div className="container"><div className="section-heading"><div><p className="section-label">CUSTOMER FAVOURITES</p><h2>Popular This Week</h2></div><Link href="/menu">See Menu <i className="fa-solid fa-arrow-right" /></Link></div><div className="product-grid">{popularProducts.map((product) => <ProductCard key={product.id} product={product} />)}</div></div></section>
      <section className="cta-section"><div className="container cta-container"><div><p className="section-label">HUNGRY?</p><h2>Good food is just a click away.</h2><p>Order now and enjoy fresh, delicious food delivered to your doorstep.</p></div><Link href="/menu" className="btn btn-primary">Order Now <i className="fa-solid fa-arrow-right" /></Link></div></section>
    </main>
  );
}
