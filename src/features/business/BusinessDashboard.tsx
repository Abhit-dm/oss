import { useEffect, useMemo, useState } from "react";
import { Bus, Calculator, CalendarDays, ClipboardList, Globe, LayoutDashboard, MapPinned, Package, Percent, Receipt, Settings, Repeat, Store, Truck, UsersRound, Wallet, Wrench } from "lucide-react";
import { apiRequest, errorMessage } from "../../api/api-client";
import { businessApi, orderApi, type MyBusiness, type OrderSummary, type Product } from "../../api/portal-api";
import { PortalShell } from "../../app/PortalShell";
import { OrdersPanel, PincodesPanel, WebsitePanel } from "./BusinessPanels";
import { ProductsPanel } from "./ProductsPanel";
import { BookingsPanel } from "./BookingsPanel";
import { NotificationsList } from "./NotificationsList";
import { StaffPanel } from "./StaffPanel";
import { MonthlyOrdersPanel } from "./MonthlyOrdersPanel";
import { PayoutsPanel } from "./PayoutsPanel";
import { DonutChart } from "../../ui/charts/Charts";

type Section = "overview" | "products" | "areas" | "website" | "orders" | "bookings" | "monthly" | "payouts" | "staff";

const toolLinks: { href: string; label: string; icon: typeof Package }[] = [
  { href: "/marketplace", label: "Ecommerce", icon: Store },
  { href: "/billing", label: "Billing", icon: Receipt },
  { href: "/accounting", label: "Accounting", icon: Calculator },
  { href: "/gst", label: "GST", icon: Percent },
  { href: "/fleet", label: "Fleet", icon: Truck },
  { href: "/buses", label: "Bus booking", icon: Bus },
  { href: "/hotels", label: "Hotel booking", icon: Package },
  { href: "/services", label: "Services", icon: Wrench },
];

const sections: { key: Section; label: string; icon: typeof Package }[] = [
  { key: "overview", label: "Overview", icon: LayoutDashboard },
  { key: "products", label: "Products", icon: Package },
  { key: "areas", label: "Delivery areas", icon: MapPinned },
  { key: "website", label: "Website", icon: Globe },
  { key: "orders", label: "Orders", icon: ClipboardList },
  { key: "bookings", label: "Bookings", icon: CalendarDays },
  { key: "monthly", label: "Monthly orders", icon: Repeat },
  { key: "payouts", label: "Payouts", icon: Wallet },
  { key: "staff", label: "Staff", icon: UsersRound },
];

export function BusinessDashboardPage() {
  return (
    <PortalShell title="Business dashboard" allowedRoles={["business_owner"]}>
      {() => <BusinessWorkspace />}
    </PortalShell>
  );
}

