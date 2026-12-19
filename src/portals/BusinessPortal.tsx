import { useEffect, useState, type FormEvent } from "react";
import { errorMessage, rupees } from "../api-client";
import {
  businessApi,
  orderApi,
  type MyBusiness,
  type OrderSummary,
  type Product,
  type WebsiteTemplate,
} from "../portal-api";
import { MapPicker, type LatLng } from "../maps/MapPicker";
import { PortalShell } from "./PortalShell";

type Tab = "products" | "areas" | "website" | "orders";

export function BusinessPortalPage() {
  return (
    <PortalShell title="Business dashboard" allowedRoles={["business_owner"]}>
      {() => <BusinessDashboard />}
    </PortalShell>
  );
}

function BusinessDashboard() {
  const [businesses, setBusinesses] = useState<MyBusiness[] | null>(null);
  const [businessId, setBusinessId] = useState("");
  const [tab, setTab] = useState<Tab>("products");
  const [error, setError] = useState("");

  useEffect(() => {
    businessApi.mine()
      .then((list) => {
        setBusinesses(list);
        setBusinessId(list[0]?.id ?? "");
      })
      .catch((caught) => setError(errorMessage(caught, "Could not load your businesses.")));
  }, []);

  if (error) return <p role="alert" className="portal-error">{error}</p>;
  if (!businesses) return <p role="status">Loading your businesses…</p>;
  if (!businesses.length) {
    return (
      <section className="portal-card">
        <h2>Register your business</h2>
        <p>Add your business details, products or services, delivery pincodes and website to start selling.</p>
        <a className="button-primary" href="/register-business">Register business</a>
      </section>
    );
  }

  const current = businesses.find((business) => business.id === businessId) ?? businesses[0]!;

  return (
    <div className="portal-stack">
      <section className="portal-card">
        <label>
          Business
          <select value={current.id} onChange={(event) => setBusinessId(event.target.value)}>
            {businesses.map((business) => (
              <option key={business.id} value={business.id}>{business.name} ({business.status})</option>
            ))}
          </select>
        </label>
        <p>Status: <strong>{current.status}</strong>{current.requestedSubdomain ? ` · ${current.requestedSubdomain}.oss.abhitcare.cloud` : ""}</p>
        {current.status !== "active" && (
          <p className="portal-notice">Your business is {current.status.replace(/_/g, " ")}. Customers can see it after OSS approval.</p>
        )}
        <nav className="portal-tabs">
          {(["products", "areas", "website", "orders"] as const).map((item) => (
            <button key={item} type="button" className={tab === item ? "selected" : ""} onClick={() => setTab(item)}>
              {{ products: "Products & prices", areas: "Delivery pincodes", website: "Website", orders: "Orders" }[item]}
            </button>
          ))}
        </nav>
      </section>
      {tab === "products" && <ProductsPanel businessId={current.id} />}
      {tab === "areas" && <PincodesPanel businessId={current.id} />}
      {tab === "website" && (
        <WebsitePanel
          businessId={current.id}
          businessName={current.name}
          location={current.latitude !== null && current.longitude !== null ? { latitude: current.latitude, longitude: current.longitude } : null}
        />
      )}
      {tab === "orders" && <OrdersPanel businessId={current.id} />}
    </div>
  );
}

function ProductsPanel({ businessId }: { businessId: string }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState("");

  async function refresh() {
    try {
      setProducts((await businessApi.products(businessId)).items);
    } catch (caught) {
      setError(errorMessage(caught, "Could not load products."));
    }
  }

  useEffect(() => {
    void refresh();
  }, [businessId]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await businessApi.createProduct(businessId, {
        name: String(form.get("name")),
        sku: String(form.get("sku")) || null,
        description: String(form.get("description")) || null,
        regularPriceMinor: Math.round(Number(form.get("price")) * 100),
        taxPercent: Number(form.get("tax") || 0),
        status: "active",
      });
      event.currentTarget.reset();
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not create the product."));
    }
  }

  async function setStatus(product: Product, status: "active" | "inactive") {
    try {
      await businessApi.updateProduct(businessId, product.id, { status });
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not update the product."));
    }
  }

  return (
    <section className="portal-card">
      {error && <p role="alert" className="portal-error">{error}</p>}
      <h2>Products & prices</h2>
      <form className="portal-form" onSubmit={create}>
        <input name="name" placeholder="Product or service name" required />
        <input name="sku" placeholder="SKU (optional)" />
        <input name="price" type="number" min="0" step="0.01" placeholder="Price (₹)" required />
        <input name="tax" type="number" min="0" max="100" step="0.01" placeholder="GST %" />
        <textarea name="description" placeholder="Description" />
        <button type="submit">Add product</button>
      </form>
      {products.map((product) => (
        <div key={product.id} className="portal-row">
          <span>{product.name} {product.sku ? `· ${product.sku}` : ""}</span>
          <span>{product.status}</span>
          <strong>{rupees(product.regular_price_minor)}</strong>
          <button
            type="button"
            className="portal-link"
            onClick={() => void setStatus(product, product.status === "active" ? "inactive" : "active")}
          >
            {product.status === "active" ? "Hide" : "Publish"}
          </button>
        </div>
      ))}
      {!products.length && <p>No products yet.</p>}
    </section>
  );
}

