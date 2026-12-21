import { useEffect, useMemo, useState } from "react";
import { errorMessage, rupees } from "../../api/api-client";
import { payoutApi, type PayoutRow } from "../../api/payout-api";
import { PortalShell } from "../../app/PortalShell";

/** OSS finance: payouts waiting for settlement day, grouped by who is paid. Mark a group paid with the bank reference. */
export function SettlementsPage() {
  return (
    <PortalShell title="Settlements" allowedRoles={["super_admin", "finance_admin"]}>
      {() => <SettlementsWorkspace />}
    </PortalShell>
  );
}

type Group = { key: string; name: string; kind: "business" | "delivery"; rows: PayoutRow[]; totalMinor: number };

function SettlementsWorkspace() {
  const [rows, setRows] = useState<PayoutRow[] | null>(null);
  const [references, setReferences] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);

  function load() {
    payoutApi.pending()
      .then((result) => setRows(result.items))
      .catch((caught) => setError(errorMessage(caught, "Pending payouts could not be loaded.")));
  }

  useEffect(load, []);

  const groups = useMemo<Group[]>(() => {
    const map = new Map<string, Group>();
    for (const row of rows ?? []) {
      const key = row.payee_type === "business" ? `business:${row.payee_business_id}` : `delivery:${row.payee_user_id ?? row.payee_business_id}`;
      const existing = map.get(key) ?? {
        key,
        name: row.payee_type === "business" ? (row.business_name ?? "Business") : `${row.delivery_name ?? "Delivery boy"}${row.payee_user_id ? "" : " (not named)"}`,
        kind: row.payee_type,
        rows: [],
        totalMinor: 0,
      };
      existing.rows.push(row);
      existing.totalMinor += Number(row.amount_minor);
      map.set(key, existing);
    }
    return [...map.values()];
  }, [rows]);

  async function settle(group: Group) {
    const reference = (references[group.key] ?? "").trim();
    if (!reference) {
      setError("Enter the bank transfer reference first.");
      return;
    }
    setBusyKey(group.key);
    setError("");
    setNotice("");
    try {
      const result = await payoutApi.settle(group.rows.map((row) => row.id), reference);
      setNotice(`Marked ${result.settled} payout(s) paid to ${group.name} (ref ${result.reference}).`);
      setReferences((current) => ({ ...current, [group.key]: "" }));
      load();
    } catch (caught) {
      setError(errorMessage(caught, "The payouts could not be marked paid."));
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="oss-container" style={{ display: "grid", gap: 16 }}>
      {error && <p role="alert" className="oss-alert oss-alert-error">{error}</p>}
      {notice && <p role="status" className="oss-alert oss-alert-success">{notice}</p>}
      <section className="oss-card">
        <h2>Waiting for settlement</h2>
        {rows === null && <p className="oss-muted">Loading…</p>}
        {rows?.length === 0 && <p className="oss-muted">Nothing is waiting for settlement.</p>}
        {groups.map((group) => (
          <div key={group.key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "10px 0", borderBottom: "1px solid #e8e4da" }}>
            <span>
              <strong>{group.name}</strong> · {group.kind === "business" ? "business" : "delivery boy"} · {group.rows.length} payout(s) · {rupees(group.totalMinor)}
            </span>
            <span style={{ display: "flex", gap: 8 }}>
              <input className="oss-input" placeholder="Bank reference" value={references[group.key] ?? ""}
                onChange={(event) => setReferences((current) => ({ ...current, [group.key]: event.target.value }))} />
              <button type="button" className="oss-btn oss-btn-primary" disabled={busyKey === group.key || !group.rows.some((row) => row.payee_user_id || row.payee_type === "business")}
                onClick={() => void settle(group)}>
                Mark paid
              </button>
            </span>
          </div>
        ))}
      </section>
    </div>
  );
}
