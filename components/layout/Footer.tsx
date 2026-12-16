import Image from "next/image";
import Link from "next/link";

export function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-grid">
        <div>
          <Link href="/" className="logo footer-logo">
            <Image
              src="/images/logo/steam-cafe-logo.jpeg"
              alt="Steam Cafe Logo"
              width={132}
              height={58}
            />
          </Link>
          <p>
            Love to serve fresh.
            <br />
            Kameer Business Center, Main Road Adda Kameer Sharif
          </p>
        </div>
        <div>
          <h3>Quick Links</h3>
          <Link href="/">Home</Link>
          <Link href="/menu">Menu</Link>
          <Link href="/deals">Deals</Link>
          <Link href="/order-history">Orders</Link>
        </div>
        <div>
          <h3>Contact</h3>
          <p>
            <i className="fa-solid fa-phone" /> 0308-6993111
          </p>
          <p>
            <i className="fa-solid fa-phone" /> 0310-6993111
          </p>
          <p>
            <i className="fa-solid fa-location-dot" /> Adda Kameer Sharif
          </p>
        </div>
        <div>
          <h3>Opening Hours</h3>
          <p>Monday – Sunday</p>
          <strong>11:00 AM – 11:00 PM</strong>
          <p style={{ marginTop: "8px" }}>Free Home Delivery</p>
          <strong>Orders Rs. 800+</strong>
        </div>
      </div>
      <div className="footer-bottom">
        <p>© 2026 Steam Cafe. All Rights Reserved.</p>
      </div>
    </footer>
  );
}
