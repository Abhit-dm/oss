import { useEffect, useState } from "react";
import { apiRequest, errorMessage, rupees } from "../../api/api-client";
import { MapPicker, type LatLng } from "../../ui/maps/MapPicker";
import { businessApi, orderApi, type OrderSummary, type WebsiteTemplate } from "../../api/portal-api";
import { TemplatePreview } from "../../ui/templates/TemplatePreview";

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
  businessKind,
  location: savedLocation,
}: {
  businessId: string;
  businessName: string;
  businessKind: "product" | "service";
  location: LatLng | null;
}) {
  const [templates, setTemplates] = useState<WebsiteTemplate[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [logoVersion, setLogoVersion] = useState(0);
  const [logoMissing, setLogoMissing] = useState(false);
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
    // Show the template the site already uses, so the owner sees what is selected.
    businessApi.website(businessId)
      .then((site) => {
        const current = (site as { template_id?: string }).template_id;
        if (current) setTemplateId(current);
      })
      .catch(() => undefined);
  }, [businessId]);

  const matchingTemplates = templates.filter((template) => !template.business_kind || template.business_kind === businessKind);

  async function uploadLogo(file: File) {
    setError("");
    try {
      await businessApi.uploadLogo(businessId, file);
      setLogoVersion(Date.now());
      setLogoMissing(false);
      setMessage("Logo uploaded. Publish the website to show it.");
    } catch (caught) {
      setError(errorMessage(caught, "The logo could not be uploaded."));
    }
  }

  async function removeLogo() {
    setError("");
    try {
      await businessApi.removeLogo(businessId);
      setLogoMissing(true);
      setMessage("Logo removed.");
    } catch (caught) {
      setError(errorMessage(caught, "The logo could not be removed."));
    }
  }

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

      <section className="oss-card" style={{ display: "grid", gap: 14 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>1. Choose a template</h2>
        <p className="oss-muted" style={{ margin: 0 }}>
          {businessKind === "service" ? "Templates for service businesses." : "Templates for product businesses."} Pick the layout that fits your business.
        </p>
        {!matchingTemplates.length && <p className="oss-muted">No templates are available for your business type yet.</p>}
        <div className="oss-grid-3">
          {matchingTemplates.map((template) => {
            const chosen = template.id === templateId;
            return (
              <button
                key={template.id}
                type="button"
                onClick={() => void chooseTemplate(template.id)}
                className="oss-card oss-template-card"
                aria-pressed={chosen}
              >
                <TemplatePreview layout={template.layout} accent={template.accent} />
                <div className="oss-template-card-head">
                  <strong>{template.name}</strong>
                  {chosen && <span className="oss-pill oss-pill-cod">Selected</span>}
                </div>
                <span className="oss-muted" style={{ fontSize: 13 }}>{template.description ?? template.category}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="oss-card" style={{ display: "grid", gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>2. Logo (optional)</h2>
        <p className="oss-muted" style={{ margin: 0 }}>Shown at the top of your website. JPEG, PNG or WebP, up to 2 MB. Choose a template first.</p>
        <div className="oss-logo-row">
          <div className="oss-logo-box">
            {logoMissing
              ? <span className="oss-muted" style={{ fontSize: 13 }}>No logo yet</span>
              : <img key={logoVersion} src={`/api/v1/businesses/${businessId}/website/logo?v=${logoVersion}`} alt="Your logo" onError={() => setLogoMissing(true)} />}
          </div>
          <div className="oss-actions" style={{ justifyContent: "flex-start" }}>
            <label className="oss-btn oss-btn-outline" style={{ cursor: "pointer" }}>
              Choose logo
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void uploadLogo(file);
                }}
              />
            </label>
            {!logoMissing && <button type="button" className="oss-btn oss-btn-ghost" onClick={() => void removeLogo()}>Remove logo</button>}
          </div>
        </div>
      </section>

      <section className="oss-card" style={{ display: "grid", gap: 14 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>3. Your details</h2>
        <div className="oss-form-grid">
          <label className="oss-field">Heading<input className="oss-input" value={heading} onChange={(event) => setHeading(event.target.value)} /></label>
          <label className="oss-field">Tagline<input className="oss-input" value={tagline} onChange={(event) => setTagline(event.target.value)} /></label>
          <label className="oss-field">Contact phone<input className="oss-input" value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
          <label className="oss-field">Address<input className="oss-input" value={address} onChange={(event) => setAddress(event.target.value)} /></label>
        </div>
        <div className="oss-actions" style={{ justifyContent: "flex-start" }}>
          <button type="button" className="oss-btn oss-btn-outline" onClick={() => void saveDraft()}>Save draft</button>
          <button type="button" className="oss-btn oss-btn-primary" onClick={() => void publish()} disabled={!templateId}>Publish website</button>
        </div>
      </section>

      <section className="oss-card" style={{ display: "grid", gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>4. Business location</h2>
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
