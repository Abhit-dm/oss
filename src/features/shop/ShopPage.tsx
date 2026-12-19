import { useEffect, useMemo, useState } from "react";
import { ShoppingCart } from "lucide-react";
import { errorMessage, rupees } from "../../api/api-client";
import { getCurrentUser, type AuthUser } from "../../api/auth-api";
import { AppHeader } from "../../ui/AppHeader";
import { AppFooter } from "../../ui/AppFooter";
import { addressApi, cartApi, marketplaceApi, orderApi, type Address, type Cart, type OrderSummary, type Product } from "../../api/portal-api";
import { AddressBook } from "./AddressBook";

type Store = { id: string; name: string };

export function ShopPage() {
  const initialQuery = new URLSearchParams(window.location.search).get("q") ?? "";
  const [query, setQuery] = useState(initialQuery);
  const [products, setProducts] = useState<Product[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [storeId, setStoreId] = useState("");
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    marketplaceApi.products()
      .then((result) => setProducts(result.items))
      .catch((caught) => setError(errorMessage(caught, "Could not load products.")))
      .finally(() => setLoaded(true));
    getCurrentUser()
      .then(({ user: current }) => setUser(current.roles.some((role) => role.key === "customer") ? current : null))
      .catch(() => setUser(null));
  }, []);

  const stores = useMemo<Store[]>(() => {
    const seen = new Map<string, Store>();
    for (const product of products) {
      if (!seen.has(product.business_id)) seen.set(product.business_id, { id: product.business_id, name: product.business_name ?? "Store" });
    }
    return [...seen.values()];
  }, [products]);

  const visible = products.filter((product) => {
    if (storeId && product.business_id !== storeId) return false;
    const term = query.trim().toLowerCase();
    if (!term) return true;
    return [product.name, product.description ?? "", product.business_name ?? ""].some((text) => text.toLowerCase().includes(term));
  });

  return (
    <>
      <AppHeader initialQuery={initialQuery} />
      <main className="ui-container">
        <div className="ui-page-head">
          <h1>{query.trim() ? `Results for “${query.trim()}”` : "All products"}</h1>
          <form onSubmit={(event) => { event.preventDefault(); window.history.replaceState(null, "", query.trim() ? `/shop?q=${encodeURIComponent(query.trim())}` : "/shop"); }}>
            <input
              className="ui-field-inline"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter products"
              aria-label="Filter products"
              style={{ padding: "9px 12px", border: "1px solid #cfd4cb", borderRadius: 8, font: "inherit", minWidth: 240 }}
            />
          </form>
        </div>

        {error && <p className="ui-alert ui-alert-error" role="alert">{error}</p>}
        {notice && <p className="ui-alert ui-alert-ok" role="status">{notice}</p>}

        <div className="ui-chips" style={{ marginBottom: 16 }} aria-label="Stores">
          <button type="button" className={`ui-chip ${storeId === "" ? "selected" : ""}`} onClick={() => setStoreId("")}>All stores</button>
          {stores.map((store) => (
            <button key={store.id} type="button" className={`ui-chip ${storeId === store.id ? "selected" : ""}`} onClick={() => setStoreId(store.id)}>
              {store.name}
            </button>
          ))}
        </div>

        <div className="ui-shop">
          <section aria-label="Products">
            {loaded && !visible.length && (
              <div className="ui-card ui-empty">
                {products.length ? "No products match this search. Try another word or store." : "No products are listed yet."}
              </div>
            )}
            <div className="ui-grid ui-grid-products">
              {visible.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  canBuy={user !== null && user !== undefined}
                  onAdded={(message) => { setError(""); setNotice(message); }}
                  onError={(message) => { setNotice(""); setError(message); }}
                />
              ))}
            </div>
          </section>

          <CartPanel
            signedIn={Boolean(user)}
            stores={stores}
            onError={setError}
            onNotice={setNotice}
          />
        </div>
      </main>
      <AppFooter />
    </>
  );
}

