import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { getCurrentUser, type AuthUser } from "../../api/auth-api";
import { errorMessage } from "../../api/api-client";
import {
  addressApi,
  cartApi,
  marketplaceApi,
  orderApi,
  wishlistApi,
  type Address,
  type Cart,
  type ProductVariant,
  type WishlistItem,
} from "../../api/portal-api";
import { SignInPage } from "../auth/AuthPages";
import { BusinessDashboardPage } from "../business/BusinessDashboard";
import { AddressBook } from "../shop/AddressBook";
import { MapPicker } from "../../ui/maps/MapPicker";
import type { PublicProduct, PublicService, PublicSiteData } from "./PublicSite";

type Session = { status: "loading" } | { status: "guest" } | { status: "signed_in"; user: AuthUser };

/**
 * The storefront on <name>.oss.abhitcare.cloud. Each subdomain is its own origin, so the customer or owner
 * signs in on that subdomain and the session cookie stays there.
 */
export function SubdomainSite({ site }: { site: PublicSiteData }) {
  const path = normalisePath(window.location.pathname);
  const session = useSession();
  return (
    <div className="site-shell" style={{ "--site-accent": site.accent } as CSSProperties}>
      <SiteNav site={site} session={session} path={path} />
      <Page site={site} session={session} path={path} />
    </div>
  );
}

function Page({ site, session, path }: { site: PublicSiteData; session: Session; path: string }) {
  if (path === "/login") return <SignInPage mode="login" />;
  if (path === "/register") return <SignInPage mode="register" />;
  if (path === "/cart") return <SignedInOnly session={session} path={path}>{() => <CartPage site={site} />}</SignedInOnly>;
  if (path === "/wishlist") return <SignedInOnly session={session} path={path}>{() => <WishlistPage site={site} />}</SignedInOnly>;
  if (path === "/dashboard") return <SignedInOnly session={session} path={path}>{() => <BusinessDashboardPage />}</SignedInOnly>;
  return <Storefront site={site} session={session} path={path} />;
}

function SignedInOnly({ session, path, children }: { session: Session; path: string; children: (user: AuthUser) => ReactNode }) {
  if (session.status === "loading") return <main className="site-page"><p>Loading…</p></main>;
  if (session.status === "guest") return <SignInPrompt path={path} />;
  return <>{children(session.user)}</>;
}

function SignInPrompt({ path }: { path: string }) {
  return (
    <main className="site-page">
      <h1>Sign in to continue</h1>
      <p>Your cart, wishlist and dashboard are kept for your account.</p>
      <a className="button-primary" href={`/login?next=${encodeURIComponent(path)}`}>Sign in</a>
    </main>
  );
}

function SiteNav({ site, session, path }: { site: PublicSiteData; session: Session; path: string }) {
  const isOwner = session.status === "signed_in" && session.user.roles.some((role) => role.key === "business_owner");
  const isCustomer = session.status === "signed_in" && session.user.roles.some((role) => role.key === "customer");
  const links: Array<{ href: string; label: string }> = [{ href: "/", label: "Home" }];
  if (isCustomer) links.push({ href: "/wishlist", label: "Wishlist" }, { href: "/cart", label: "Cart" });
  if (isOwner) links.push({ href: "/dashboard", label: "Dashboard" });
  return (
    <nav className="site-nav" aria-label="Website">
      <a className="site-nav-brand" href="/">
        {site.logoUrl && <img className="site-logo" src={site.logoUrl} alt="" />}
        {site.name}
      </a>
      <ul>
        {links.map((link) => (
          <li key={link.href}>
            <a href={link.href} aria-current={link.href === path ? "page" : undefined}>{link.label}</a>
          </li>
        ))}
      </ul>
      <div className="site-nav-account">
        {session.status === "signed_in" ? (
          <span className="site-muted">{session.user.fullName}</span>
        ) : session.status === "guest" ? (
          <a href={`/login?next=${encodeURIComponent(path)}`}>Sign in</a>
        ) : null}
      </div>
    </nav>
  );
}

function Storefront({ site, session, path }: { site: PublicSiteData; session: Session; path: string }) {
  return site.businessKind === "service"
    ? <ServicesStudio site={site} />
    : <ProductStore site={site} session={session} path={path} />;
}

