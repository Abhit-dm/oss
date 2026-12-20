import { useEffect, useState, type FormEvent } from "react";
import { apiRequest, rupees } from "../../api/api-client";
import { getCustomerInvoices } from "../../api/auth-api";
import {
  BusinessPicker,
  Feedback,
  Field,
  ModulePage,
  formatDateTime,
  rupeesToMinor,
  useAction,
  useOwnedBusinesses,
} from "./moduleKit";

type Invoice = {
  id: string;
  invoice_number: string;
  source_type?: string;
  grand_total_minor: string | number;
  status?: string;
  invoice_date?: string;
};

type PlatformSummary = {
  subscriptionCollected: { collected: string | number };
  paymentCollected: { collected: string | number };
  platformCommission: { commission: string | number };
  processedRefunds: { refunded: string | number };
};

const sourceLabels: Record<string, string> = {
  order: "Shop order",
  service_booking: "Service booking",
  bus_booking: "Bus booking",
  hotel_reservation: "Hotel reservation",
};

/** Totals as the server computes them: intra-state splits GST into CGST and SGST, inter-state uses IGST. */
export function invoiceTotals(subtotal: number, discount: number, cashback: number, taxPercent: number, interState: boolean, additional: number) {
  const taxable = Math.max(0, subtotal - discount - cashback);
  const gst = Math.round((taxable * taxPercent) / 100);
  const cgst = interState ? 0 : Math.floor(gst / 2);
  const sgst = interState ? 0 : gst - cgst;
  const igst = interState ? gst : 0;
  return { taxable, gst, cgst, sgst, igst, grand: taxable + gst + additional };
}

export function BillingPage() {
  const owned = useOwnedBusinesses();

  if (owned.loading) return <ModulePage title="Billing"><p role="status">Loading…</p></ModulePage>;
  if (!owned.businesses.length) {
    return (
      <ModulePage title="Your invoices" lead="Invoices that businesses have issued to you.">
        <CustomerInvoices />
      </ModulePage>
    );
  }
  return (
    <ModulePage title="Billing" lead="Issue invoices to customers, track what you have billed, and check GST on each one.">
      <BusinessPicker businesses={owned.businesses} value={owned.businessId} onChange={owned.setBusinessId} />
      <BusinessBilling businessId={owned.businessId} />
    </ModulePage>
  );
}

