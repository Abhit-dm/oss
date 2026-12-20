import { useEffect, useState, type FormEvent } from "react";
import { apiRequest, rupees } from "../../api/api-client";
import { Feedback, Field, ModulePage, formatDateTime, useAction } from "./moduleKit";

type Profile = { cashback_available: string | number | null; loyalty_points: number | null; tier: string | null };
type Ticket = { id: string; ticket_number: string; category: string; priority: string; status: string; created_at: string };

const categories = ["Order issue", "Refund or cashback", "Delivery", "Bus or hotel booking", "Account", "Other"];

export function CustomerCrmPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loadError, setLoadError] = useState("");
  const [signedOut, setSignedOut] = useState(false);

  async function load() {
    try {
      const [me, list] = await Promise.all([
        apiRequest<Profile | null>("/crm/customer/me"),
        apiRequest<{ items: Ticket[] }>("/crm/tickets"),
      ]);
      setProfile(me);
      setTickets(list.items);
      setLoadError("");
    } catch (caught) {
      const status = (caught as { status?: number }).status;
      if (status === 401) setSignedOut(true);
      setLoadError(caught instanceof Error ? caught.message : "Could not load your account.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  if (signedOut) {
    return (
      <ModulePage title="My rewards and support">
        <section className="oss-card" style={{ padding: "var(--space-6)" }}>
          <p>Sign in to see your rewards and support tickets.</p>
          <a className="oss-btn oss-btn-primary" href="/login" style={{ marginTop: "var(--space-4)" }}>Sign in</a>
        </section>
      </ModulePage>
    );
  }

  return (
    <ModulePage title="My rewards and support" lead="Your cashback, loyalty points and support requests in one place.">
      <Feedback error={loadError} />
      <section className="oss-kpis" aria-label="Rewards" style={{ marginBottom: "var(--space-6)" }}>
        <div className="oss-kpi"><span>Cashback available</span><strong>{rupees(profile?.cashback_available ?? 0)}</strong></div>
        <div className="oss-kpi"><span>Loyalty points</span><strong>{profile?.loyalty_points ?? 0}</strong></div>
        <div className="oss-kpi"><span>Tier</span><strong style={{ textTransform: "capitalize" }}>{profile?.tier ?? "Member"}</strong></div>
      </section>
      <div className="oss-admin-two">
        <NewTicket onCreated={load} />
        <section className="oss-card" style={{ padding: "var(--space-6)" }}>
          <h2 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Your requests</h2>
          {!tickets.length && <p className="oss-muted">No support requests yet.</p>}
          {tickets.length > 0 && (
            <div className="oss-table-wrap">
              <table className="oss-table">
                <thead><tr><th>Ticket</th><th>Topic</th><th>Status</th><th>Raised</th></tr></thead>
                <tbody>
                  {tickets.map((ticket) => (
                    <tr key={ticket.id}>
                      <td>{ticket.ticket_number}</td>
                      <td>{ticket.category}</td>
                      <td style={{ textTransform: "capitalize" }}>{ticket.status.replace(/_/g, " ")}</td>
                      <td>{formatDateTime(ticket.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </ModulePage>
  );
}

function NewTicket({ onCreated }: { onCreated: () => Promise<void> }) {
  const [category, setCategory] = useState(categories[0]!);
  const [priority, setPriority] = useState("normal");
  const [description, setDescription] = useState("");
  const action = useAction();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      await apiRequest<{ id: string }>("/crm/tickets", {
        method: "POST",
        body: JSON.stringify({ category, priority, description: description.trim() }),
      });
      setDescription("");
      await onCreated();
      return "Request sent. We will reply on your order or booking.";
    }, "Your request could not be sent.");
  }

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)" }}>
      <h2 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Ask for help</h2>
      <form className="oss-form-grid" onSubmit={submit}>
        <Field label="Topic">
          <select className="oss-input" value={category} onChange={(event) => setCategory(event.target.value)}>
            {categories.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </Field>
        <Field label="How urgent is it?">
          <select className="oss-input" value={priority} onChange={(event) => setPriority(event.target.value)}>
            <option value="low">Not urgent</option>
            <option value="normal">Normal</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
        </Field>
        <Field label="Tell us what happened"><textarea className="oss-textarea" required rows={4} maxLength={5000} value={description} onChange={(event) => setDescription(event.target.value)} /></Field>
        <Feedback error={action.error} notice={action.notice} />
        <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy} style={{ justifySelf: "start" }}>{action.busy ? "Sending…" : "Send request"}</button>
      </form>
    </section>
  );
}