function ProductStore({ site, session, path }: { site: PublicSiteData; session: Session; path: string }) {
  const isCustomer = session.status === "signed_in" && session.user.roles.some((role) => role.key === "customer");
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (!isCustomer) return;
    wishlistApi.get(site.businessId)
      .then((result) => setSaved(new Set(result.items.map((item) => item.productId))))
      .catch(() => undefined);
  }, [isCustomer, site.businessId]);

  const term = search.trim().toLowerCase();
  const visibleProducts = term
    ? site.products.filter((product) => product.name.toLowerCase().includes(term) || (product.description ?? "").toLowerCase().includes(term))
    : site.products;

  return (
    <main className={`site-page site-ecommerce site-layout-${site.templateLayout}`}>
      <header className="site-hero">
        <div>
          {site.logoUrl && <img className="site-hero-logo" src={site.logoUrl} alt={`${site.name} logo`} />}
          <p className="site-kicker">{site.name}</p>
          <h1>{site.content.heading || site.name}</h1>
          {site.content.tagline && <p className="site-tagline">{site.content.tagline}</p>}
        </div>
        {isCustomer && <a className="button-primary" href="/cart">View cart</a>}
      </header>
      {notice && <p className="oss-alert oss-alert-success" role="status">{notice}</p>}
      <section className="site-section" aria-label="Products">
        <div className="site-section-head">
          <h2>Products</h2>
          {site.products.length > 0 && (
            <label className="site-search">
              <span className="oss-sr-only">Search products</span>
              <input className="oss-input" type="search" placeholder="Search products" value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
          )}
        </div>
        {site.products.length === 0 && <p>No products are listed yet.</p>}
        {site.products.length > 0 && visibleProducts.length === 0 && <p>No products match “{search}”.</p>}
        <div className="site-grid">
          {visibleProducts.map((product) => (
            <ProductCard
              key={product.id}
              site={site}
              product={product}
              signedIn={isCustomer}
              wishlisted={saved.has(product.id)}
              returnPath={path}
              onWishlistChange={(productId, value) => {
                setSaved((current) => {
                  const next = new Set(current);
                  if (value) next.add(productId); else next.delete(productId);
                  return next;
                });
              }}
              onNotice={setNotice}
            />
          ))}
        </div>
      </section>
      <SiteContact site={site} />
    </main>
  );
}

