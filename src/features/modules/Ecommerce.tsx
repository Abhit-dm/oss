import { useEffect, useState, type FormEvent } from "react";
import { businessApi, orderApi, type OrderSummary, type Product } from "../../api/portal-api";
import { apiRequest, rupees } from "../../api/api-client";
import { getCurrentUser } from "../../api/auth-api";
import { BusinessPicker, Feedback, Field, ModulePage, formatDateTime, rupeesToMinor, useAction, useOwnedBusinesses } from "./moduleKit";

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
      <CouponsPanel />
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

type Coupon = {
  id: string;
  code: string;
  name: string;
  discount_total_minor: number | string;
  customers: number;
  discount_type: "percent" | "fixed";
  discount_value: string | number;
  max_discount_minor: string | number | null;
  minimum_order_minor: string | number;
  expires_at: string | null;
  usage_limit: number | null;
  redemptions: number;
  status: string;
};

/** Discount codes for the owner's shop. The tenant comes from the owner's own account, so nothing to enter. */
function CouponsPanel() {
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loadError, setLoadError] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [discountType, setDiscountType] = useState<"percent" | "fixed">("percent");
  const [value, setValue] = useState("");
  const [maxDiscount, setMaxDiscount] = useState("");
  const [minimumOrder, setMinimumOrder] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [usageLimit, setUsageLimit] = useState("");
  const action = useAction();

  useEffect(() => {
    getCurrentUser()
      .then((result) => {
        const owner = result.user.roles.find((role) => role.key === "business_owner" && role.tenantId);
        setTenantId(owner?.tenantId ?? null);
      })
      .catch(() => setTenantId(null));
  }, []);

  async function stopCoupon(coupon: Coupon) {
    if (!window.confirm(`Stop ${coupon.code}? It stays usable until the end of today, then closes.`)) return;
    void action.run(async () => {
      await apiRequest<void>(`/crm/coupons/${coupon.id}/stop`, { method: "PATCH" });
      if (tenantId) await load(tenantId);
      return `${coupon.code} will close at the end of today.`;
    }, "The coupon could not be stopped.");
  }

  async function load(id: string) {
    try {
      const data = await apiRequest<{ items: Coupon[] }>(`/crm/coupons?tenantId=${id}`);
      setCoupons(data.items);
      setLoadError("");
    } catch (caught) {
      setLoadError(caught instanceof Error ? caught.message : "Coupons could not be loaded.");
    }
  }

  useEffect(() => {
    if (tenantId) void load(tenantId);
  }, [tenantId]);

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      if (!tenantId) throw new Error("Sign in with your business owner account to create coupons.");
      const amount = discountType === "percent" ? Math.round(Number(value)) : rupeesToMinor(value);
      if (!amount || amount <= 0) throw new Error(discountType === "percent" ? "Enter a percentage from 1 to 100." : "Enter the discount amount.");
      if (discountType === "percent" && amount > 100) throw new Error("A percentage discount cannot be more than 100.");
      await apiRequest<{ id: string }>("/crm/coupons", {
        method: "POST",
        body: JSON.stringify({
          tenantId,
          code: code.trim().toUpperCase(),
          name: name.trim(),
          discountType,
          discountValue: amount,
          maxDiscountMinor: discountType === "percent" ? rupeesToMinor(maxDiscount) : null,
          minimumOrderMinor: rupeesToMinor(minimumOrder) ?? 0,
          expiresAt: expiresOn ? new Date(`${expiresOn}T23:59:59+05:30`).toISOString() : null,
          usageLimit: usageLimit ? Math.round(Number(usageLimit)) : null,
        }),
      });
      setCode("");
      setName("");
      setValue("");
      await load(tenantId);
      return `Coupon ${code.trim().toUpperCase()} created. Customers can enter it in their cart.`;
    }, "The coupon could not be created.");
  }

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)", marginTop: "var(--space-5)" }}>
      <h2 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Discount codes</h2>
      <Feedback error={loadError} />
      {coupons.length > 0 && (
        <div className="oss-table-wrap" style={{ marginBottom: "var(--space-5)" }}>
          <table className="oss-table">
            <thead><tr><th>Code</th><th>Offer</th><th>Min. order</th><th>Expires</th><th>Used</th><th>Customers</th><th>Discount given</th><th>Status</th><th /></tr></thead>
            <tbody>
              {coupons.map((coupon) => (
                <tr key={coupon.id}>
                  <td>{coupon.code}</td>
                  <td>{coupon.discount_type === "percent" ? `${coupon.discount_value}% off` : `${rupees(coupon.discount_value)} off`}</td>
                  <td>{rupees(coupon.minimum_order_minor)}</td>
                  <td>{coupon.expires_at ? formatDateTime(coupon.expires_at) : "No end date"}</td>
                  <td>{coupon.redemptions}{coupon.usage_limit ? ` of ${coupon.usage_limit}` : ""}</td>
                  <td>{coupon.customers}</td>
                  <td>{rupees(Number(coupon.discount_total_minor))}</td>
                  <td style={{ textTransform: "capitalize" }}>{coupon.status}</td>
                  <td>{coupon.status === "active" && <button className="oss-btn oss-btn-ghost" type="button" disabled={action.busy} onClick={() => void stopCoupon(coupon)}>Stop</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Feedback error={action.error} notice={action.notice} />
      <form className="oss-form-grid" onSubmit={create}>
        <Field label="Code"><input className="oss-input" required value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} placeholder="e.g. WELCOME10" /></Field>
        <Field label="Name shown to you"><input className="oss-input" required value={name} onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="Discount type">
          <select className="oss-input" value={discountType} onChange={(event) => setDiscountType(event.target.value as "percent" | "fixed")}>
            <option value="percent">Percentage off</option>
            <option value="fixed">Fixed amount off</option>
          </select>
        </Field>
        <Field label={discountType === "percent" ? "Percentage (1–100)" : "Amount off (₹)"}>
          <input className="oss-input" inputMode="decimal" required value={value} onChange={(event) => setValue(event.target.value)} />
        </Field>
        {discountType === "percent" && (
          <Field label="Biggest discount allowed (₹, optional)"><input className="oss-input" inputMode="decimal" value={maxDiscount} onChange={(event) => setMaxDiscount(event.target.value)} /></Field>
        )}
        <Field label="Minimum order (₹)"><input className="oss-input" inputMode="decimal" value={minimumOrder} onChange={(event) => setMinimumOrder(event.target.value)} /></Field>
        <Field label="Valid until (optional)"><input className="oss-input" type="date" value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} /></Field>
        <Field label="Number of uses (optional)"><input className="oss-input" inputMode="numeric" value={usageLimit} onChange={(event) => setUsageLimit(event.target.value)} /></Field>
        <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy || !tenantId} style={{ justifySelf: "start" }}>
          {action.busy ? "Creating…" : "Create discount code"}
        </button>
      </form>
    </section>
  );
}
