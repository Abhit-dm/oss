import { useEffect, useState } from "react";
import { errorMessage } from "../../api/api-client";
import { adminApi, type AuditLogRow, type SupportTicketRow, type SystemHealth } from "../../api/portal-api";
import { StateMessage } from "../../ui/StateMessage";

function formatTime(value: string): string {
  return new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

export function SupportTickets() {
  const [tickets, setTickets] = useState<SupportTicketRow[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    adminApi.supportTickets()
      .then((result) => setTickets(result.items))
      .catch((caught) => setError(errorMessage(caught, "Could not load support tickets.")));
  }, []);

  return (
    <section className="oss-card" aria-labelledby="support-title">
      <h2 id="support-title">Support tickets</h2>
      {error && <p className="oss-alert oss-alert-error" role="alert">{error}</p>}
      {tickets === null && !error && <p className="oss-muted" role="status">Loading tickets…</p>}
      {tickets && !tickets.length && <StateMessage kind="empty" title="No tickets">Customer and business issues appear here.</StateMessage>}
      {tickets && tickets.length > 0 && (
        <div className="oss-table-wrap">
          <table className="oss-table">
            <thead>
              <tr><th scope="col">Ticket</th><th scope="col">Category</th><th scope="col">Priority</th><th scope="col">Status</th><th scope="col">Opened</th></tr>
            </thead>
            <tbody>
              {tickets.map((ticket) => (
                <tr key={ticket.id}>
                  <td><strong>{ticket.ticket_number}</strong><div className="oss-muted">{ticket.description.slice(0, 90)}</div></td>
                  <td>{ticket.category.replace(/_/g, " ")}</td>
                  <td>{ticket.priority}</td>
                  <td>{ticket.status.replace(/_/g, " ")}</td>
                  <td>{formatTime(ticket.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function AuditLog() {
  const [entries, setEntries] = useState<AuditLogRow[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    adminApi.auditLogs()
      .then((result) => setEntries(result.items))
      .catch((caught) => setError(errorMessage(caught, "Could not load the audit log.")));
  }, []);

  return (
    <section className="oss-card" aria-labelledby="audit-title">
      <h2 id="audit-title">Audit log</h2>
      <p className="oss-muted oss-admin-hint">Every sensitive change, newest first. The latest 200 entries are shown.</p>
      {error && <p className="oss-alert oss-alert-error" role="alert">{error}</p>}
      {entries === null && !error && <p className="oss-muted" role="status">Loading audit log…</p>}
      {entries && !entries.length && <StateMessage kind="empty" title="Nothing recorded yet">Approvals, suspensions and payments will appear here.</StateMessage>}
      {entries && entries.length > 0 && (
        <div className="oss-table-wrap">
          <table className="oss-table">
            <thead>
              <tr><th scope="col">When</th><th scope="col">Action</th><th scope="col">Target</th><th scope="col">Reason</th></tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <td>{formatTime(entry.created_at)}</td>
                  <td>{entry.action.replace(/[._]/g, " ")}</td>
                  <td>{entry.target_type}{entry.target_id ? <span className="oss-muted"> · {entry.target_id.slice(0, 8)}</span> : null}</td>
                  <td>{entry.reason ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function SystemStatus() {
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    adminApi.systemHealth()
      .then(setHealth)
      .catch((caught) => setError(errorMessage(caught, "Could not check the system.")));
  }, []);

  if (error) return <p className="oss-alert oss-alert-error" role="alert">{error}</p>;
  if (!health) return <p className="oss-muted" role="status">Checking the system…</p>;

  return (
    <div className="oss-admin-stack">
      <section className="oss-kpis" aria-label="System status">
        <div className="oss-card oss-kpi"><span>API</span><strong className={health.api === "healthy" ? "oss-ok" : "oss-bad"}>{health.api}</strong></div>
        <div className="oss-card oss-kpi"><span>Database</span><strong className={health.database === "connected" ? "oss-ok" : "oss-bad"}>{health.database}</strong></div>
        <div className="oss-card oss-kpi"><span>Open incidents</span><strong>{health.incidents.length}</strong></div>
      </section>
      <section className="oss-card" aria-labelledby="incidents-title">
        <h2 id="incidents-title">Open incidents</h2>
        {health.incidents.length === 0 && <p className="oss-muted">No open incidents. Checked {formatTime(health.checkedAt)}.</p>}
        <ul className="oss-attention">
          {health.incidents.map((incident, index) => (
            <li key={`${incident.created_at}-${index}`}>
              <span><strong>{incident.title}</strong> · {incident.source} · {incident.severity}{incident.detail ? <span className="oss-muted"> — {incident.detail}</span> : null}</span>
              <span className="oss-muted">{formatTime(incident.created_at)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
