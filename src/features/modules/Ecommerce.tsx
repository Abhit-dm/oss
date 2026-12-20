import { useEffect, useState } from "react";
import { businessApi, orderApi, type OrderSummary, type Product } from "../../api/portal-api";
import { rupees } from "../../api/api-client";
import { BusinessPicker, Feedback, ModulePage, formatDateTime, useOwnedBusinesses } from "./moduleKit";

const orderStatusLabels: Record<string, string> = {
  placed: "Placed",
  accepted: "Accepted",
  packed: "Packed",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

/** Owner view of the shop: stock, products and orders. Products are edited on the business dashboard. */
export function MarketplacePage() {
  const owned = useOwnedBusinesses();

  if (owned.loading) return <ModulePage title="Ecommerce"><p role="status">Loading…</p></ModulePage>;
  if (!owned.businessId) {
    return (
      <ModulePage title="Ecommerce" lead="Your shop's products, stock and orders show here once you have a business.">
        <section className="oss-card" style={{ padding: "var(--space-6)" }}>
          <p>Shop with your neighbourhood stores, or set up your own shop to sell.</p>
          <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap", marginTop: "var(--space-4)" }}>
            <a className="oss-btn oss-btn-primary" href="/shop">Browse the shop</a>
            <a className="oss-btn oss-btn-outline" href="/register-business">Start selling</a>
          </div>
        </section>
      </ModulePage>
    );
  }

  return (
    <ModulePage title="Ecommerce" lead="Stock, products and orders for your shop.">
      <BusinessPicker businesses={owned.businesses} value={owned.businessId} onChange={owned.setBusinessId} />
      <ShopOverview businessId={owned.businessId} />
    </ModulePage>
  );
}

function ShopOverview({ businessId }: { businessId: string }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([businessApi.products(businessId), orderApi.list(businessId)])
      .then(([productList, orderList]) => {
        setProducts(productList.items);
        setOrders(orderList.items);
        setError("");
      })
      .catch((caught) => setError(caught instanceof Error ? caught.message : "Could not load your shop."));
  }, [businessId]);

  const lowStock = products.filter((product) => product.status !== "archived" && Number(product.stock_quantity ?? 0) <= Number(product.low_stock_threshold ?? 0));
  const activeProducts = products.filter((product) => product.status === "active" || product.status === "published");
  const open = orders.filter((order) => !["delivered", "cancelled"].includes(order.status));
  const takings = orders.filter((order) => order.status !== "cancelled").reduce((sum, order) => sum + Number(order.payable_minor), 0);

  return (
    <>
      <Feedback error={error} />
      <section className="oss-kpis" aria-label="Shop totals" style={{ marginBottom: "var(--space-6)" }}>
        <div className="oss-kpi"><span>Products</span><strong>{products.length}</strong><span className="oss-kpi-hint">{activeProducts.length} live</span></div>
        <div className="oss-kpi"><span>Low stock</span><strong>{lowStock.length}</strong></div>
        <div className="oss-kpi"><span>Open orders</span><strong>{open.length}</strong></div>
        <div className="oss-kpi"><span>Sales (excluding cancelled)</span><strong>{rupees(takings)}</strong></div>
      </section>
      <div className="oss-admin-two">
        <section className="oss-card" style={{ padding: "var(--space-6)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: "var(--space-3)", alignItems: "center", marginBottom: "var(--space-4)" }}>
            <h2 style={{ fontSize: "var(--text-h3)" }}>Products and stock</h2>
            <a className="oss-link" href="/business">Edit products</a>
          </div>
          {!products.length && <p className="oss-muted">No products yet. Add them on your business dashboard.</p>}
          {products.length > 0 && (
            <div className="oss-table-wrap">
              <table className="oss-table">
                <thead><tr><th>Product</th><th>Price</th><th>Stock</th><th>Status</th></tr></thead>
                <tbody>
                  {products.map((product) => {
                    const low = Number(product.stock_quantity ?? 0) <= Number(product.low_stock_threshold ?? 0);
                    return (
                      <tr key={product.id}>
                        <td>{product.name}</td>
                        <td>{rupees(product.sale_price_minor ?? product.regular_price_minor)}</td>
                        <td className={low ? "oss-stock-low" : undefined}>{product.stock_quantity ?? 0}{low ? " · low" : ""}</td>
                        <td style={{ textTransform: "capitalize" }}>{product.status}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="oss-card" style={{ padding: "var(--space-6)" }}>
          <h2 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Recent orders</h2>
          {!orders.length && <p className="oss-muted">No orders yet.</p>}
          {orders.length > 0 && (
            <div className="oss-table-wrap">
              <table className="oss-table">
                <thead><tr><th>Order</th><th>Placed</th><th>Total</th><th>Status</th></tr></thead>
                <tbody>
                  {orders.slice(0, 50).map((order) => (
                    <tr key={order.id}>
                      <td>{order.order_number}</td>
                      <td>{formatDateTime(order.created_at)}</td>
                      <td>{rupees(order.payable_minor)}</td>
                      <td>{orderStatusLabels[order.status] ?? order.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
