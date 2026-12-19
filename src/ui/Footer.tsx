import { ShieldCheck } from "lucide-react";

export function Footer() {
  return (
    <footer className="oss-footer">
      <div className="oss-container">
        <div className="oss-footer-grid">
          <div>
            <a href="/" className="oss-logo" aria-label="OSS home">
              <span className="oss-logo-mark" aria-hidden="true">O</span>
              <span>OSS</span>
            </a>
            <p className="oss-muted" style={{ marginTop: 12, maxWidth: 320, fontSize: "var(--text-small)" }}>
              Everything from your neighbourhood stores, delivered to you.
            </p>
          </div>
          <div>
            <h3>Shop</h3>
            <nav aria-label="Shop links">
              <a href="/shop">All products</a>
              <a href="/shop?q=Groceries">Groceries</a>
              <a href="/shop?q=Food">Food</a>
              <a href="/shop?q=Pharmacy">Pharmacy</a>
            </nav>
          </div>
          <div>
            <h3>Businesses</h3>
            <nav aria-label="Business links">
              <a href="/register-business">Sell on OSS</a>
              <a href="/login">Business sign in</a>
            </nav>
          </div>
          <div>
            <h3>Help and company</h3>
            <nav aria-label="Help links">
              <a href="/transport">Deliver with OSS</a>
              <a href="/get-app">Get the app</a>
              <a href="/login">Sign in</a>
            </nav>
            <p className="oss-footer-contact" style={{ marginTop: 12 }}>
              Need help with an order? Sign in and check your orders.
            </p>
          </div>
        </div>
        <div className="oss-footer-trust">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <ShieldCheck size={16} aria-hidden="true" color="#1f7a4d" />
            Cash on delivery available in your area
          </span>
          <span>© {new Date().getFullYear()} OSS — ONE STOP SOLUTIONS</span>
        </div>
      </div>
    </footer>
  );
}
