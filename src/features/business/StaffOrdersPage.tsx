import { useEffect, useState } from "react";
import { apiRequest, errorMessage } from "../../api/api-client";
import { getCurrentUser } from "../../api/auth-api";
import { OrdersPanel } from "./BusinessPanels";
import { BookingsPanel } from "./BookingsPanel";
import { MonthlyOrdersPanel } from "./MonthlyOrdersPanel";

type Membership = { business_id: string; business_name: string };

/**
 * Staff workspace: the businesses the signed-in user works for, with their orders.
 * Not behind the owner's role gate, because staff accounts are ordinary accounts.
 */
export function StaffOrdersPage() {
  const [memberships, setMemberships] = useState<Membership[] | null>(null);
  const [signedIn, setSignedIn] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    getCurrentUser()
      .then(() => apiRequest<{ items: Membership[] }>("/staff/memberships"))
      .then((result) => setMemberships(result.items))
      .catch((caught) => {
        setSignedIn(false);
        setError(errorMessage(caught, "Could not load your businesses."));
      });
  }, []);

  if (!signedIn) {
    return (
      <main className="oss-portal-body">
        <p>Sign in to see the orders of the business you work for.</p>
        <a className="oss-btn oss-btn-primary" href="/login">Sign in</a>
      </main>
    );
  }

  return (
    <main className="oss-portal-body" style={{ display: "grid", gap: 16 }}>
      <h1>Staff orders</h1>
      {error && <p role="alert" className="oss-alert oss-alert-error">{error}</p>}
      {memberships?.length === 0 && <p className="oss-muted">You are not signed in as staff for any business.</p>}
      {memberships?.map((membership) => (
        <section key={membership.business_id} className="oss-card">
          <h2>{membership.business_name}</h2>
          <OrdersPanel businessId={membership.business_id} />
          <BookingsPanel businessId={membership.business_id} />
          <MonthlyOrdersPanel businessId={membership.business_id} />
        </section>
      ))}
    </main>
  );
}
