import { useEffect, useState } from "react";
import { errorMessage, rupees } from "../../api/api-client";
import { payoutApi, type OwnerPayout } from "../../api/payout-api";

/** What OSS owes the business. Pending amounts are paid on settlement day by bank transfer. */
export function PayoutsPanel({ businessId }: { businessId: string }) {
  const [data, setData] = useState<{ pendingMinor: number; paidMinor: number; items: OwnerPayout[] } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    payoutApi.forBusiness(businessId)
      .then(setData)
      .catch((caught) => setError(errorMessage(caught, "Payouts could not be loaded.")));
  }, [businessId]);

  return (
    <section className="oss-card" style={{ display: "grid", gap: 12 }}>
      <h2>Payouts</h2>
      <p className="oss-muted">Cash-on-delivery and monthly sales, less the platform fee. OSS transfers these to your bank account on settlement day.</p>
      {error && <p role="alert" className="oss-alert oss-alert-error">{error}</p>}
      {data && (
        <>
          <p>
            <strong>{rupees(data.pendingMinor)}</strong> waiting for settlement · <strong>{rupees(data.paidMinor)}</strong> already paid
          </p>
          {data.items.length === 0 && <p className="oss-muted">No payouts yet.</p>}
          {data.items.map((item) => (
            <div key={item.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, borderBottom: "1px solid #e8e4da", padding: "6px 0" }}>
              <span>{item.source_type === "order" ? "Order sale" : "Monthly delivery"} · {item.status === "paid" ? `Paid ${item.settlement_reference ? `(ref ${item.settlement_reference})` : ""}` : "Pending"}</span>
              <strong>{rupees(Number(item.amount_minor))}</strong>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
