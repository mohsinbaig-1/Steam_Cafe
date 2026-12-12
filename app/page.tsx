import Link from "next/link";
import Image from "next/image";
import { PopularProductsGrid } from "@/components/home/PopularProductsGrid";
import { products } from "@/lib/products";

const categories = [
  ["🍔", "Burgers", "burgers"],
  ["🍕", "Pizza", "pizza"],
  ["🍗", "Chicken", "chicken"],
  ["🌯", "Rolls", "rolls"],
  ["🥪", "Sandwiches", "sandwiches"]
];

export default function HomePage() {
  return (
    <main>
      <section className="hero"><div className="container hero-container">
        <div className="hero-content">
          <p className="hero-tag"><i className="fa-solid fa-fire" /> FRESH • HOT • DELICIOUS</p>
          <h1>Fresh Food.<span>Big Flavour.</span></h1>
          <p className="hero-description">Delicious burgers, pizza, crispy chicken and rolls — made fresh for you.</p>
          <div className="hero-buttons"><Link href="/menu" className="btn btn-primary">Order Now <i className="fa-solid fa-arrow-right" /></Link><Link href="/menu" className="btn btn-outline">View Menu</Link></div>
          <div className="hero-stats"><div><strong>{products.length}</strong><span>Menu Items</span></div><div><strong>Steam Cafe</strong><span>Made fresh</span></div><div><strong>11am–11pm</strong><span>Open daily</span></div></div>
        </div>
        <div className="hero-image"><div className="hero-circle" /><div className="hero-food-frame"><Image src="/images/menu/tower-burger.jpg" alt="Steam Cafe Tower Burger" fill priority sizes="(max-width: 900px) 90vw, 40vw" /></div><div className="floating-card card-one"><i className="fa-solid fa-star" /><div><strong>4.8</strong><span>Excellent</span></div></div><div className="floating-card card-two"><i className="fa-solid fa-truck-fast" /><div><strong>Fast</strong><span>Delivery</span></div></div></div>
      </div></section>
      <section className="categories section"><div className="container"><div className="section-heading"><div><p className="section-label">EXPLORE</p><h2>What are you craving?</h2></div><Link href="/menu">View All <i className="fa-solid fa-arrow-right" /></Link></div><div className="category-grid">{categories.map(([icon, name, category]) => <Link href={`/menu?category=${category}`} className="category-card" key={category}><div className="category-icon">{icon}</div><h3>{name}</h3><p>{products.filter((product) => product.category === category).length} Items</p></Link>)}</div></div></section>
      <section className="products-section section"><div className="container"><div className="section-heading"><div><p className="section-label">CUSTOMER FAVOURITES</p><h2>Popular This Week</h2></div><Link href="/menu">See Menu <i className="fa-solid fa-arrow-right" /></Link></div><PopularProductsGrid initialProducts={products} /></div></section>
      <section className="cta-section"><div className="container cta-container"><div><p className="section-label">HUNGRY?</p><h2>Good food is just a click away.</h2><p>Order now and enjoy fresh, delicious food delivered to your doorstep.</p></div><Link href="/menu" className="btn btn-primary">Order Now <i className="fa-solid fa-arrow-right" /></Link></div></section>
    </main>
  );
}
