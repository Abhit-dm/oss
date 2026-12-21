import { Fragment, useEffect, useMemo, useState } from "react";
import { errorMessage } from "../../api/api-client";
import { adminApi, type AdminBusiness } from "../../api/portal-api";
import { StateMessage } from "../../ui/StateMessage";
import { DonutChart } from "../../ui/charts/Charts";
import { AccountEditor } from "./AccountEditor";

type StatusFilter = "all" | "pending_admin_approval" | "active" | "suspended";

const filters: { key: StatusFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "pending_admin_approval", label: "Waiting" },
  { key: "active", label: "Live" },
  { key: "suspended", label: "Suspended" },
];

const statusLabel: Record<string, string> = {
  pending_admin_approval: "Waiting for approval",
  active: "Live",
  suspended: "Suspended",
};

export function BusinessesTable({ canEdit = false }: { canEdit?: boolean }) {
  const [businesses, setBusinesses] = useState<AdminBusiness[] | null>(null);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [editingOwnerId, setEditingOwnerId] = useState<string | null>(null);

  async function refresh() {
    try {
      setBusinesses((await adminApi.businesses()).items);
    } catch (caught) {
      setError(errorMessage(caught, "Could not load businesses."));
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  const counts = useMemo(() => {
    const list = businesses ?? [];
    return {
      all: list.length,
      pending_admin_approval: list.filter((business) => business.status === "pending_admin_approval").length,
      active: list.filter((business) => business.status === "active").length,
      suspended: list.filter((business) => business.status === "suspended").length,
    };
  }, [businesses]);

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return (businesses ?? []).filter((business) => {
      if (filter !== "all" && business.status !== filter) return false;
      if (!term) return true;
      return business.name.toLowerCase().includes(term) || (business.requested_subdomain ?? "").toLowerCase().includes(term);
    });
  }, [businesses, filter, query]);

  async function setStatus(business: AdminBusiness, status: "active" | "suspended") {
    if (status === "suspended" && !window.confirm(`Suspend ${business.name}? Customers will stop seeing its products.`)) return;
    setError("");
    try {
      await adminApi.setBusinessStatus(business.id, status);
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not change the business status."));
    }
  }

  return (
    <section className="oss-card" aria-labelledby="businesses-table-title">
      <div className="oss-admin-card-head">
        <h2 id="businesses-table-title">All businesses</h2>
        <label className="oss-admin-search">
          <span className="oss-sr-only">Search businesses</span>
          <input className="oss-input" type="search" placeholder="Search by name or web address" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
      </div>

      {businesses && businesses.length > 0 && (
        <div className="oss-chart-card" style={{ marginBottom: "var(--space-4)" }}>
          <DonutChart
            label="Businesses by status"
            segments={[
              { label: "Waiting for approval", value: counts.pending_admin_approval },
              { label: "Live", value: counts.active },
              { label: "Suspended", value: counts.suspended },
            ]}
          />
        </div>
      )}

      <div className="oss-filter-tabs" role="group" aria-label="Filter by status">
        {filters.map((item) => (
          <button key={item.key} type="button" aria-pressed={filter === item.key} onClick={() => setFilter(item.key)}>
            {item.label} <span className="oss-count">{counts[item.key]}</span>
          </button>
        ))}
      </div>

      {error && <p className="oss-alert oss-alert-error" role="alert">{error}</p>}
      {businesses === null && !error && <p className="oss-muted" role="status">Loading businesses…</p>}
      {businesses && !visible.length && (
        <StateMessage kind="empty" title={businesses.length ? "No businesses match" : "No businesses yet"}>
          {businesses.length ? "Try another filter or search term." : "Businesses appear here after they submit their registration."}
        </StateMessage>
      )}

      {visible.length > 0 && (
        <div className="oss-table-wrap">
          <table className="oss-table">
            <thead>
              <tr>
                <th scope="col">Business</th>
                <th scope="col">Type</th>
                <th scope="col">Web address</th>
                <th scope="col">Owner</th>
                <th scope="col">Status</th>
                <th scope="col"><span className="oss-sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {visible.map((business) => (
                <Fragment key={business.id}>
                <tr>
                  <td><strong>{business.name}</strong></td>
                  <td>{business.business_kind === "service" ? "Service" : "Products"}</td>
                  <td>{business.requested_subdomain ? `${business.requested_subdomain}.oss.abhitcare.cloud` : "—"}</td>
                  <td>{business.owner_name}<div className="oss-muted">{business.owner_phone}</div></td>
                  <td><span className={`oss-pill ${business.status === "active" ? "oss-pill-cod" : business.status === "suspended" ? "oss-pill-danger" : "oss-pill-plan"}`}>{statusLabel[business.status] ?? business.status}</span></td>
                  <td className="num">
                    {canEdit && <button type="button" className="oss-btn oss-btn-ghost" onClick={() => setEditingOwnerId(editingOwnerId === business.id ? null : business.id)}>Edit owner</button>}
                    {business.status === "suspended" ? (
                      <button type="button" className="oss-btn oss-btn-outline" onClick={() => void setStatus(business, "active")}>Reactivate</button>
                    ) : business.status === "active" ? (
                      <button type="button" className="oss-btn oss-btn-ghost" onClick={() => void setStatus(business, "suspended")}>Suspend</button>
                    ) : (
                      <span className="oss-muted">In review</span>
                    )}
                  </td>
                </tr>
                {editingOwnerId === business.id && (
                  <tr>
                    <td colSpan={6}>
                      <AccountEditor
                        userId={business.owner_user_id}
                        initial={{ fullName: business.owner_name, phone: business.owner_phone, email: business.owner_email }}
                        onSaved={() => { setEditingOwnerId(null); void refresh(); }}
                        onCancel={() => setEditingOwnerId(null)}
                      />
                    </td>
                  </tr>
                )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