function BusinessWorkspace() {
  const [businesses, setBusinesses] = useState<MyBusiness[] | null>(null);
  const [businessId, setBusinessId] = useState("");
  const [section, setSection] = useState<Section>("overview");
  const [error, setError] = useState("");

  useEffect(() => {
    businessApi.mine()
      .then((list) => {
        setBusinesses(list);
        setBusinessId(list[0]?.id ?? "");
      })
      .catch((caught) => setError(errorMessage(caught, "Could not load your businesses.")));
  }, []);

  if (error) return <p role="alert" className="oss-alert oss-alert-error">{error}</p>;
  if (!businesses) return <p role="status" className="oss-muted">Loading your businesses…</p>;
  if (!businesses.length) {
    return (
      <section className="oss-card" style={{ maxWidth: 560, margin: "24px auto" }}>
        <h2 style={{ marginTop: 0 }}>Start selling on OSS</h2>
        <p className="oss-muted">Register your business, add products or services, choose delivery pincodes and publish a website. It takes about ten minutes.</p>
        <a className="oss-btn oss-btn-primary" href="/register-business">Register your business</a>
      </section>
    );
  }

  const current = businesses.find((business) => business.id === businessId) ?? businesses[0]!;

  return (
    <div className="oss-app">
      <aside className="oss-sidebar" aria-label="Business navigation">
        <div className="oss-sidebar-title">{current.name}</div>
        {sections.map(({ key, label, icon: Icon }) => (
          <button key={key} type="button" className={section === key ? "active" : ""} onClick={() => setSection(key)} aria-current={section === key ? "page" : undefined}>
            <Icon size={16} aria-hidden="true" /> {label}
          </button>
        ))}
        <div className="oss-sidebar-title" style={{ marginTop: 12 }}>Tools</div>
        {toolLinks.map(({ href, label, icon: Icon }) => (
          <a key={href} href={href} style={{ padding: "9px 10px", color: "#3d443f", fontSize: 14, display: "flex", gap: 10, alignItems: "center" }}>
            <Icon size={16} aria-hidden="true" /> {label}
          </a>
        ))}
        <a href="/register-business" style={{ marginTop: 10, padding: "9px 10px", color: "#3d443f", fontSize: 14, display: "flex", gap: 10, alignItems: "center" }}>
          <Settings size={16} aria-hidden="true" /> Business profile
        </a>
      </aside>

      <main className="oss-main">
        <SubscriptionNotice businessId={current.id} />
        {section === "overview" && <NotificationsList />}
        {section === "overview" && <OnboardingChecklist businessId={current.id} />}
        <div className="oss-page-head">
          <div>
            <span className="oss-eyebrow">{current.name} · Business dashboard</span>
            <h1>{sections.find((item) => item.key === section)?.label}</h1>
            <span className="oss-muted">{current.requestedSubdomain ? `Your website: ${current.requestedSubdomain}.oss.abhitcare.cloud` : "Set a web address in Business profile"}</span>
          </div>
          {businesses.length > 1 && (
            <label className="oss-field">
              Business
              <select value={current.id} onChange={(event) => setBusinessId(event.target.value)}>
                {businesses.map((business) => (
                  <option key={business.id} value={business.id}>{business.name} ({business.status})</option>
                ))}
              </select>
            </label>
          )}
        </div>

        {current.status !== "active" && (
          <p className="oss-alert oss-alert-error" style={{ background: "#fffaeb", color: "#93370d", borderColor: "#fedf89" }} role="status">
            Your business is {current.status.replace(/_/g, " ")}. Customers see your products after OSS approves it.
          </p>
        )}

        {section === "overview" && <Overview businessId={current.id} />}
        {section === "products" && <ProductsPanel businessId={current.id} />}
        {section === "areas" && <PincodesPanel businessId={current.id} />}
        {section === "website" && (
          <WebsitePanel
            businessId={current.id}
            businessName={current.name}
            businessKind={current.businessKind}
            location={current.latitude !== null && current.longitude !== null ? { latitude: current.latitude, longitude: current.longitude } : null}
          />
        )}
        {section === "orders" && <OrdersPanel businessId={current.id} />}
        {section === "bookings" && <BookingsPanel businessId={current.id} />}
        {section === "monthly" && <MonthlyOrdersPanel businessId={current.id} />}
        {section === "payouts" && <PayoutsPanel businessId={current.id} />}
        {section === "staff" && <StaffPanel businessId={current.id} />}
      </main>
    </div>
  );
}

