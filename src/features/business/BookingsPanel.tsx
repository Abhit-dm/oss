import { useEffect, useState } from "react";
import { errorMessage, rupees } from "../../api/api-client";
import { apiRequest } from "../../api/api-client";

type Booking = {
  id: string;
  starts_at: string;
  ends_at: string;
  status: "pending" | "confirmed" | "completed" | "cancelled" | "no_show";
  amount_minor: string | number | null;
  service_name: string;
  provider_name: string;
  customer_name: string;
  commission_minor: string | number | null;
};

type CommissionInvoice = {
  invoice_number: string;
  source_type: string;
  base_minor: string | number;
  rate_percent: string | number;
  commission_minor: string | number;
  status: "unpaid" | "paid";
  created_at: string;
};

/** Owner's bookings: confirm a pending booking (this raises the 1% commission invoice), then mark it completed. */
export function BookingsPanel({ businessId }: { businessId: string }) {
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [invoices, setInvoices] = useState<CommissionInvoice[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const [list, commission] = await Promise.all([
      apiRequest<{ items: Booking[] }>(`/businesses/${businessId}/appointments`),
      // Staff cannot see commission invoices; the owner can.
      apiRequest<{ items: CommissionInvoice[] }>(`/businesses/${businessId}/commission-invoices`).catch(() => ({ items: [] as CommissionInvoice[] })),
    ]);
    setBookings(list.items);
    setInvoices(commission.items);
  }

  useEffect(() => {
    load().catch((caught: unknown) => setError(errorMessage(caught, "Bookings could not be loaded.")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId]);

  async function act(bookingId: string, action: "confirm" | "complete") {
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/service-appointments/${bookingId}/${action}`, { method: "POST" });
      await load();
    } catch (caught) {
      setError(errorMessage(caught, "The booking could not be updated."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Bookings">
      {error && <p role="alert" className="oss-alert oss-alert-error">{error}</p>}
      {bookings === null && !error && <p className="oss-muted">Loading bookings…</p>}
      {bookings?.length === 0 && <p className="oss-muted">No bookings yet.</p>}
      {bookings && bookings.length > 0 && (
        <div className="oss-table-wrap">
          <table className="oss-table">
            <thead><tr><th>When</th><th>Service</th><th>Customer</th><th>Provider</th><th>Amount</th><th>Status</th><th /></tr></thead>
            <tbody>
              {bookings.map((booking) => (
                <tr key={booking.id}>
                  <td>{new Date(booking.starts_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}</td>
                  <td>{booking.service_name}</td>
                  <td>{booking.customer_name}</td>
                  <td>{booking.provider_name}</td>
                  <td>{booking.amount_minor === null ? "On request" : rupees(Number(booking.amount_minor))}</td>
                  <td style={{ textTransform: "capitalize" }}>{booking.status}</td>
                  <td>
                    {booking.status === "pending" && <button type="button" className="oss-btn oss-btn-primary" disabled={busy} onClick={() => void act(booking.id, "confirm")}>Confirm</button>}
                    {booking.status === "confirmed" && <button type="button" className="oss-btn oss-btn-outline" disabled={busy} onClick={() => void act(booking.id, "complete")}>Mark completed</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 style={{ marginTop: 24 }}>OSS commission invoices</h2>
      {invoices.length === 0 && <p className="oss-muted">Commission is invoiced when you confirm a booking (1% of the booking amount).</p>}
      {invoices.length > 0 && (
        <div className="oss-table-wrap">
          <table className="oss-table">
            <thead><tr><th>Invoice</th><th>Booking amount</th><th>Rate</th><th>Commission due</th><th>Status</th></tr></thead>
            <tbody>
              {invoices.map((invoice) => (
                <tr key={invoice.invoice_number}>
                  <td>{invoice.invoice_number}</td>
                  <td>{rupees(Number(invoice.base_minor))}</td>
                  <td>{Number(invoice.rate_percent)}%</td>
                  <td>{rupees(Number(invoice.commission_minor))}</td>
                  <td style={{ textTransform: "capitalize" }}>{invoice.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