function ProductCard({
  site,
  product,
  signedIn,
  wishlisted,
  returnPath,
  onWishlistChange,
  onNotice,
}: {
  site: PublicSiteData;
  product: PublicProduct;
  signedIn: boolean;
  wishlisted: boolean;
  returnPath: string;
  onWishlistChange: (productId: string, value: boolean) => void;
  onNotice: (message: string | null) => void;
}) {
  const [variants, setVariants] = useState<ProductVariant[] | null>(null);
  const [variantId, setVariantId] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const regularPrice = Number(product.regular_price_minor);
  const salePrice = product.sale_price_minor === null ? null : Number(product.sale_price_minor);
  const price = salePrice ?? regularPrice;
  const tax = Number(product.tax_percent);
  const outOfStock = product.stock_quantity <= 0;

  async function requireSignIn(): Promise<boolean> {
    if (signedIn) return true;
    window.location.assign(`/login?next=${encodeURIComponent(returnPath)}`);
    return false;
  }

  async function toggleWishlist() {
    if (!(await requireSignIn())) return;
    setBusy(true);
    try {
      if (wishlisted) {
        await wishlistApi.remove(site.businessId, product.id);
      } else {
        await wishlistApi.add(site.businessId, product.id);
      }
      onWishlistChange(product.id, !wishlisted);
    } catch (error) {
      onNotice(errorMessage(error, "Something went wrong. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function addToCart() {
    if (!(await requireSignIn())) return;
    setBusy(true);
    try {
      const options = variants ?? (await marketplaceApi.variants(product.id)).items.filter((variant) => variant.active);
      if (variants === null) setVariants(options);
      if (options.length > 0 && !variantId) {
        onNotice(`Choose an option for ${product.name} first.`);
        return;
      }
      await cartApi.add({ businessId: site.businessId, productId: product.id, variantId: variantId || null, quantity: 1 });
      onNotice(`${product.name} added to your cart.`);
    } catch (error) {
      onNotice(errorMessage(error, "Something went wrong. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="site-card">
      <div className="site-card-image">
        {product.image_id
          ? <img src={`/api/v1/product-images/${product.image_id}`} alt={product.name} loading="lazy" />
          : <span aria-hidden="true">{product.name.charAt(0)}</span>}
        {outOfStock && <span className="site-badge site-badge-muted">Out of stock</span>}
      </div>
      <div className="site-card-body">
        <h3>{product.name}</h3>
        {product.description && <p className="site-card-desc">{product.description}</p>}
        <div className="site-price">
          <strong>{formatRupees(price)}</strong>
          {salePrice !== null && <s className="site-muted">{formatRupees(regularPrice)}</s>}
        </div>
        <span className="site-muted">{tax > 0 ? `+ ${tax}% tax` : "Tax included"}</span>
      {variants && variants.length > 0 && (
        <label className="oss-field">
          <span>Option</span>
          <select className="oss-input" value={variantId} onChange={(event) => setVariantId(event.target.value)}>
            <option value="">Choose an option</option>
            {variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.name}</option>)}
          </select>
        </label>
      )}
      <div className="site-card-actions">
        <button type="button" className="oss-btn oss-btn-primary" disabled={busy || outOfStock} onClick={addToCart}>
          {outOfStock ? "Unavailable" : "Add to cart"}
        </button>
        <button type="button" className="oss-btn oss-btn-outline" disabled={busy} onClick={toggleWishlist} aria-pressed={wishlisted}>
          {wishlisted ? "Saved" : "Save"}
        </button>
      </div>
      </div>
    </article>
  );
}

function CartPage({ site }: { site: PublicSiteData }) {
  const [cart, setCart] = useState<Cart | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressId, setAddressId] = useState<string>("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const [nextCart, nextAddresses] = await Promise.all([cartApi.get(site.businessId), addressApi.list()]);
    setCart(nextCart);
    setAddresses(nextAddresses);
    setAddressId((current) => current || nextAddresses.find((address) => address.isDefault)?.id || nextAddresses[0]?.id || "");
  }

  useEffect(() => {
    load().catch((loadError: unknown) => setError(errorMessage(loadError, "Something went wrong. Please try again.")));
    // Load once for this business; the cart is re-read after each change below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [site.businessId]);

  async function remove(productId: string, variantId: string | null) {
    setBusy(true);
    try {
      await cartApi.remove(site.businessId, productId, variantId);
      await load();
    } catch (removeError) {
      setError(errorMessage(removeError, "Something went wrong. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function placeOrder() {
    if (!addressId) {
      setError("Add a delivery address first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const order = await orderApi.checkout({ businessId: site.businessId, addressId, paymentMethod: "cod" });
      setNotice(`Order ${order.orderNumber} placed. You pay cash on delivery.`);
      await load();
    } catch (checkoutError) {
      setError(errorMessage(checkoutError, "Something went wrong. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  if (!cart) return <main className="site-page"><p>{error ?? "Loading your cart…"}</p></main>;

  return (
    <main className="site-page">
      <h1>Your cart</h1>
      {notice && <p className="oss-alert oss-alert-success" role="status">{notice}</p>}
      {error && <p className="oss-alert oss-alert-error" role="alert">{error}</p>}
      {cart.items.length === 0 ? (
        <p>Your cart is empty. <a href="/">Continue shopping</a>.</p>
      ) : (
        <>
          <ul className="site-cart-list">
            {cart.items.map((item) => (
              <li key={`${item.productId}-${item.variantId ?? ""}`} className="site-card">
                <strong>{item.name}</strong>
                <span>{item.quantity} × {formatRupees(item.unitPriceMinor)}</span>
                {!item.inStock && <span className="oss-danger-text">Not enough stock</span>}
                <button type="button" className="oss-btn oss-btn-ghost" disabled={busy} onClick={() => remove(item.productId, item.variantId ?? null)}>Remove</button>
              </li>
            ))}
          </ul>
          <p>Subtotal {formatRupees(cart.subtotalMinor)} · Tax {formatRupees(cart.taxMinor)} · <strong>Total {formatRupees(cart.totalMinor)}</strong></p>
          <section className="site-section" aria-label="Delivery address">
            <h2>Deliver to</h2>
            {addresses.map((address) => (
              <label key={address.id} className="site-address">
                <input type="radio" name="address" checked={addressId === address.id} onChange={() => setAddressId(address.id)} />
                {address.fullName}, {address.addressLine1}, {address.city} {address.pinCode}
              </label>
            ))}
            <AddressBook addresses={addresses} onChange={setAddresses} onError={setError} />
          </section>
          <button type="button" className="oss-btn oss-btn-primary" disabled={busy || !cart.items.every((item) => item.inStock)} onClick={placeOrder}>
            Place order (cash on delivery)
          </button>
        </>
      )}
    </main>
  );
}

function WishlistPage({ site }: { site: PublicSiteData }) {
  const [items, setItems] = useState<WishlistItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const result = await wishlistApi.get(site.businessId);
    setItems(result.items);
  }

  useEffect(() => {
    load().catch((loadError: unknown) => setError(errorMessage(loadError, "Something went wrong. Please try again.")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [site.businessId]);

  async function moveToCart(productId: string) {
    setError(null);
    try {
      await cartApi.add({ businessId: site.businessId, productId, quantity: 1 });
      await wishlistApi.remove(site.businessId, productId);
      await load();
    } catch (moveError) {
      setError(errorMessage(moveError, "Something went wrong. Please try again."));
    }
  }

  async function remove(productId: string) {
    setError(null);
    try {
      await wishlistApi.remove(site.businessId, productId);
      await load();
    } catch (removeError) {
      setError(errorMessage(removeError, "Something went wrong. Please try again."));
    }
  }

  return (
    <main className="site-page">
      <h1>Your wishlist</h1>
      {error && <p className="oss-alert oss-alert-error" role="alert">{error}</p>}
      {items === null && !error && <p>Loading…</p>}
      {items?.length === 0 && <p>Nothing saved yet. <a href="/">Browse products</a>.</p>}
      <ul className="site-cart-list">
        {items?.map((item) => (
          <li key={item.productId} className="site-card">
            <strong>{item.name}</strong>
            <span>{formatRupees(item.priceMinor)}</span>
            {!item.inStock && <span className="site-muted">Out of stock</span>}
            <div className="site-card-actions">
              <button type="button" className="oss-btn oss-btn-primary" disabled={!item.inStock} onClick={() => moveToCart(item.productId)}>Move to cart</button>
              <button type="button" className="oss-btn oss-btn-ghost" onClick={() => remove(item.productId)}>Remove</button>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}

function ServicesStudio({ site }: { site: PublicSiteData }) {
  return (
    <main className={`site-page site-services site-layout-${site.templateLayout}`}>
      <header className="site-hero">
        <div>
          {site.logoUrl && <img className="site-hero-logo" src={site.logoUrl} alt={`${site.name} logo`} />}
          <p className="site-kicker">{site.name}</p>
        <h1>{site.content.heading || site.name}</h1>
        {site.content.tagline && <p className="site-tagline">{site.content.tagline}</p>}
        </div>
        <a className="button-primary" href="/services">Book a service on OSS</a>
      </header>
      <section className="site-section" aria-label="Services">
        <h2>Services</h2>
        {site.services.length === 0 && <p>No services are listed yet.</p>}
        <div className="site-grid">
          {site.services.map((service: PublicService) => {
            const price = service.regular_price_minor === null ? null : Number(service.sale_price_minor ?? service.regular_price_minor);
            return (
              <article key={service.id} className="site-card">
                <h3>{service.name}</h3>
                {service.description && <p>{service.description}</p>}
                <strong>{price === null ? "Price on request" : formatRupees(price)}</strong>
                <span className="site-muted">{service.duration_minutes} min{service.location ? ` · ${service.location}` : ""}</span>
              </article>
            );
          })}
        </div>
      </section>
      <SiteContact site={site} />
    </main>
  );
}

function SiteContact({ site }: { site: PublicSiteData }) {
  return (
    <section className="site-section" aria-label="Contact">
      <h2>Contact</h2>
      {site.content.phone && <p>Phone: <a href={`tel:${site.content.phone}`}>{site.content.phone}</a></p>}
      {site.content.address && <p>{site.content.address}</p>}
      {site.location && <MapPicker value={site.location} label={`Map of ${site.name}`} height={280} />}
    </section>
  );
}

function useSession(): Session {
  const [session, setSession] = useState<Session>({ status: "loading" });
  useEffect(() => {
    let cancelled = false;
    getCurrentUser()
      .then((result) => {
        if (!cancelled) setSession({ status: "signed_in", user: result.user });
      })
      .catch(() => {
        if (!cancelled) setSession({ status: "guest" });
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return session;
}

function normalisePath(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : "/";
}

export function formatRupees(minor: number): string {
  return `₹${(minor / 100).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}
