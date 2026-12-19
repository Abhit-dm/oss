import { useEffect, useMemo, useState, type FormEvent } from "react";
import { rupees, errorMessage } from "../api-client";
import { MapPicker, type LatLng } from "../maps/MapPicker";
import {
  addressApi,
  cartApi,
  marketplaceApi,
  orderApi,
  type Address,
  type Cart,
  type OrderSummary,
  type Product,
} from "../portal-api";
import { PortalShell } from "./PortalShell";

type BusinessChoice = { id: string; name: string };

export function CustomerShopPage() {
  return (
    <PortalShell title="Shop" allowedRoles={["customer"]}>
      {() => <CustomerShop />}
    </PortalShell>
  );
}

function CustomerShop() {
  const [products, setProducts] = useState<Product[]>([]);
  const [businessId, setBusinessId] = useState<string>("");
  const [cart, setCart] = useState<Cart | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressId, setAddressId] = useState<string>("");
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const businesses = useMemo<BusinessChoice[]>(() => {
    const seen = new Map<string, BusinessChoice>();
    for (const product of products) {
      if (!seen.has(product.business_id)) {
        seen.set(product.business_id, { id: product.business_id, name: product.business_name ?? "Store" });
      }
    }
    return [...seen.values()];
  }, [products]);

  const visibleProducts = products.filter((product) => product.business_id === businessId);

  async function loadCart(nextBusinessId: string) {
    if (!nextBusinessId) return setCart(null);
    setCart(await cartApi.get(nextBusinessId));
  }

  useEffect(() => {
    void (async () => {
      try {
        const [catalogue, savedAddresses, myOrders] = await Promise.all([
          marketplaceApi.products(),
          addressApi.list(),
          orderApi.list(),
        ]);
        setProducts(catalogue.items);
        setAddresses(savedAddresses);
        setAddressId(savedAddresses.find((address) => address.isDefault)?.id ?? savedAddresses[0]?.id ?? "");
        setOrders(myOrders.items);
      } catch (caught) {
        setError(errorMessage(caught, "Could not load the shop."));
      }
    })();
  }, []);

  useEffect(() => {
    if (!businessId && businesses[0]) setBusinessId(businesses[0].id);
  }, [businesses, businessId]);

  useEffect(() => {
    loadCart(businessId).catch((caught) => setError(errorMessage(caught, "Could not load your cart.")));
  }, [businessId]);

  async function addToCart(productId: string) {
    setError("");
    setNotice("");
    try {
      await cartApi.add({ businessId, productId, quantity: 1 });
      await loadCart(businessId);
      setNotice("Added to cart.");
    } catch (caught) {
      setError(errorMessage(caught, "Could not add this item."));
    }
  }

  async function removeFromCart(productId: string) {
    try {
      await cartApi.remove(businessId, productId);
      await loadCart(businessId);
    } catch (caught) {
      setError(errorMessage(caught, "Could not remove this item."));
    }
  }

  async function placeOrder() {
    setError("");
    setNotice("");
    try {
      const order = await orderApi.checkout({ businessId, addressId, paymentMethod: "cod" });
      setNotice(`Order ${order.orderNumber} placed. Pay cash on delivery.`);
      await loadCart(businessId);
      setOrders((await orderApi.list()).items);
    } catch (caught) {
      setError(errorMessage(caught, "Checkout failed."));
    }
  }

  return (
    <div className="portal-grid">
      {error && <p role="alert" className="portal-error">{error}</p>}
      {notice && <p role="status" className="portal-notice">{notice}</p>}

      <section className="portal-card portal-span">
        <h2>Stores</h2>
        <div className="portal-tabs">
          {businesses.map((business) => (
            <button
              key={business.id}
              type="button"
              className={business.id === businessId ? "selected" : ""}
              onClick={() => setBusinessId(business.id)}
            >
              {business.name}
            </button>
          ))}
        </div>
        <div className="portal-products">
          {visibleProducts.map((product) => (
            <article key={product.id} className="portal-product">
              <h3>{product.name}</h3>
              <p>{product.description}</p>
              <strong>{rupees(product.sale_price_minor ?? product.regular_price_minor)}</strong>
              <button type="button" onClick={() => void addToCart(product.id)}>Add to cart</button>
            </article>
          ))}
          {!visibleProducts.length && <p>No products are available yet.</p>}
        </div>
      </section>

      <section className="portal-card">
        <h2>Your cart</h2>
        {!cart?.items.length && <p>Your cart is empty for this store.</p>}
        {cart?.items.map((item) => (
          <div key={item.productId} className="portal-row">
            <span>{item.name} × {item.quantity}</span>
            <strong>{rupees(item.lineTotalMinor)}</strong>
            <button type="button" className="portal-link" onClick={() => void removeFromCart(item.productId)}>Remove</button>
          </div>
        ))}
        {cart && cart.items.length > 0 && (
          <>
            <p>Subtotal {rupees(cart.subtotalMinor)} · Tax {rupees(cart.taxMinor)}</p>
            <p><strong>Total {rupees(cart.totalMinor)}</strong></p>
            <label>
              Deliver to
              <select value={addressId} onChange={(event) => setAddressId(event.target.value)}>
                {addresses.map((address) => (
                  <option key={address.id} value={address.id}>
                    {address.fullName}, {address.addressLine1}, {address.city} {address.pinCode}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" disabled={!addressId} onClick={() => void placeOrder()}>
              Place order (cash on delivery)
            </button>
          </>
        )}
      </section>

      <AddressBook addresses={addresses} onChange={setAddresses} onError={setError} />

      <section className="portal-card portal-span">
        <h2>Your orders</h2>
        {!orders.length && <p>No orders yet.</p>}
        {orders.map((order) => (
          <div key={order.id} className="portal-row">
            <span>{order.order_number}</span>
            <span>{order.status}</span>
            <strong>{rupees(order.payable_minor)}</strong>
          </div>
        ))}
      </section>
    </div>
  );
}

function AddressBook({
  addresses,
  onChange,
  onError,
}: {
  addresses: Address[];
  onChange: (next: Address[]) => void;
  onError: (message: string) => void;
}) {
  const [pin, setPin] = useState<LatLng | null>(null);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await addressApi.create({
        fullName: String(form.get("fullName")),
        phone: String(form.get("phone")),
        addressLine1: String(form.get("addressLine1")),
        city: String(form.get("city")),
        state: String(form.get("state")),
        pinCode: String(form.get("pinCode")),
        isDefault: addresses.length === 0,
        latitude: pin?.latitude ?? null,
        longitude: pin?.longitude ?? null,
      });
      event.currentTarget.reset();
      setPin(null);
      onChange(await addressApi.list());
    } catch (caught) {
      onError(errorMessage(caught, "Could not save the address."));
    }
  }

  async function remove(addressId: string) {
    try {
      await addressApi.remove(addressId);
      onChange(await addressApi.list());
    } catch (caught) {
      onError(errorMessage(caught, "Could not delete the address."));
    }
  }

  return (
    <section className="portal-card">
      <h2>Delivery addresses</h2>
      {addresses.map((address) => (
        <div key={address.id} className="portal-row">
          <span>{address.addressLine1}, {address.city} {address.pinCode}</span>
          <button type="button" className="portal-link" onClick={() => void remove(address.id)}>Delete</button>
        </div>
      ))}
      <form className="portal-form" onSubmit={add}>
        <input name="fullName" placeholder="Full name" required />
        <input name="phone" placeholder="Phone (+91…)" required />
        <input name="addressLine1" placeholder="Address" required />
        <input name="city" placeholder="City" required />
        <input name="state" placeholder="State" required />
        <input name="pinCode" placeholder="6-digit pincode" pattern="[0-9]{6}" required />
        <MapPicker value={pin} onChange={setPin} label="Pin your delivery location on the map" height={220} />
        <button type="submit">Save address</button>
      </form>
    </section>
  );
}
