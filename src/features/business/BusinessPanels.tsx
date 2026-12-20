import { useEffect, useState } from "react";
import { apiRequest, errorMessage, rupees } from "../../api/api-client";
import { MapPicker, type LatLng } from "../../ui/maps/MapPicker";
import { businessApi, orderApi, type OrderSummary, type WebsiteTemplate } from "../../api/portal-api";

export function PincodesPanel({ businessId }: { businessId: string }) {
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
      setMessage("Delivery areas saved. Customers outside these pincodes cannot check out.");
    } catch (caught) {
      setError(errorMessage(caught, "Could not save pincodes."));
    }
  }

  return (
    <section className="oss-card" style={{ display: "grid", gap: 12, maxWidth: 720 }}>
      <h2 style={{ margin: 0, fontSize: 18 }}>Delivery pincodes</h2>
      <p className="oss-muted" style={{ margin: 0 }}>Enter the 6-digit pincodes you deliver to, separated by commas. Orders from other areas are blocked.</p>
      <label className="oss-field">
        Pincodes
        <textarea value={text} onChange={(event) => setText(event.target.value)} rows={3} />
      </label>
      <div><button type="button" className="oss-btn oss-btn-primary" onClick={() => void save()}>Save pincodes</button></div>
      {message && <p role="status" className="oss-alert oss-alert-success">{message}</p>}
      {error && <p role="alert" className="oss-alert oss-alert-error">{error}</p>}
      <p className="oss-muted" style={{ margin: 0 }}>Currently serving: <strong>{saved.length ? saved.join(", ") : "none"}</strong></p>
    </section>
  );
}

export function WebsitePanel({
  businessId,
  businessName,
  location: savedLocation,
}: {
  businessId: string;
  businessName: string;
  location: LatLng | null;
}) {
  const [templates, setTemplates] = useState<WebsiteTemplate[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [heading, setHeading] = useState(businessName);
  const [tagline, setTagline] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [location, setLocation] = useState<LatLng | null>(savedLocation);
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
      setMessage("Template selected. Save your details, then publish.");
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
      await businessApi.saveDraft(businessId, { heading, tagline, phone, address, templateId });
      await businessApi.publish(businessId);
      setMessage("Website published.");
    } catch (caught) {
      setError(errorMessage(caught, "Could not publish the website."));
    }
  }

  async function saveLocation() {
    setError("");
    try {
      await businessApi.saveLocation(businessId, location ? { latitude: location.latitude, longitude: location.longitude } : { latitude: null, longitude: null });
      setMessage("Business location saved.");
    } catch (caught) {
      setError(errorMessage(caught, "Could not save the location."));
    }
  }

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {message && <p role="status" className="oss-alert oss-alert-success">{message}</p>}
      {error && <p role="alert" className="oss-alert oss-alert-error">{error}</p>}

      <section className="oss-card">
        <h2 style={{ marginTop: 0, fontSize: 18 }}>1. Choose a template</h2>
        <div className="oss-grid-3">
          {templates.map((template) => (
            <button
              key={template.id}
              type="button"
              onClick={() => void chooseTemplate(template.id)}
              className="oss-card"
              style={{ textAlign: "left", cursor: "pointer", borderColor: template.id === templateId ? "#2f664c" : undefined, borderWidth: template.id === templateId ? 2 : 1 }}
            >
              <strong>{template.name}</strong>
              <div className="oss-muted" style={{ fontSize: 13 }}>{template.description ?? template.category}</div>
            </button>
          ))}
        </div>
      </section>

      <section className="oss-card" style={{ display: "grid", gap: 14 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>2. Your details</h2>
        <div className="oss-form-grid">
          <label className="oss-field">Heading<input value={heading} onChange={(event) => setHeading(event.target.value)} /></label>
          <label className="oss-field">Tagline<input value={tagline} onChange={(event) => setTagline(event.target.value)} /></label>
          <label className="oss-field">Contact phone<input value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
          <label className="oss-field">Address<input value={address} onChange={(event) => setAddress(event.target.value)} /></label>
        </div>
        <div className="oss-actions" style={{ justifyContent: "flex-start" }}>
          <button type="button" className="oss-btn oss-btn-outline" onClick={() => void saveDraft()}>Save draft</button>
          <button type="button" className="oss-btn oss-btn-primary" onClick={() => void publish()} disabled={!templateId}>Publish website</button>
        </div>
      </section>

      <section className="oss-card" style={{ display: "grid", gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>3. Business location</h2>
        <p className="oss-muted" style={{ margin: 0 }}>Pin your shop or office. The published website shows this location.</p>
        <MapPicker value={location} onChange={setLocation} label="Pin the business location on the map" height={260} />
        <div><button type="button" className="oss-btn oss-btn-outline" onClick={() => void saveLocation()}>Save location</button></div>
      </section>
    </div>
  );
}

export function OrdersPanel({ businessId }: { businessId: string }) {
  const [orders, setOrders] = useState<OrderSummary[] | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  function load() {
    orderApi.list(businessId)
      .then((result) => setOrders(result.items))
      .catch((caught) => setError(errorMessage(caught, "Could not load orders.")));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId]);

  // Marking an order packed tells the delivery boys it is ready to collect.
  async function markPacked(orderId: string) {
    setBusyId(orderId);
    setError("");
    try {
      await apiRequest(`/orders/${orderId}/pack`, { method: "POST" });
      load();
    } catch (caught) {
      setError(errorMessage(caught, "The order could not be marked packed."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="oss-card">
      <h2 style={{ marginTop: 0, fontSize: 18 }}>Orders</h2>
      {error && <p role="alert" className="oss-alert oss-alert-error">{error}</p>}
      {orders === null && !error && <p className="oss-muted">Loading orders…</p>}
      {orders && !orders.length && <div className="oss-empty">No orders yet. Orders appear here when customers check out.</div>}
      {orders && orders.length > 0 && (
        <table className="oss-table">
          <thead>
            <tr><th>Order</th><th>Status</th><th>Payment</th><th className="num">Amount</th><th /></tr>
          </thead>
          <tbody>
            {orders.map((order) => (
              <tr key={order.id}>
                <td><strong>{order.order_number}</strong></td>
                <td>{order.status}</td>
                <td>{order.payment_status}</td>
                <td className="num">{rupees(order.payable_minor)}</td>
                <td>{order.status === "pending" && <button type="button" className="oss-btn oss-btn-outline" disabled={busyId === order.id} onClick={() => void markPacked(order.id)}>Mark packed</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