function Overview({ businessId }: { businessId: string }) {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [orders, setOrders] = useState<OrderSummary[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([businessApi.products(businessId), orderApi.list(businessId)])
      .then(([productList, orderList]) => {
        setProducts(productList.items);
        setOrders(orderList.items);
      })
      .catch((caught) => setError(errorMessage(caught, "Could not load your numbers.")));
  }, [businessId]);

  const live = useMemo(() => products?.filter((product) => product.status === "active").length ?? 0, [products]);
  const pending = useMemo(() => orders?.filter((order) => !["delivered", "cancelled"].includes(order.status)).length ?? 0, [orders]);
  const ordersByStatus = useMemo(() => {
    const counts = new Map<string, number>();
    orders?.forEach((order) => counts.set(order.status, (counts.get(order.status) ?? 0) + 1));
    return [...counts].map(([status, value]) => ({ label: status.replace(/_/g, " "), value }));
  }, [orders]);

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {error && <p role="alert" className="oss-alert oss-alert-error">{error}</p>}
      <div className="oss-kpis">
        <div className="oss-card oss-kpi"><span>Live products</span><strong>{products ? live : "…"}</strong></div>
        <div className="oss-card oss-kpi"><span>Total products</span><strong>{products ? products.length : "…"}</strong></div>
        <div className="oss-card oss-kpi"><span>Open orders</span><strong>{orders ? pending : "…"}</strong></div>
        <div className="oss-card oss-kpi"><span>Orders all time</span><strong>{orders ? orders.length : "…"}</strong></div>
      </div>
      <section className="oss-card oss-chart-card" aria-labelledby="owner-orders-title">
        <h2 id="owner-orders-title">Orders by status</h2>
        {orders ? <DonutChart segments={ordersByStatus} label="Your orders by status" /> : <p className="oss-muted">Loading…</p>}
      </section>
      <div className="oss-card">
        <h2 style={{ marginTop: 0, fontSize: 18 }}>Get your store ready</h2>
        <ol className="oss-muted" style={{ paddingLeft: 18, lineHeight: 1.9 }}>
          <li>Add products with prices and GST in <strong>Products</strong>.</li>
          <li>Choose the pincodes you deliver to in <strong>Delivery areas</strong>.</li>
          <li>Pick a template, add your details and publish in <strong>Website</strong>.</li>
        </ol>
      </div>
    </div>
  );
}

type SubscriptionStatus = {
  state: "none" | "pending" | "active" | "expiring" | "grace" | "suspended";
  daysLeft: number | null;
  graceUntil: string | null;
  reminder: boolean;
};

/** Reminder for the ₹999 monthly plan: waiting for payment, ending soon, in grace, or offline. */
function SubscriptionNotice({ businessId }: { businessId: string }) {
  const [status, setStatus] = useState<SubscriptionStatus | null>(null);

  useEffect(() => {
    apiRequest<SubscriptionStatus>(`/business/subscription?businessId=${encodeURIComponent(businessId)}`)
      .then(setStatus)
      .catch(() => setStatus(null));
  }, [businessId]);

  if (!status?.reminder) return null;

  if (status.state === "pending") {
    return <p role="status" className="oss-alert">Your ₹999 monthly plan is waiting for the cash payment at the OSS office. Your website goes live once it is recorded.</p>;
  }
  if (status.state === "expiring") {
    return <p role="status" className="oss-alert">Your ₹999 monthly plan ends in {status.daysLeft} day(s). Pay at the OSS office to renew.</p>;
  }
  if (status.state === "grace") {
    const until = status.graceUntil ? new Date(status.graceUntil).toLocaleDateString("en-IN") : "soon";
    return <p role="alert" className="oss-alert oss-alert-error">Your plan has ended. Your website stays online until {until} while you renew at the OSS office.</p>;
  }
  return <p role="alert" className="oss-alert oss-alert-error">Your plan has ended and your website is offline. Pay ₹999 at the OSS office to bring it back.</p>;
}

type OnboardingStep = { key: string; label: string; done: boolean };
type OnboardingStatus = { steps: OnboardingStep[]; doneCount: number; totalCount: number; percent: number };

/** Shows the owner which setup steps are still left. Hidden once everything is done. */
function OnboardingChecklist({ businessId }: { businessId: string }) {
  const [status, setStatus] = useState<OnboardingStatus | null>(null);

  useEffect(() => {
    apiRequest<OnboardingStatus>(`/business/onboarding?businessId=${encodeURIComponent(businessId)}`)
      .then(setStatus)
      .catch(() => setStatus(null));
  }, [businessId]);

  if (!status || status.doneCount === status.totalCount) return null;

  return (
    <section className="oss-card" aria-label="Setup progress" style={{ marginBottom: 16 }}>
      <strong>Setup {status.percent}% complete</strong>
      <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={status.percent} style={{ height: 8, background: "#e8e4da", borderRadius: 4, margin: "8px 0" }}>
        <div style={{ width: `${status.percent}%`, height: "100%", background: "#4f7a4f", borderRadius: 4 }} />
      </div>
      <ul style={{ margin: 0, paddingLeft: 18 }}>
        {status.steps.map((step) => (
          <li key={step.key} className={step.done ? "oss-muted" : undefined}>{step.done ? "✓ " : "○ "}{step.label}</li>
        ))}
      </ul>
    </section>
  );
}

