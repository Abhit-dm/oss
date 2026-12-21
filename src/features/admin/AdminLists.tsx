import { useEffect, useMemo, useState } from "react";
import { errorMessage, rupees } from "../../api/api-client";
import { adminApi, type AdminOrderRow, type AffiliateRow, type CustomerRow } from "../../api/portal-api";
import { StateMessage } from "../../ui/StateMessage";
import { DonutChart } from "../../ui/charts/Charts";

function formatDate(value: string | null): string {
  return value ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—";
}

function labelFor(value: string): string {
  return value.replace(/_/g, " ");
}

export function CustomersTable() {
  const [customers, setCustomers] = useState<CustomerRow[] | null>(null);
  const [search, setSearch] = useState("");
  const [applied, setApplied] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    adminApi.customers(applied)
      .then((result) => setCustomers(result.items))
      .catch((caught) => setError(errorMessage(caught, "Could not load customers.")));
  }, [applied]);

  return (
    <section className="oss-card" aria-labelledby="customers-title">
      <div className="oss-admin-card-head">
        <h2 id="customers-title">Customers</h2>
        <form className="oss-admin-search" role="search" onSubmit={(event) => { event.preventDefault(); setApplied(search.trim()); }}>
          <label className="oss-sr-only" htmlFor="customer-search">Search customers</label>
          <input id="customer-search" className="oss-input" type="search" placeholder="Search by name or mobile" value={search}
            onChange={(event) => setSearch(event.target.value)} />
        </form>
      </div>
      {error && <p className="oss-alert oss-alert-error" role="alert">{error}</p>}
      {customers === null && !error && <p className="oss-muted" role="status">Loading customers…</p>}
      {customers && !customers.length && <StateMessage kind="empty" title="No customers found">{applied ? "Try another name or mobile number." : "Customers appear here after they sign up."}</StateMessage>}
      {customers && customers.length > 0 && (
        <div className="oss-table-wrap">
          <table className="oss-table">
            <thead>
              <tr><th scope="col">Customer</th><th scope="col">Mobile</th><th scope="col" className="num">Orders</th><th scope="col">Last order</th><th scope="col">Status</th></tr>
            </thead>
            <tbody>
              {customers.map((customer) => (
                <tr key={customer.id}>
                  <td><strong>{customer.full_name}</strong>{customer.email ? <div className="oss-muted">{customer.email}</div> : null}</td>
                  <td>{customer.phone}</td>
                  <td className="num">{customer.orders}</td>
                  <td>{formatDate(customer.last_order_at)}</td>
                  <td>{labelFor(customer.status)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function OrdersTable() {
  const [orders, setOrders] = useState<AdminOrderRow[] | null>(null);
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");

  useEffect(() => {
    adminApi.orders()
      .then((result) => setOrders(result.items))
      .catch((caught) => setError(errorMessage(caught, "Could not load orders.")));
  }, []);

  const statuses = useMemo(() => Array.from(new Set((orders ?? []).map((order) => order.status))).sort(), [orders]);
  const visible = useMemo(() => (orders ?? []).filter((order) => filter === "all" || order.status === filter), [orders, filter]);

  return (
    <section className="oss-card" aria-labelledby="orders-title">
      <div className="oss-admin-card-head">
        <h2 id="orders-title">Orders</h2>
        {statuses.length > 0 && (
          <label className="oss-admin-search">
            <span className="oss-sr-only">Filter orders by status</span>
            <select className="oss-input" value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option value="all">All statuses</option>
              {statuses.map((status) => <option key={status} value={status}>{labelFor(status)}</option>)}
            </select>
          </label>
        )}
      </div>
      {orders && orders.length > 0 && (
        <div className="oss-chart-card" style={{ marginBottom: "var(--space-4)" }}>
          <DonutChart
            label="Orders by status"
            segments={statuses.map((status) => ({ label: labelFor(status), value: orders.filter((order) => order.status === status).length }))}
          />
        </div>
      )}
      {error && <p className="oss-alert oss-alert-error" role="alert">{error}</p>}
      {orders === null && !error && <p className="oss-muted" role="status">Loading orders…</p>}
      {orders && !orders.length && <StateMessage kind="empty" title="No orders yet">Orders from customers appear here, newest first.</StateMessage>}
      {orders && orders.length > 0 && (
        <div className="oss-table-wrap">
          <table className="oss-table">
            <thead>
              <tr><th scope="col">Order</th><th scope="col">Business</th><th scope="col">Customer</th><th scope="col" className="num">Amount</th><th scope="col">Payment</th><th scope="col">Status</th></tr>
            </thead>
            <tbody>
              {visible.map((order) => (
                <tr key={order.id}>
                  <td><strong>{order.order_number}</strong><div className="oss-muted">{formatDate(order.created_at)}</div></td>
                  <td>{order.business_name}</td>
                  <td>{order.customer_name}<div className="oss-muted">{order.customer_phone}</div></td>
                  <td className="num">{rupees(order.payable_minor)}</td>
                  <td>{labelFor(order.payment_status)}</td>
                  <td>{labelFor(order.status)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function AffiliatesTable({ canManage }: { canManage: boolean }) {
  const [affiliates, setAffiliates] = useState<AffiliateRow[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function refresh() {
    try {
      setAffiliates((await adminApi.affiliates()).items);
    } catch (caught) {
      setError(errorMessage(caught, "Could not load affiliate partners."));
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function setStatus(row: AffiliateRow, status: "active" | "suspended") {
    setError("");
    setNotice("");
    try {
      await adminApi.setAffiliateStatus(row.id, status);
      setNotice(`${row.full_name} is now ${status}.`);
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not change the partner's status."));
    }
  }

  return (
    <section className="oss-card" aria-labelledby="affiliates-title">
      <div className="oss-admin-card-head">
        <h2 id="affiliates-title">Affiliate partners</h2>
        {affiliates && <span className="oss-count">{affiliates.length}</span>}
      </div>
      {notice && <p className="oss-alert oss-alert-success" role="status">{notice}</p>}
      {error && <p className="oss-alert oss-alert-error" role="alert">{error}</p>}
      {affiliates === null && !error && <p className="oss-muted" role="status">Loading affiliate partners…</p>}
      {affiliates && !affiliates.length && <StateMessage kind="empty" title="No affiliate partners yet">Partners appear here after they register from the affiliate page.</StateMessage>}
      {affiliates && affiliates.length > 0 && (
        <div className="oss-table-wrap">
          <table className="oss-table">
            <thead>
              <tr><th scope="col">Partner</th><th scope="col">Code</th><th scope="col" className="num">Referrals</th><th scope="col" className="num">Commission</th><th scope="col">Status</th>{canManage && <th scope="col"><span className="oss-sr-only">Actions</span></th>}</tr>
            </thead>
            <tbody>
              {affiliates.map((row) => (
                <tr key={row.id}>
                  <td><strong>{row.full_name}</strong><div className="oss-muted">{row.phone}</div></td>
                  <td>{row.affiliate_code}</td>
                  <td className="num">{row.referrals}</td>
                  <td className="num">{rupees(row.commission_minor)}</td>
                  <td>{labelFor(row.status)}</td>
                  {canManage && (
                    <td className="num">
                      {row.status === "active" ? (
                        <button type="button" className="oss-btn oss-btn-ghost" onClick={() => void setStatus(row, "suspended")}>Suspend</button>
                      ) : (
                        <button type="button" className="oss-btn oss-btn-primary" onClick={() => void setStatus(row, "active")}>Approve</button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
