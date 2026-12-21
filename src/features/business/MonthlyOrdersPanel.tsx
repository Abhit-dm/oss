import { useEffect, useState } from "react";
import { errorMessage, rupees } from "../../api/api-client";
import { monthlyApi, type DeliveryBoy, type MonthlyDelivery, type MonthlyOrder } from "../../api/monthly-api";

const todayIso = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

/** Owner and staff: each monthly order, its dates, the named delivery boy, moves and deliveries. */
export function MonthlyOrdersPanel({ businessId }: { businessId: string }) {
  const [orders, setOrders] = useState<MonthlyOrder[] | null>(null);
  const [drivers, setDrivers] = useState<DeliveryBoy[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { driver: string; date: string }>>({});

  function load() {
    monthlyApi.listForBusiness(businessId)
      .then((result) => setOrders(result.items))
      .catch((caught) => setError(errorMessage(caught, "Monthly orders could not be loaded.")));
  }

  useEffect(() => {
    load();
    monthlyApi.deliveryBoys(businessId).then((result) => setDrivers(result.items)).catch(() => setDrivers([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId]);

  function draftFor(delivery: MonthlyDelivery) {
    return drafts[delivery.id] ?? { driver: delivery.assigned_delivery_user_id ?? "", date: delivery.scheduled_date };
  }

  function setDraft(delivery: MonthlyDelivery, patch: Partial<{ driver: string; date: string }>) {
    setDrafts((current) => ({ ...current, [delivery.id]: { ...draftFor(delivery), ...patch } }));
  }

  async function run(deliveryId: string, action: () => Promise<unknown>, success: string) {
    setBusyId(deliveryId);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(success);
      load();
    } catch (caught) {
      setError(errorMessage(caught, "That change could not be saved."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="oss-card" style={{ display: "grid", gap: 12 }}>
      <h2>Monthly orders</h2>
      {error && <p role="alert" className="oss-alert oss-alert-error">{error}</p>}
      {notice && <p role="status" className="oss-alert oss-alert-success">{notice}</p>}
      {orders === null && <p className="oss-muted">Loading…</p>}
      {orders?.length === 0 && <p className="oss-muted">No monthly orders yet.</p>}
      {orders?.map((order) => (
        <div key={order.id} style={{ borderBottom: "1px solid #e8e4da", paddingBottom: 12 }}>
          <strong>{order.order_number}</strong> · {rupees(Number(order.payable_minor))} · {order.payment_status === "paid" ? "Paid" : "Waiting for OSS payment"}
          <br />
          <span className="oss-muted">{order.delivery_address}</span>
          {order.deliveries.map((delivery) => {
            const draft = draftFor(delivery);
            const scheduled = delivery.status === "scheduled";
            const busy = busyId === delivery.id;
            return (
              <div key={delivery.id} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginTop: 8 }}>
                <span style={{ minWidth: 150 }}>#{delivery.sequence} · {delivery.scheduled_date}{delivery.status === "delivered" ? " · Delivered" : ""}</span>
                {scheduled && (
                  <>
                    <select className="oss-input" value={draft.driver} onChange={(event) => setDraft(delivery, { driver: event.target.value })}>
                      <option value="">Choose delivery boy</option>
                      {drivers.map((driver) => <option key={driver.user_id} value={driver.user_id}>{driver.full_name}</option>)}
                    </select>
                    <button type="button" className="oss-btn oss-btn-ghost" disabled={busy || !draft.driver}
                      onClick={() => void run(delivery.id, () => monthlyApi.assign(delivery.id, draft.driver), "Delivery boy named for this stop.")}>
                      Name delivery boy
                    </button>
                    <input className="oss-input" type="date" min={todayIso()} value={draft.date} onChange={(event) => setDraft(delivery, { date: event.target.value })} />
                    <button type="button" className="oss-btn oss-btn-ghost" disabled={busy || draft.date === delivery.scheduled_date}
                      onClick={() => void run(delivery.id, () => monthlyApi.move(delivery.id, draft.date), "Delivery date moved.")}>
                      Move date
                    </button>
                    <button type="button" className="oss-btn oss-btn-primary"
                      disabled={busy || !delivery.assigned_delivery_user_id || order.payment_status !== "paid"}
                      title={order.payment_status !== "paid" ? "Waiting for the OSS payment" : !delivery.assigned_delivery_user_id ? "Name a delivery boy first" : ""}
                      onClick={() => void run(delivery.id, () => monthlyApi.delivered(delivery.id), "Marked delivered.")}>
                      Mark delivered
                    </button>
                  </>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </section>
  );
}
