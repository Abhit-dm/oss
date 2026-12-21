import { useEffect, useState, type FormEvent } from "react";
import { errorMessage, rupees } from "../../api/api-client";
import { addressApi, cartsApi, type Address } from "../../api/portal-api";
import { monthlyApi, type MonthlyOrder } from "../../api/monthly-api";
import { Footer } from "../../ui/Footer";
import { Header } from "../../ui/Header";
import { StateMessage } from "../../ui/StateMessage";

const todayIso = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

/** Customer's monthly orders: one payment at placement, one delivery per scheduled date. */
export function MonthlyOrdersPage() {
  const [orders, setOrders] = useState<MonthlyOrder[] | null>(null);
  const [stores, setStores] = useState<{ business_id: string; business_name: string }[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [businessId, setBusinessId] = useState("");
  const [addressId, setAddressId] = useState("");
  const [startDate, setStartDate] = useState(todayIso());
  const [count, setCount] = useState(4);
  const [interval, setInterval] = useState(7);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function load() {
    monthlyApi.listMine()
      .then((result) => setOrders(result.items))
      .catch((caught) => setError(errorMessage(caught, "Your monthly orders could not be loaded.")));
  }

  useEffect(() => {
    load();
    cartsApi.list().then((result) => setStores(result.items)).catch(() => setStores([]));
    addressApi.list().then((result) => setAddresses(result)).catch(() => setAddresses([]));
  }, []);

  async function place(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await monthlyApi.place({ businessId, addressId, startDate, deliveriesCount: count, intervalDays: interval });
      setNotice(`Monthly order ${result.orderNumber} placed. Pay ${rupees(result.payableMinor)} at the OSS office to confirm it.`);
      load();
    } catch (caught) {
      setError(errorMessage(caught, "The monthly order could not be placed."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Header />
      <main className="oss-container" style={{ display: "grid", gap: 20, padding: "24px 16px" }}>
        <h1>Monthly orders</h1>
        <p className="oss-muted">Your cart from one store repeats on each date you choose. You pay once when you place the order. Put the items in that store's cart first.</p>
        {error && <p role="alert" className="oss-alert oss-alert-error">{error}</p>}
        {notice && <p role="status" className="oss-alert oss-alert-success">{notice}</p>}

        <section className="oss-card">
          <h2>Start a monthly order</h2>
          {stores.length === 0 ? (
            <StateMessage kind="empty" title="Your cart is empty">Add items from a store first, then come back here.</StateMessage>
          ) : (
            <form onSubmit={place} style={{ display: "grid", gap: 10, maxWidth: 460 }}>
              <select className="oss-input" required value={businessId} onChange={(event) => setBusinessId(event.target.value)}>
                <option value="">Choose the store</option>
                {stores.map((store) => <option key={store.business_id} value={store.business_id}>{store.business_name}</option>)}
              </select>
              <select className="oss-input" required value={addressId} onChange={(event) => setAddressId(event.target.value)}>
                <option value="">Choose the delivery address</option>
                {addresses.map((address) => <option key={address.id} value={address.id}>{address.label ?? address.addressLine1}</option>)}
              </select>
              <label>First delivery date <input className="oss-input" type="date" required min={todayIso()} value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label>
              <label>Number of deliveries <input className="oss-input" type="number" min={2} max={60} required value={count} onChange={(event) => setCount(Number(event.target.value))} /></label>
              <label>Days between deliveries <input className="oss-input" type="number" min={1} max={31} required value={interval} onChange={(event) => setInterval(Number(event.target.value))} /></label>
              <button type="submit" className="oss-btn oss-btn-primary" disabled={busy}>Place monthly order</button>
            </form>
          )}
        </section>

        <section className="oss-card">
          <h2>Your monthly orders</h2>
          {orders === null && <p className="oss-muted">Loading…</p>}
          {orders?.length === 0 && <p className="oss-muted">No monthly orders yet.</p>}
          {orders?.map((order) => (
            <div key={order.id} style={{ borderBottom: "1px solid #e8e4da", padding: "12px 0" }}>
              <strong>{order.business_name}</strong> · {order.order_number} · {rupees(Number(order.payable_minor))} in total
              <br />
              <span className="oss-muted">
                {order.payment_status === "paid" ? "Payment received" : "Payment pending at the OSS office"} · {order.status === "completed" ? "Completed" : "Active"}
              </span>
              <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>
                {order.deliveries.map((delivery) => (
                  <li key={delivery.id}>
                    {delivery.scheduled_date} · {delivery.status === "delivered" ? "Delivered" : "Scheduled"}
                    {delivery.moved_count > 0 ? " (moved)" : ""}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      </main>
      <Footer />
    </>
  );
}