function PincodesPanel({ businessId }: { businessId: string }) {
  const [text, setText] = useState("");
  const [saved, setSaved] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    businessApi.pincodes(businessId)
      .then((rows) => {
        const codes = rows.filter((row) => row.active).map((row) => row.pinCode);
        setSaved(codes);
        setText(codes.join(", "));
      })
      .catch((caught) => setError(errorMessage(caught, "Could not load delivery pincodes.")));
  }, [businessId]);

  async function save() {
    setError("");
    setMessage("");
    const codes = [...new Set(text.split(/[\s,]+/).filter(Boolean))];
    try {
      const rows = await businessApi.savePincodes(businessId, codes);
      setSaved(rows.map((row) => row.pinCode));
      setMessage("Delivery pincodes saved. Orders only go to these areas.");
    } catch (caught) {
      setError(errorMessage(caught, "Could not save pincodes."));
    }
  }

  return (
    <section className="portal-card">
      <h2>Delivery pincodes</h2>
      <p>Enter the 6-digit pincodes you deliver to, separated by commas. Customers outside these areas cannot check out.</p>
      <textarea value={text} onChange={(event) => setText(event.target.value)} rows={3} />
      <button type="button" onClick={() => void save()}>Save pincodes</button>
      {message && <p role="status" className="portal-notice">{message}</p>}
      {error && <p role="alert" className="portal-error">{error}</p>}
      <p>Currently serving: {saved.length ? saved.join(", ") : "none"}</p>
    </section>
  );
}

function WebsitePanel({ businessId, businessName, location: savedLocation }: { businessId: string; businessName: string; location: LatLng | null }) {
  const [templates, setTemplates] = useState<WebsiteTemplate[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [heading, setHeading] = useState(businessName);
  const [tagline, setTagline] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [location, setLocation] = useState<LatLng | null>(savedLocation);

  async function saveLocation() {
    setError("");
    try {
      await businessApi.saveLocation(businessId, location ? { latitude: location.latitude, longitude: location.longitude } : { latitude: null, longitude: null });
      setMessage("Business location saved.");
    } catch (caught) {
      setError(errorMessage(caught, "Could not save the location."));
    }
  }
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    businessApi.templates()
      .then((result) => setTemplates(result.items))
      .catch((caught) => setError(errorMessage(caught, "Could not load templates.")));
  }, []);

  async function chooseTemplate(id: string) {
    setError("");
    try {
      await businessApi.setTemplate(businessId, id);
      setTemplateId(id);
      setMessage("Template selected.");
    } catch (caught) {
      setError(errorMessage(caught, "Could not select the template."));
    }
  }

  async function saveDraft() {
    setError("");
    try {
      await businessApi.saveDraft(businessId, { heading, tagline, phone, address, templateId });
      setMessage("Draft saved.");
    } catch (caught) {
      setError(errorMessage(caught, "Could not save the draft."));
    }
  }

  async function publish() {
    setError("");
    try {
      await saveDraft();
      await businessApi.publish(businessId);
      setMessage("Website published.");
    } catch (caught) {
      setError(errorMessage(caught, "Could not publish the website."));
    }
  }

  return (
    <section className="portal-card">
      <h2>Website</h2>
      {error && <p role="alert" className="portal-error">{error}</p>}
      <div className="portal-grid-small">
        {templates.map((template) => (
          <button
            key={template.id}
            type="button"
            className={`portal-template ${template.id === templateId ? "selected" : ""}`}
            onClick={() => void chooseTemplate(template.id)}
          >
            <strong>{template.name}</strong>
            <span>{template.category}</span>
          </button>
        ))}
      </div>
      <form className="portal-form" onSubmit={(event) => event.preventDefault()}>
        <input value={heading} onChange={(event) => setHeading(event.target.value)} placeholder="Website heading" />
        <input value={tagline} onChange={(event) => setTagline(event.target.value)} placeholder="Tagline" />
        <input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="Contact phone" />
        <input value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Shop or office address" />
        <button type="button" onClick={() => void saveDraft()}>Save draft</button>
        <button type="button" onClick={() => void publish()} disabled={!templateId}>Publish website</button>
      </form>
      <h3>Business location</h3>
      <p className="portal-muted">Pin your shop or office on the map. The published website shows this location.</p>
      <MapPicker value={location} onChange={setLocation} label="Pin the business location on the map" height={260} />
      <button type="button" onClick={() => void saveLocation()}>Save location</button>
      {message && <p role="status" className="portal-notice">{message}</p>}
      <p className="portal-muted">AI website generation needs an AI provider key, which is not configured yet. Templates work today.</p>
    </section>
  );
}

function OrdersPanel({ businessId }: { businessId: string }) {
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    orderApi.list(businessId)
      .then((result) => setOrders(result.items))
      .catch((caught) => setError(errorMessage(caught, "Could not load orders.")));
  }, [businessId]);

  return (
    <section className="portal-card">
      <h2>Orders</h2>
      {error && <p role="alert" className="portal-error">{error}</p>}
      {!orders.length && !error && <p>No orders yet.</p>}
      {orders.map((order) => (
        <div key={order.id} className="portal-row">
          <span>{order.order_number}</span>
          <span>{order.status}</span>
          <span>{order.payment_status}</span>
          <strong>{rupees(order.payable_minor)}</strong>
        </div>
      ))}
    </section>
  );
}
