import { useEffect, useState } from "react";
import { Bike, Pill, Shirt, Smartphone, Sparkles, Store, Utensils, ShoppingBasket } from "lucide-react";
import { rupees } from "../../api/api-client";
import { AppHeader } from "../../ui/AppHeader";
import { AppFooter } from "../../ui/AppFooter";
import { marketplaceApi, type Product } from "../../api/portal-api";

const categories = [
  { label: "Groceries", icon: ShoppingBasket },
  { label: "Food", icon: Utensils },
  { label: "Fashion", icon: Shirt },
  { label: "Electronics", icon: Smartphone },
  { label: "Pharmacy", icon: Pill },
  { label: "Home services", icon: Sparkles },
];

export function HomePage() {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    marketplaceApi.products()
      .then((result) => setProducts(result.items.slice(0, 8)))
      .catch(() => setLoadError(true));
  }, []);

  return (
    <>
      <AppHeader />
      <main className="ui-container">
        <section className="ui-hero" aria-labelledby="hero-title">
          <h1 id="hero-title">Everything from your neighbourhood stores, delivered to you</h1>
          <p>Shop groceries, food, fashion and services from local businesses. Pay cash when your order arrives.</p>
          <div className="ui-hero-actions">
            <a className="ui-btn ui-btn-accent" href="/shop">Start shopping</a>
            <a className="ui-btn ui-btn-ghost" href="/register-business">Sell on OSS</a>
          </div>
        </section>

        <h2 className="ui-section-title" style={{ marginTop: 28 }}>Shop by category</h2>
        <nav className="ui-categories" aria-label="Categories">
          {categories.map(({ label, icon: Icon }) => (
            <a key={label} className="ui-category" href={`/shop?q=${encodeURIComponent(label)}`}>
              <Icon size={24} aria-hidden="true" />
              {label}
            </a>
          ))}
        </nav>

        <section aria-labelledby="popular-title" style={{ marginTop: 32 }}>
          <div className="ui-page-head">
            <h2 id="popular-title" className="ui-section-title">Available now</h2>
            <a className="ui-link" href="/shop">See all products</a>
          </div>
          {loadError && <p className="ui-alert ui-alert-error" role="alert">Products could not be loaded. Try again in a moment.</p>}
          {products && !products.length && !loadError && (
            <div className="ui-card ui-empty">No products are listed yet. Stores appear here once OSS approves them.</div>
          )}
          <div className="ui-grid ui-grid-products">
            {products?.map((product) => (
              <a key={product.id} className="ui-product" href={`/shop?q=${encodeURIComponent(product.name)}`}>
                <div className="ui-product-media" aria-hidden="true">{product.name.slice(0, 1).toUpperCase()}</div>
                <h3>{product.name}</h3>
                <span className="ui-store">{product.business_name ?? "Local store"}</span>
                <span className="ui-price">
                  {rupees(product.sale_price_minor ?? product.regular_price_minor)}
                  {product.sale_price_minor && <s>{rupees(product.regular_price_minor)}</s>}
                </span>
              </a>
            ))}
          </div>
        </section>

        <section aria-labelledby="how-title" style={{ marginTop: 40 }}>
          <h2 id="how-title" className="ui-section-title">How it works</h2>
          <div className="ui-grid ui-grid-3 ui-steps">
            <div className="ui-card ui-step">
              <h3>Choose a store</h3>
              <p className="ui-muted">Browse products from stores that deliver to your pincode.</p>
            </div>
            <div className="ui-card ui-step">
              <h3>Check out</h3>
              <p className="ui-muted">Confirm your address on the map. Pay cash on delivery.</p>
            </div>
            <div className="ui-card ui-step">
              <h3>Get it delivered</h3>
              <p className="ui-muted">A delivery partner picks up from the store and brings it to you.</p>
            </div>
          </div>
        </section>

        <section className="ui-band" aria-label="Join OSS">
          <div className="ui-card">
            <Store size={22} color="#2f664c" aria-hidden="true" />
            <h2>For businesses</h2>
            <p className="ui-muted">Register, list products or services, set delivery pincodes and publish your website. Pay the ₹999 plan in cash at OSS.</p>
            <a className="ui-btn" href="/register-business">Register your business</a>
          </div>
          <div className="ui-card">
            <Bike size={22} color="#2f664c" aria-hidden="true" />
            <h2>For delivery partners</h2>
            <p className="ui-muted">Go online, claim routes near you and track each delivery stop. OSS verifies your profile first.</p>
            <a className="ui-btn ui-btn-ghost" href="/login">Sign in to deliver</a>
          </div>
        </section>
      </main>
      <AppFooter />
    </>
  );
}
