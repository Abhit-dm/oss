import { useEffect, useState } from "react";
import { Building2, ClipboardCheck, Handshake, IndianRupee, LifeBuoy, PackageCheck, ShoppingBag, Users } from "lucide-react";
import { errorMessage, rupees } from "../../api/api-client";
import { adminApi, type AdminDashboard } from "../../api/portal-api";
import { BarList, ColumnChart, DonutChart } from "../../ui/charts/Charts";

export type AdminSectionKey = "approvals" | "businesses" | "support" | "health" | "audit";

export function AdminOverview({ onNavigate }: { onNavigate: (section: AdminSectionKey) => void }) {
  const [data, setData] = useState<AdminDashboard | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    adminApi.dashboard()
      .then(setData)
      .catch((caught) => setError(errorMessage(caught, "Could not load the overview.")));
  }, []);

  if (error) return <p className="oss-alert oss-alert-error" role="alert">{error}</p>;
  if (!data) return <p className="oss-muted" role="status">Loading the overview…</p>;

  const tiles = [
    { label: "Live businesses", value: `${data.businesses.active}`, hint: `of ${data.businesses.total} registered`, icon: Building2 },
    { label: "Waiting for approval", value: `${data.businesses.pending}`, hint: "Cash receipt, then approve", icon: ClipboardCheck },
    { label: "Customers", value: `${data.customers.total}`, hint: `${data.products.total} products listed`, icon: Users },
    { label: "Orders", value: `${data.orders.total}`, hint: `${data.orders.pending} still open`, icon: ShoppingBag },
    { label: "Subscriptions collected", value: rupees(data.subscriptionRevenue.collected), hint: `${data.subscriptions.active} active plans`, icon: IndianRupee },
    { label: "Platform commission", value: rupees(data.platformCommissions.total), hint: "All recorded commission", icon: PackageCheck },
    { label: "Affiliate payable", value: rupees(data.affiliatePayableLiabilities.payable), hint: `${data.affiliates.active} active partners`, icon: Handshake },
    { label: "Open support tickets", value: `${data.support.pending}`, hint: `${data.support.total} in total`, icon: LifeBuoy },
  ];

  const attention = [
    { key: "approvals" as const, text: `${data.businesses.pending} business${data.businesses.pending === 1 ? "" : "es"} waiting for approval`, count: data.businesses.pending },
    { key: "support" as const, text: `${data.support.pending} open support ticket${data.support.pending === 1 ? "" : "s"}`, count: data.support.pending },
    { key: "health" as const, text: `${data.systemIncidents.open_count} open system incident${data.systemIncidents.open_count === 1 ? "" : "s"}`, count: data.systemIncidents.open_count },
  ].filter((item) => item.count > 0);

  const ordersByDay = data.dailyActivity.map((point) => ({ label: shortDay(point.day), value: point.orders }));
  const newBusinessesTwoWeeks = data.dailyActivity.reduce((sum, point) => sum + point.businesses, 0);
  const ordersTwoWeeks = data.dailyActivity.reduce((sum, point) => sum + point.orders, 0);
  const statusSegments = data.orderStatus.map((row) => ({ label: humanize(row.status), value: row.count }));

  return (
    <div className="oss-admin-stack">
      <section className="oss-kpis" aria-label="Platform totals">
        {tiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <div key={tile.label} className="oss-card oss-kpi">
              <span className="oss-kpi-label"><Icon size={14} aria-hidden="true" /> {tile.label}</span>
              <strong>{tile.value}</strong>
              <span className="oss-kpi-hint">{tile.hint}</span>
            </div>
          );
        })}
      </section>

      <div className="oss-chart-grid-two">
        <section className="oss-card oss-chart-card" aria-labelledby="orders-chart-title">
          <div className="oss-admin-card-head">
            <h2 id="orders-chart-title">Orders, last 14 days</h2>
            <span className="oss-muted oss-admin-hint">{ordersTwoWeeks} orders · {newBusinessesTwoWeeks} new businesses</span>
          </div>
          <ColumnChart points={ordersByDay} label="Orders per day over the last 14 days" />
        </section>

        <section className="oss-card oss-chart-card" aria-labelledby="status-chart-title">
          <h2 id="status-chart-title">Order status</h2>
          <DonutChart segments={statusSegments} label="Orders by status" />
        </section>
      </div>

      <div className="oss-admin-two">
        <section className="oss-card" aria-labelledby="attention-title">
          <h2 id="attention-title">Needs your attention</h2>
          {attention.length === 0 && <p className="oss-muted">Nothing is waiting. Every approval and ticket is handled.</p>}
          <ul className="oss-attention">
            {attention.map((item) => (
              <li key={item.key}>
                <span>{item.text}</span>
                <button type="button" className="oss-btn oss-btn-outline" onClick={() => onNavigate(item.key)}>Open</button>
              </li>
            ))}
          </ul>
        </section>

        <section className="oss-card" aria-labelledby="pipeline-title">
          <h2 id="pipeline-title">Business pipeline</h2>
          <p className="oss-muted oss-admin-hint">Every registered business moves from waiting to live, or is suspended.</p>
          <div style={{ marginTop: "var(--space-4)" }}>
            <BarList rows={[
              { label: "Registered", value: data.businesses.total },
              { label: "Waiting", value: data.businesses.pending },
              { label: "Live", value: data.businesses.active },
              { label: "Suspended", value: data.businesses.suspended },
            ]} />
          </div>
          <h2 className="oss-admin-subhead" style={{ marginTop: "var(--space-5)" }}>Subscriptions</h2>
          <BarList rows={[
            { label: "Active", value: data.subscriptions.active },
            { label: "Expired", value: data.subscriptions.expired },
          ]} />
          <p className="oss-muted oss-admin-hint">Team: {data.employees.total} staff account{data.employees.total === 1 ? "" : "s"}. Figures update when you reload.</p>
        </section>
      </div>
    </div>
  );
}

function shortDay(isoDay: string): string {
  const date = new Date(`${isoDay.slice(0, 10)}T00:00:00`);
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function humanize(value: string): string {
  const words = value.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
