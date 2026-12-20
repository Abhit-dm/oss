import { useEffect, useState } from "react";
import { errorMessage, rupees } from "../../api/api-client";
import { adminApi, type AdminDashboard } from "../../api/portal-api";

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
    { label: "Live businesses", value: `${data.businesses.active}`, hint: `of ${data.businesses.total} registered` },
    { label: "Waiting for approval", value: `${data.businesses.pending}`, hint: "Cash receipt, then approve" },
    { label: "Customers", value: `${data.customers.total}`, hint: `${data.products.total} products listed` },
    { label: "Orders", value: `${data.orders.total}`, hint: `${data.orders.pending} still open` },
    { label: "Subscriptions collected", value: rupees(data.subscriptionRevenue.collected), hint: `${data.subscriptions.active} active plans` },
    { label: "Platform commission", value: rupees(data.platformCommissions.total), hint: "All recorded commission" },
    { label: "Affiliate payable", value: rupees(data.affiliatePayableLiabilities.payable), hint: `${data.affiliates.active} active partners` },
    { label: "Open support tickets", value: `${data.support.pending}`, hint: `${data.support.total} in total` },
  ];

  const attention = [
    { key: "approvals" as const, text: `${data.businesses.pending} business${data.businesses.pending === 1 ? "" : "es"} waiting for approval`, count: data.businesses.pending },
    { key: "support" as const, text: `${data.support.pending} open support ticket${data.support.pending === 1 ? "" : "s"}`, count: data.support.pending },
    { key: "health" as const, text: `${data.systemIncidents.open_count} open system incident${data.systemIncidents.open_count === 1 ? "" : "s"}`, count: data.systemIncidents.open_count },
  ].filter((item) => item.count > 0);

  return (
    <div className="oss-admin-stack">
      <section className="oss-kpis" aria-label="Platform totals">
        {tiles.map((tile) => (
          <div key={tile.label} className="oss-card oss-kpi">
            <span>{tile.label}</span>
            <strong>{tile.value}</strong>
            <span className="oss-kpi-hint">{tile.hint}</span>
          </div>
        ))}
      </section>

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

        <section className="oss-card" aria-labelledby="status-title">
          <h2 id="status-title">Business status</h2>
          <Bars rows={[
            { label: "Live", value: data.businesses.active },
            { label: "Waiting", value: data.businesses.pending },
            { label: "Suspended", value: data.businesses.suspended },
          ]} />
          <h2 className="oss-admin-subhead">Subscriptions</h2>
          <Bars rows={[
            { label: "Active", value: data.subscriptions.active },
            { label: "Expired", value: data.subscriptions.expired },
          ]} />
          <p className="oss-muted oss-admin-hint">Team: {data.employees.total} staff account{data.employees.total === 1 ? "" : "s"}. Figures update when you reload.</p>
        </section>
      </div>
    </div>
  );
}

function Bars({ rows }: { rows: { label: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <div className="oss-bars">
      {rows.map((row) => (
        <div key={row.label} className="oss-bar-row">
          <span>{row.label}</span>
          <div className="oss-bar-track" aria-hidden="true"><div className="oss-bar-fill" style={{ width: `${(row.value / max) * 100}%` }} /></div>
          <strong>{row.value}</strong>
        </div>
      ))}
    </div>
  );
}
