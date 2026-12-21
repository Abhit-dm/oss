import { useEffect, useState } from "react";
import { errorMessage, rupees } from "../../api/api-client";
import { monthlyApi, type MonthlyOrder } from "../../api/monthly-api";
import { PortalShell } from "../../app/PortalShell";

/** OSS finance: record that a monthly order's payment was collected. Deliveries wait for this. */
export function MonthlyPaymentsPage() {
  return (
    <PortalShell title="Monthly payments" allowedRoles={["super_admin", "finance_admin"]}>
      {() => <MonthlyPaymentsWorkspace />}
    </PortalShell>
  );
}

function MonthlyPaymentsWorkspace() {
  const [orders, setOrders] = useState<Array<MonthlyOrder & { business_name: string }> | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  function load() {
    monthlyApi.adminList()
      .then((result) => setOrders(result.items))
      .catch((caught) => setError(errorMessage(caught, "Monthly orders could not be loaded.")));
  }

  useEffect(load, []);

  async function recordPayment(orderId: string) {
    setBusyId(orderId);
    setError("");
    try {
      await monthlyApi.recordPayment(orderId);
      load();
    } catch (caught) {
      setError(errorMessage(caught, "The payment could not be recorded."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="oss-container" style={{ display: "grid", gap: 16 }}>
      {error && <p role="alert" className="oss-alert oss-alert-error">{error}</p>}
      <section className="oss-card">
        <h2>Monthly orders</h2>
        {orders === null && <p className="oss-muted">Loading…</p>}
        {orders?.length === 0 && <p className="oss-muted">No monthly orders.</p>}
        {orders?.map((order) => (
          <div key={order.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: "8px 0", borderBottom: "1px solid #e8e4da" }}>
            <span>
              {order.order_number} · {order.business_name} · {rupees(Number(order.payable_minor))}
              <br /><span className="oss-muted">{order.payment_status === "paid" ? "Payment recorded" : "Payment not yet recorded"}</span>
            </span>
            {order.payment_status === "pending" && (
              <button type="button" className="oss-btn oss-btn-primary" disabled={busyId === order.id} onClick={() => void recordPayment(order.id)}>
                Record payment received
              </button>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
