import { useEffect, useState } from "react";
import { errorMessage, rupees } from "../../api/api-client";
import { orderHistoryApi, type OrderHistoryItem, type OrderLine } from "../../api/portal-api";
import { Footer } from "../../ui/Footer";
import { Header } from "../../ui/Header";
import { StateMessage } from "../../ui/StateMessage";

/** The customer's order history. Each order can be opened to see its items, or bought again in one tap. */
export function OrdersPage() {
  const [orders, setOrders] = useState<OrderHistoryItem[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [lines, setLines] = useState<Record<string, OrderLine[]>>({});
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    orderHistoryApi.list()
      .then((result) => setOrders(result.items))
      .catch((caught) => setError(errorMessage(caught, "Your orders could not be loaded.")));
  }, []);

  async function toggle(orderId: string) {
    if (openId === orderId) return setOpenId(null);
    setOpenId(orderId);
    if (lines[orderId]) return;
    try {
      const detail = await orderHistoryApi.detail(orderId);
      setLines((current) => ({ ...current, [orderId]: detail.items }));
    } catch (caught) {
      setError(errorMessage(caught, "The order items could not be loaded."));
    }
  }

  async function buyAgain(order: OrderHistoryItem) {
    setBusyId(order.id);
    setError("");
    setNotice("");
    try {
      const result = await orderHistoryApi.reorder(order.id);
      const skipped = result.skipped.map((item) => `${item.name} (${item.reason.toLowerCase()})`);
      setNotice(
        `${result.added.length} item(s) added to your ${order.business_name} cart.` +
        (skipped.length ? ` Not added: ${skipped.join(", ")}.` : ""),
      );
    } catch (caught) {
      setError(errorMessage(caught, "Could not add these items again."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <Header />
      <main className="oss-page">
        <div className="oss-container">
          <div className="oss-page-head">
            <div>
              <h1>Your orders</h1>
              <a className="oss-btn oss-btn-outline" href="/monthly-orders">Monthly orders</a>
              <p className="oss-muted" style={{ marginTop: 4, fontSize: "var(--text-small)" }}>
                Open an order to see its items. Buy again adds them to your cart for that store.
              </p>
            </div>
            <a className="oss-btn oss-btn-outline" href="/shop#cart">Go to cart</a>
          </div>
          {error && <p className="oss-alert oss-alert-error" role="alert">{error}</p>}
          {notice && <p className="oss-alert oss-alert-success" role="status">{notice}</p>}
          {orders === null && !error && <p role="status">Loading your orders…</p>}
          {orders?.length === 0 && (
            <StateMessage kind="empty" title="No orders yet">Your orders will appear here once you check out.</StateMessage>
          )}
          {orders && orders.length > 0 && (
            <ul className="oss-role-list" style={{ listStyle: "none", padding: 0, display: "grid", gap: "var(--space-3)" }}>
              {orders.map((order) => (
                <li key={order.id} className="oss-card" style={{ padding: "var(--space-4)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: "var(--space-3)", flexWrap: "wrap" }}>
                    <div>
                      <strong>{order.order_number}</strong>
                      <p className="oss-muted" style={{ fontSize: "var(--text-small)" }}>
                        {order.business_name} · {new Date(order.created_at).toLocaleDateString("en-IN")} · {order.item_count} item(s) · <span style={{ textTransform: "capitalize" }}>{order.status}</span>
                      </p>
                    </div>
                    <strong>{rupees(Number(order.payable_minor))}</strong>
                  </div>
                  <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap", marginTop: "var(--space-2)" }}>
                    <button type="button" className="oss-btn oss-btn-ghost" aria-expanded={openId === order.id} onClick={() => void toggle(order.id)}>
                      {openId === order.id ? "Hide items" : "View items"}
                    </button>
                    <button type="button" className="oss-btn oss-btn-primary" disabled={busyId === order.id} onClick={() => void buyAgain(order)}>
                      {busyId === order.id ? "Adding…" : "Buy again"}
                    </button>
                    <a className="oss-btn oss-btn-outline" href={`/track?order=${order.id}`}>Track</a>
                  </div>
                  {openId === order.id && lines[order.id] && (
                    <ul style={{ marginTop: "var(--space-3)", paddingLeft: 18 }}>
                      {lines[order.id]!.map((line) => (
                        <li key={`${line.product_id}-${line.variant_id ?? ""}`}>
                          {line.product_name} × {line.quantity} · {rupees(Number(line.line_total_minor))}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