function ProductCard({
  product,
  canBuy,
  onAdded,
  onError,
}: {
  product: Product;
  canBuy: boolean;
  onAdded: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);

  async function add() {
    setBusy(true);
    try {
      await cartApi.add({ businessId: product.business_id, productId: product.id, quantity: 1 });
      onAdded(`${product.name} added to your cart.`);
    } catch (caught) {
      onError(errorMessage(caught, "Could not add this item."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="ui-product">
      <div className="ui-product-media" aria-hidden="true">{product.name.slice(0, 1).toUpperCase()}</div>
      <h3>{product.name}</h3>
      <span className="ui-store">Sold by {product.business_name ?? "local store"}</span>
      <span className="ui-price">
        {rupees(product.sale_price_minor ?? product.regular_price_minor)}
        {product.sale_price_minor && <s>{rupees(product.regular_price_minor)}</s>}
      </span>
      {product.description && <p className="ui-muted" style={{ margin: 0, fontSize: 13 }}>{product.description}</p>}
      {canBuy ? (
        <button type="button" className="ui-btn" disabled={busy} onClick={() => void add()}>
          <ShoppingCart size={16} aria-hidden="true" /> Add to cart
        </button>
      ) : (
        <a className="ui-btn ui-btn-ghost" href="/login">Sign in to buy</a>
      )}
    </article>
  );
}

function CartPanel({
  signedIn,
  stores,
  onError,
  onNotice,
}: {
  signedIn: boolean;
  stores: Store[];
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}) {
  const [businessId, setBusinessId] = useState("");
  const [cart, setCart] = useState<Cart | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressId, setAddressId] = useState("");
  const [orders, setOrders] = useState<OrderSummary[]>([]);

  async function refreshCart(nextBusinessId: string) {
    if (!nextBusinessId) return setCart(null);
    setCart(await cartApi.get(nextBusinessId));
  }

  useEffect(() => {
    if (!signedIn) return;
    void (async () => {
      try {
        const [savedAddresses, myOrders] = await Promise.all([addressApi.list(), orderApi.list()]);
        setAddresses(savedAddresses);
        setAddressId(savedAddresses.find((address) => address.isDefault)?.id ?? savedAddresses[0]?.id ?? "");
        setOrders(myOrders.items);
      } catch (caught) {
        onError(errorMessage(caught, "Could not load your account."));
      }
    })();
  }, [signedIn]);

  async function placeOrder() {
    try {
      const order = await orderApi.checkout({ businessId, addressId, paymentMethod: "cod" });
      onNotice(`Order ${order.orderNumber} placed. Pay cash when it arrives.`);
      await refreshCart(businessId);
      setOrders((await orderApi.list()).items);
    } catch (caught) {
      onError(errorMessage(caught, "Checkout failed."));
    }
  }

  if (!signedIn) {
    return (
      <aside className="ui-card ui-cart" aria-label="Cart">
        <h2 style={{ margin: 0, fontSize: 18 }}>Your cart</h2>
        <p className="ui-muted">Sign in to add products and check out with cash on delivery.</p>
        <a className="ui-btn" href="/login">Sign in</a>
      </aside>
    );
  }

  return (
    <aside className="ui-card ui-cart" aria-label="Cart and checkout">
      <h2 style={{ margin: 0, fontSize: 18 }}>Your cart</h2>
      <label className="ui-field">
        Store
        <select
          value={businessId}
          onChange={(event) => {
            setBusinessId(event.target.value);
            refreshCart(event.target.value).catch((caught) => onError(errorMessage(caught, "Could not load this cart.")));
          }}
        >
          <option value="">Choose a store to view its cart</option>
          {stores.map((store) => (
            <option key={store.id} value={store.id}>{store.name}</option>
          ))}
        </select>
      </label>
      {!cart?.items.length && <p className="ui-muted">Your cart is empty for this store.</p>}
      {cart?.items.map((item) => (
        <div key={item.productId} className="ui-cart-line">
          <span>{item.name} × {item.quantity}</span>
          <strong>{rupees(item.lineTotalMinor)}</strong>
        </div>
      ))}
      {cart && cart.items.length > 0 && (
        <>
          <div className="ui-total"><span>Total</span><span>{rupees(cart.totalMinor)}</span></div>
          <label className="ui-field">
            Deliver to
            <select value={addressId} onChange={(event) => setAddressId(event.target.value)}>
              {addresses.map((address) => (
                <option key={address.id} value={address.id}>
                  {address.fullName}, {address.addressLine1}, {address.pinCode}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="ui-btn ui-btn-accent" disabled={!addressId} onClick={() => void placeOrder()}>
            Place order · Cash on delivery
          </button>
        </>
      )}
      <h3 style={{ margin: "10px 0 0", fontSize: 15 }}>Your orders</h3>
      {!orders.length && <p className="ui-muted">No orders yet.</p>}
      {orders.slice(0, 5).map((order) => (
        <div key={order.id} className="ui-cart-line">
          <span>{order.order_number} · {order.status}</span>
          <strong>{rupees(order.payable_minor)}</strong>
        </div>
      ))}
      <AddressBook addresses={addresses} onChange={setAddresses} onError={onError} />
    </aside>
  );
}
