import { useEffect, useState, type FormEvent } from "react";
import { errorMessage, rupees } from "../../api/api-client";
import { codApi, type CodHolder } from "../../api/cod-api";
import { PortalShell } from "../../app/PortalShell";

/** OSS finance: cash held by delivery boys, and the amounts they hand in. */
export function CodLedgerPage() {
  return (
    <PortalShell title="Cash on delivery" allowedRoles={["super_admin", "finance_admin"]}>
      {() => <CodLedgerWorkspace />}
    </PortalShell>
  );
}

function CodLedgerWorkspace() {
  const [holders, setHolders] = useState<CodHolder[] | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  function load() {
    codApi.holders()
      .then((result) => setHolders(result.items))
      .catch((caught) => setError(errorMessage(caught, "The cash ledger could not be loaded.")));
  }

  useEffect(load, []);

  async function submit(event: FormEvent, holder: CodHolder) {
    event.preventDefault();
    const rupeesEntered = Number(amounts[holder.user_id] ?? 0);
    setBusyId(holder.user_id);
    setError("");
    setNotice("");
    try {
      await codApi.submit({ deliveryUserId: holder.user_id, amountMinor: Math.round(rupeesEntered * 100) });
      setNotice(`Recorded ₹${rupeesEntered.toFixed(2)} from ${holder.full_name}.`);
      setAmounts((current) => ({ ...current, [holder.user_id]: "" }));
      load();
    } catch (caught) {
      setError(errorMessage(caught, "The submission could not be recorded."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="oss-container" style={{ display: "grid", gap: 16 }}>
      {error && <p role="alert" className="oss-alert oss-alert-error">{error}</p>}
      {notice && <p role="status" className="oss-alert oss-alert-success">{notice}</p>}
      <section className="oss-card">
        <h2>Cash held by delivery boys</h2>
        {holders === null && <p className="oss-muted">Loading…</p>}
        {holders?.length === 0 && <p className="oss-muted">No cash is held by delivery boys.</p>}
        {holders?.map((holder) => (
          <form key={holder.user_id} onSubmit={(event) => void submit(event, holder)}
            style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "8px 0", borderBottom: "1px solid #e8e4da" }}>
            <span><strong>{holder.full_name}</strong> · holds {rupees(Number(holder.balance_minor))}</span>
            <span style={{ display: "flex", gap: 8 }}>
              <input className="oss-input" type="number" min="0.01" step="0.01" max={Number(holder.balance_minor) / 100} required
                placeholder="Amount received (₹)" value={amounts[holder.user_id] ?? ""}
                onChange={(event) => setAmounts((current) => ({ ...current, [holder.user_id]: event.target.value }))} />
              <button type="submit" className="oss-btn oss-btn-primary" disabled={busyId === holder.user_id}>Record received</button>
            </span>
          </form>
        ))}
      </section>
    </div>
  );
}
