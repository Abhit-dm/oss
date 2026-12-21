import { useEffect, useMemo, useState } from "react";
import { errorMessage, rupees } from "../../api/api-client";
import { getCurrentUser, type AuthUser } from "../../api/auth-api";
import { addressApi, cartApi, cartsApi, marketplaceApi, orderApi, type Address, type Cart, type OrderSummary, type Product } from "../../api/portal-api";
import { cartQuoteApi, type CartQuote } from "../../api/payout-api";
import { Footer } from "../../ui/Footer";
import { Header } from "../../ui/Header";
import { ProductCard, ProductCardSkeleton } from "../../ui/ProductCard";
import { StateMessage } from "../../ui/StateMessage";
import { TabBar } from "../../ui/TabBar";
import { usePincode } from "../../ui/pincode";
import { AddressBook } from "./AddressBook";

type Store = { id: string; name: string };

export function ShopPage() {
  const initialQuery = new URLSearchParams(window.location.search).get("q") ?? "";
  const pincode = usePincode();
  const [query, setQuery] = useState(initialQuery);
  const [products, setProducts] = useState<Product[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [storeId, setStoreId] = useState("");
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setLoaded(false);
    marketplaceApi.products(pincode ?? undefined)
      .then((result) => setProducts(result.items))
      .catch((caught) => setError(errorMessage(caught, "Could not load products.")))
      .finally(() => setLoaded(true));
  }, [pincode]);

  useEffect(() => {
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

  async function addToCart(product: Product, variantId: string | null) {
    setAddingId(product.id);
    setError("");
    setNotice("");
    try {
      await cartApi.add({ businessId: product.business_id, productId: product.id, variantId, quantity: 1 });
      setNotice(`${product.name} added to your cart.`);
    } catch (caught) {
      setError(errorMessage(caught, "Could not add this item."));
    } finally {
      setAddingId(null);
    }
  }

  return (
    <>
      <Header initialQuery={initialQuery} />
      <main className="oss-page">
        <div className="oss-container">
          <div className="oss-page-head">
            <div>
              <h1>{query.trim() ? `Results for “${query.trim()}”` : "All products"}</h1>
              <p className="oss-muted" style={{ marginTop: 4, fontSize: "var(--text-small)" }}>
                {pincode ? `Showing stores that deliver to ${pincode}.` : "Set your pincode in the header to see stores that deliver to you."}
              </p>
            </div>
            <label className="oss-search" style={{ minWidth: 260 }}>
              <span className="oss-sr-only">Filter products</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Filter products"
                style={{ padding: "0 var(--space-4)", border: 0, background: "transparent", font: "inherit", minHeight: "var(--touch-min)" }}
              />
            </label>
          </div>

          {error && <p className="oss-alert oss-alert-error" role="alert" style={{ marginBottom: "var(--space-4)" }}>{error}</p>}
          {notice && <p className="oss-alert oss-alert-success" role="status" style={{ marginBottom: "var(--space-4)" }}>{notice}</p>}

          <div className="oss-chips-row" role="group" aria-label="Filter by store" style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)", marginBottom: "var(--space-5)" }}>
            <button type="button" className="oss-chip" aria-pressed={storeId === ""} onClick={() => setStoreId("")}>All stores</button>
            {stores.map((store) => (
              <button key={store.id} type="button" className="oss-chip" aria-pressed={storeId === store.id} onClick={() => setStoreId(store.id)}>
                {store.name}
              </button>
            ))}
          </div>

          <div className="oss-shop">
            <section aria-label="Products">
              {!loaded && (
                <div className="oss-products" aria-busy="true" aria-label="Loading products">
                  {Array.from({ length: 6 }, (_, index) => <ProductCardSkeleton key={index} />)}
                </div>
              )}
              {loaded && !visible.length && (
                <StateMessage
                  kind="empty"
                  title={products.length ? "No products match" : pincode ? `No stores deliver to ${pincode} yet` : "No products listed yet"}
                >
                  {products.length ? "Try another word or store." : "Try another pincode, or check back soon."}
                </StateMessage>
              )}
              {loaded && visible.length > 0 && (
                <div className="oss-products">
                  {visible.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      signedIn={user !== null && user !== undefined}
                      adding={addingId === product.id}
                      onAdd={(variantId) => void addToCart(product, variantId)}
                    />
                  ))}
                </div>
              )}
            </section>

            <CartPanel stores={stores} signedIn={Boolean(user)} onError={setError} onNotice={setNotice} />
          </div>
        </div>
      </main>
      <Footer />
      <TabBar />
    </>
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
  const [couponCode, setCouponCode] = useState("");
  const [addressId, setAddressId] = useState("");
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [placing, setPlacing] = useState(false);
  const [allCarts, setAllCarts] = useState<(Cart & { name: string })[]>([]);
  const [quotes, setQuotes] = useState<Record<string, CartQuote>>({});
  const [singleQuote, setSingleQuote] = useState<CartQuote | null>(null);

  // Delivery charge for every store at the chosen address, so the total shown is what the customer pays on delivery.
  useEffect(() => {
    if (!addressId || allCarts.length === 0) {
      setQuotes({});
      return;
    }
    let active = true;
    void Promise.all(allCarts.map((item) => cartQuoteApi.get(item.businessId, addressId).catch(() => null))).then((results) => {
      if (!active) return;
      const next: Record<string, CartQuote> = {};
      for (const quote of results) if (quote) next[quote.businessId] = quote;
      setQuotes(next);
    });
    return () => {
      active = false;
    };
  }, [addressId, allCarts]);

  useEffect(() => {
    setSingleQuote(null);
    if (!businessId || !addressId || !cart?.items.length) return;
    let active = true;
    cartQuoteApi.get(businessId, addressId)
      .then((quote) => {
        if (active) setSingleQuote(quote);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [businessId, addressId, cart]);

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
        loadAllCarts().catch(() => undefined);
      } catch (caught) {
        onError(errorMessage(caught, "Could not load your account."));
      }
    })();
  }, [signedIn]);

  // Every store the customer has items in, shown together with one total.
  async function loadAllCarts() {
    const list = await cartsApi.list();
    const carts = await Promise.all(list.items.map((item) => cartApi.get(item.business_id)));
    setAllCarts(carts
      .filter((cart) => cart.items.length > 0)
      .map((cart) => ({ ...cart, name: list.items.find((item) => item.business_id === cart.businessId)?.business_name ?? "Store" })));
  }

  // One payment for the whole cart. Each store gets its own order; if one store fails, the rest stay in the cart.
  async function placeAllOrders() {
    setPlacing(true);
    let placed = 0;
    try {
      for (const cart of allCarts) {
        try {
          await orderApi.checkout({ businessId: cart.businessId, addressId, paymentMethod: "cod" });
          placed += 1;
        } catch (caught) {
          throw new Error(`Placed ${placed} of ${allCarts.length} orders. ${cart.name} failed: ${errorMessage(caught, "checkout failed")}. Its items are still in your cart.`);
        }
      }
      onNotice(`${placed} order(s) placed. Pay cash to each delivery.`);
    } catch (caught) {
      onError(errorMessage(caught, "Checkout failed."));
    } finally {
      await loadAllCarts().catch(() => undefined);
      setOrders((await orderApi.list()).items);
      if (businessId) await refreshCart(businessId).catch(() => undefined);
      setPlacing(false);
    }
  }

  async function placeOrder() {
    setPlacing(true);
    try {
      const order = await orderApi.checkout({ businessId, addressId, paymentMethod: "cod", couponCode: couponCode.trim() || null });
      setCouponCode("");
      onNotice(`Order ${order.orderNumber} placed. Pay cash when it arrives.`);
      await refreshCart(businessId);
      setOrders((await orderApi.list()).items);
    } catch (caught) {
      onError(errorMessage(caught, "Checkout failed."));
    } finally {
      setPlacing(false);
    }
  }

  if (!signedIn) {
    return (
      <aside className="oss-cart" id="cart" aria-label="Cart">
        <h2 style={{ fontSize: "var(--text-h3)" }}>Your cart</h2>
        <p className="oss-muted" style={{ fontSize: "var(--text-small)" }}>Sign in to add products and check out with cash on delivery.</p>
        <a className="oss-btn oss-btn-primary oss-btn-block" href="/login">Sign in</a>
      </aside>
    );
  }

  return (
    <aside className="oss-cart" id="cart" aria-label="Cart and checkout">
      <h2 style={{ fontSize: "var(--text-h3)" }}>Your cart</h2>
      {allCarts.length > 0 && (
        <section aria-label="All your stores" style={{ display: "grid", gap: "var(--space-2)" }}>
          {allCarts.map((cart) => (
            <div key={cart.businessId} style={{ display: "flex", justifyContent: "space-between", fontSize: "var(--text-small)" }}>
              <span>{cart.name} ({cart.items.length} item(s)){quotes[cart.businessId] ? ` + ${rupees(quotes[cart.businessId]!.deliveryFeeMinor)} delivery` : ""}</span>
              <strong>{rupees(quotes[cart.businessId]?.totalMinor ?? cart.totalMinor)}</strong>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800 }}>
            <span>Total to pay</span>
            <span>{rupees(allCarts.reduce((sum, cart) => sum + (quotes[cart.businessId]?.totalMinor ?? cart.totalMinor), 0))}</span>
          </div>
          <p className="oss-muted" style={{ fontSize: "var(--text-small)" }}>Cash on delivery. Each store delivers its own order. A coupon applies within one store's cart.</p>
          {Object.values(quotes).some((quote) => !quote.serviceable) && (
            <p role="alert" className="oss-alert oss-alert-error">One of your stores does not deliver to this address. Change the address or remove that store's items.</p>
          )}
          <button type="button" className="oss-btn oss-btn-primary oss-btn-block" disabled={!addressId || placing || Object.values(quotes).some((quote) => !quote.serviceable)} onClick={() => void placeAllOrders()}>
            {placing ? "Placing orders…" : "Place all orders · Cash on delivery"}
          </button>
        </section>
      )}
      <label className="oss-field">
        Store
        <select
          className="oss-input"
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

      {businessId && !cart?.items.length && <p className="oss-muted" style={{ fontSize: "var(--text-small)" }}>This cart is empty.</p>}
      {cart?.items.map((item) => (
        <div key={`${item.productId}-${item.variantId ?? ""}`} style={{ display: "flex", justifyContent: "space-between", fontSize: "var(--text-small)" }}>
          <span>{item.name} × {item.quantity}</span>
          <strong>{rupees(item.lineTotalMinor)}</strong>
        </div>
      ))}
      {cart && cart.items.length > 0 && (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800, fontSize: "var(--text-h3)" }}>
            <span>Total</span><span>{rupees(cart.totalMinor)}</span>
          </div>
          {singleQuote && (
            <div style={{ display: "grid", gap: "var(--space-1)", fontSize: "var(--text-small)" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span>Delivery charge</span><span>{rupees(singleQuote.deliveryFeeMinor)}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800 }}><span>Pay on delivery (before coupon)</span><span>{rupees(singleQuote.totalMinor)}</span></div>
              {!singleQuote.serviceable && <p role="alert" className="oss-alert oss-alert-error">{singleQuote.message ?? "This store does not deliver to this address."}</p>}
            </div>
          )}
          <label className="oss-field">
            Deliver to
            <select className="oss-input" value={addressId} onChange={(event) => setAddressId(event.target.value)}>
              {addresses.map((address) => (
                <option key={address.id} value={address.id}>
                  {address.fullName}, {address.addressLine1}, {address.pinCode}
                </option>
              ))}
            </select>
          </label>
          <label className="oss-field">
            Coupon code (optional)
            <input className="oss-input" value={couponCode} onChange={(event) => setCouponCode(event.target.value.toUpperCase())} placeholder="e.g. WELCOME10" autoComplete="off" />
          </label>
          <button type="button" className="oss-btn oss-btn-primary oss-btn-block" disabled={!addressId || placing || singleQuote?.serviceable === false} onClick={() => void placeOrder()}>
            {placing ? "Placing order…" : "Place order · Cash on delivery"}
          </button>
        </>
      )}

      <div id="orders" style={{ display: "grid", gap: "var(--space-2)" }}>
        <h3 style={{ fontSize: "var(--text-small)" }}>Your orders <a href="/orders">See all</a></h3>
        {!orders.length && <p className="oss-muted" style={{ fontSize: "var(--text-small)" }}>No orders yet.</p>}
        {orders.slice(0, 5).map((order) => (
          <div key={order.id} style={{ display: "flex", justifyContent: "space-between", fontSize: "var(--text-small)" }}>
            <span>{order.order_number} · {order.status} · <a href={`/track?order=${order.id}`}>Track</a></span>
            <strong>{rupees(order.payable_minor)}</strong>
          </div>
        ))}
      </div>

      <AddressBook addresses={addresses} onChange={setAddresses} onError={onError} />
    </aside>
  );
}
