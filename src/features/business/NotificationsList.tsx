import { useEffect, useState } from "react";
import { apiRequest, errorMessage } from "../../api/api-client";

type Notification = {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
};

/** In-app notifications: new orders for owners, packed orders for delivery boys. */
export function NotificationsList() {
  const [items, setItems] = useState<Notification[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState("");

  function load() {
    apiRequest<{ items: Notification[]; unread: number }>("/notifications")
      .then((result) => {
        setItems(result.items);
        setUnread(result.unread);
      })
      .catch((caught) => setError(errorMessage(caught, "Notifications could not be loaded.")));
  }

  useEffect(() => {
    load();
  }, []);

  async function markAllRead() {
    try {
      await apiRequest("/notifications/read-all", { method: "POST" });
      load();
    } catch (caught) {
      setError(errorMessage(caught, "Could not mark notifications as read."));
    }
  }

  if (error) return <p role="alert" className="oss-alert oss-alert-error">{error}</p>;
  if (!items || items.length === 0) return null;

  return (
    <section className="oss-card" aria-label="Notifications" style={{ marginBottom: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <strong>Notifications{unread > 0 ? ` (${unread} new)` : ""}</strong>
        {unread > 0 && <button type="button" className="oss-btn oss-btn-ghost" onClick={() => void markAllRead()}>Mark all read</button>}
      </div>
      <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>
        {items.slice(0, 8).map((item) => (
          <li key={item.id} className={item.read_at ? "oss-muted" : undefined}>
            <strong>{item.title}</strong>
            {item.body ? ` · ${item.body}` : ""}
            <span className="oss-muted"> · {new Date(item.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