function CustomerInvoices() {
  const [items, setItems] = useState<Invoice[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    getCustomerInvoices()
      .then((data) => setItems(data.items))
      .catch((caught) => setError(caught instanceof Error ? caught.message : "Could not load invoices."));
  }, []);
  return (
    <section className="oss-card" style={{ padding: "var(--space-6)" }}>
      <Feedback error={error} />
      {!items.length && !error && <p className="oss-muted">No invoices yet.</p>}
      {items.length > 0 && (
        <div className="oss-table-wrap">
          <table className="oss-table">
            <thead><tr><th>Invoice</th><th>Date</th><th>Amount</th><th>Status</th></tr></thead>
            <tbody>
              {items.map((invoice) => (
                <tr key={invoice.id}>
                  <td>{invoice.invoice_number}</td>
                  <td>{formatDateTime(invoice.invoice_date)}</td>
                  <td>{rupees(invoice.grand_total_minor)}</td>
                  <td>{invoice.status ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function BusinessBilling({ businessId }: { businessId: string }) {
  const [items, setItems] = useState<Invoice[]>([]);
  const [listError, setListError] = useState("");
  const [summary, setSummary] = useState<PlatformSummary | null>(null);
  const [invoiceNumber, setInvoiceNumber] = useState(() => `INV-${Date.now().toString().slice(-8)}`);
  const [sourceType, setSourceType] = useState("order");
  const [sourceReference, setSourceReference] = useState("");
  const [subtotal, setSubtotal] = useState("");
  const [discount, setDiscount] = useState("0");
  const [cashback, setCashback] = useState("0");
  const [additional, setAdditional] = useState("0");
  const [taxPercent, setTaxPercent] = useState("0");
  const [interState, setInterState] = useState(false);
  const action = useAction();

  const subtotalMinor = rupeesToMinor(subtotal) ?? 0;
  const totals = invoiceTotals(
    subtotalMinor,
    rupeesToMinor(discount) ?? 0,
    rupeesToMinor(cashback) ?? 0,
    Number(taxPercent) || 0,
    interState,
    rupeesToMinor(additional) ?? 0,
  );

  async function load() {
    try {
      const data = await apiRequest<{ items: Invoice[] }>(`/billing/customer-invoices?businessId=${encodeURIComponent(businessId)}`);
      setItems(data.items);
      setListError("");
    } catch (caught) {
      setListError(caught instanceof Error ? caught.message : "Could not load invoices.");
    }
  }

  useEffect(() => {
    void load();
  }, [businessId]);

  useEffect(() => {
    // Only platform staff can read these totals. Other users get a refusal, which is ignored.
    apiRequest<PlatformSummary>("/billing/admin/summary").then(setSummary).catch(() => setSummary(null));
  }, []);

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      if (subtotalMinor <= 0) throw new Error("Enter the amount before GST.");
      await apiRequest<{ id: string }>("/billing/customer-invoices", {
        method: "POST",
        body: JSON.stringify({
          businessId,
          sourceType,
          sourceReference: sourceReference.trim(),
          invoiceNumber: invoiceNumber.trim(),
          subtotalMinor,
          discountMinor: rupeesToMinor(discount) ?? 0,
          cashbackMinor: rupeesToMinor(cashback) ?? 0,
          taxPercent: Number(taxPercent) || 0,
          cgstMinor: totals.cgst,
          sgstMinor: totals.sgst,
          igstMinor: totals.igst,
          additionalChargesMinor: rupeesToMinor(additional) ?? 0,
          grandTotalMinor: totals.grand,
        }),
      });
      setSubtotal("");
      setSourceReference("");
      setInvoiceNumber(`INV-${Date.now().toString().slice(-8)}`);
      await load();
      return `Invoice ${invoiceNumber} issued.`;
    }, "The invoice could not be issued.");
  }

  return (
    <>
      <Feedback error={action.error || listError} notice={action.notice} />
      {summary && (
        <section className="oss-kpis" aria-label="Platform totals" style={{ marginBottom: "var(--space-6)" }}>
          <div className="oss-kpi"><span>Subscriptions collected</span><strong>{rupees(summary.subscriptionCollected.collected)}</strong></div>
          <div className="oss-kpi"><span>Payments collected</span><strong>{rupees(summary.paymentCollected.collected)}</strong></div>
          <div className="oss-kpi"><span>Platform commission</span><strong>{rupees(summary.platformCommission.commission)}</strong></div>
          <div className="oss-kpi"><span>Refunds processed</span><strong>{rupees(summary.processedRefunds.refunded)}</strong></div>
        </section>
      )}
      <div className="oss-admin-two" style={{ alignItems: "start" }}>
        <section className="oss-card" style={{ padding: "var(--space-6)" }}>
          <h2 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Issue an invoice</h2>
          <form className="oss-form-grid" onSubmit={create}>
            <Field label="Invoice number"><input className="oss-input" required value={invoiceNumber} onChange={(event) => setInvoiceNumber(event.target.value)} /></Field>
            <Field label="Billed for">
              <select className="oss-input" value={sourceType} onChange={(event) => setSourceType(event.target.value)}>
                {Object.entries(sourceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>
            <Field label="Order or booking reference"><input className="oss-input" required value={sourceReference} onChange={(event) => setSourceReference(event.target.value)} /></Field>
            <Field label="Amount before GST (₹)"><input className="oss-input" inputMode="decimal" required value={subtotal} onChange={(event) => setSubtotal(event.target.value)} /></Field>
            <Field label="Discount (₹)"><input className="oss-input" inputMode="decimal" value={discount} onChange={(event) => setDiscount(event.target.value)} /></Field>
            <Field label="Cashback used (₹)"><input className="oss-input" inputMode="decimal" value={cashback} onChange={(event) => setCashback(event.target.value)} /></Field>
            <Field label="GST rate (%)">
              <select className="oss-input" value={taxPercent} onChange={(event) => setTaxPercent(event.target.value)}>
                {["0", "5", "12", "18", "28"].map((rate) => <option key={rate} value={rate}>{rate}%</option>)}
              </select>
            </Field>
            <Field label="Supply">
              <select className="oss-input" value={interState ? "inter" : "intra"} onChange={(event) => setInterState(event.target.value === "inter")}>
                <option value="intra">Within my state (CGST + SGST)</option>
                <option value="inter">To another state (IGST)</option>
              </select>
            </Field>
            <Field label="Other charges (₹)"><input className="oss-input" inputMode="decimal" value={additional} onChange={(event) => setAdditional(event.target.value)} /></Field>
            <div className="oss-card" style={{ gridColumn: "1 / -1", padding: "var(--space-4)", background: "var(--color-surface-muted)" }} aria-live="polite">
              <p>Taxable value {rupees(totals.taxable)} · CGST {rupees(totals.cgst)} · SGST {rupees(totals.sgst)} · IGST {rupees(totals.igst)}</p>
              <p><strong>Total {rupees(totals.grand)}</strong></p>
            </div>
            <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy} style={{ justifySelf: "start" }}>
              {action.busy ? "Issuing…" : "Issue invoice"}
            </button>
          </form>
        </section>
        <section className="oss-card" style={{ padding: "var(--space-6)" }}>
          <h2 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Invoices</h2>
          {!items.length && <p className="oss-muted">No invoices issued from this business yet.</p>}
          {items.length > 0 && (
            <div className="oss-table-wrap">
              <table className="oss-table">
                <thead><tr><th>Number</th><th>For</th><th>Total</th></tr></thead>
                <tbody>
                  {items.map((invoice) => (
                    <tr key={invoice.id}>
                      <td>{invoice.invoice_number}</td>
                      <td>{sourceLabels[invoice.source_type ?? ""] ?? invoice.source_type ?? "—"}</td>
                      <td>{rupees(invoice.grand_total_minor)}</td>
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

