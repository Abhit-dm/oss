import { useEffect, useState } from "react";
import { errorMessage } from "../../api/api-client";
import { adminApi, type AdminBusiness, type PendingDeliveryProfile } from "../../api/portal-api";
import { PortalShell } from "../../app/PortalShell";

export function AdminPortalPage() {
  return (
    <PortalShell title="OSS operations" allowedRoles={["super_admin", "oss_employee"]}>
      {() => (
        <div className="portal-stack">
          <DeliveryApprovals />
          <BusinessApprovals />
        </div>
      )}
    </PortalShell>
  );
}

function DeliveryApprovals() {
  const [profiles, setProfiles] = useState<PendingDeliveryProfile[]>([]);
  const [error, setError] = useState("");

  async function refresh() {
    try {
      setProfiles(await adminApi.pendingDeliveryProfiles("pending"));
    } catch (caught) {
      setError(errorMessage(caught, "Could not load delivery applications."));
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function decide(profileId: string, status: "approved" | "rejected") {
    try {
      await adminApi.setDeliveryApproval(profileId, status);
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not record the decision."));
    }
  }

  return (
    <section className="portal-card">
      <h2>Delivery partner applications</h2>
      {error && <p role="alert" className="portal-error">{error}</p>}
      {!profiles.length && !error && <p>No applications waiting for review.</p>}
      {profiles.map((profile) => (
        <div key={profile.id} className="portal-row">
          <span>{profile.full_name} · {profile.vehicle_type ?? "vehicle not given"} · {profile.phone ?? "no phone"}</span>
          <button type="button" onClick={() => void decide(profile.id, "approved")}>Approve</button>
          <button type="button" className="portal-link" onClick={() => void decide(profile.id, "rejected")}>Reject</button>
        </div>
      ))}
    </section>
  );
}

const CASH_SUBSCRIPTION_MINOR = 99900;

function BusinessApprovals() {
  const [businesses, setBusinesses] = useState<AdminBusiness[]>([]);
  const [receipts, setReceipts] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  async function refresh() {
    try {
      setBusinesses((await adminApi.businesses()).items);
    } catch (caught) {
      setError(errorMessage(caught, "Could not load businesses."));
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function setStatus(businessId: string, status: string) {
    try {
      await adminApi.setBusinessStatus(businessId, status);
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not change the business status."));
    }
  }

  async function recordCash(businessId: string) {
    const receiptReference = receipts[businessId]?.trim() ?? "";
    if (!receiptReference) {
      setError("Enter the cash receipt number before recording payment.");
      return;
    }
    try {
      await adminApi.recordCashPayment(businessId, { amountMinor: CASH_SUBSCRIPTION_MINOR, receiptReference });
      setReceipts((current) => ({ ...current, [businessId]: "" }));
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not record the cash payment."));
    }
  }

  return (
    <section className="portal-card">
      <h2>Businesses</h2>
      <p className="portal-muted">Subscription is ₹999, paid in cash. Record the receipt, then approve.</p>
      {error && <p role="alert" className="portal-error">{error}</p>}
      {businesses.map((business) => (
        <div key={business.id} className="portal-row">
          <span>{business.name} · {business.business_kind} · {business.requested_subdomain ?? "no subdomain"}</span>
          <span>{business.status}</span>
          {business.status === "pending_admin_approval" && (
            <span className="portal-row">
              <input
                aria-label={`Cash receipt number for ${business.name}`}
                placeholder="Cash receipt no."
                value={receipts[business.id] ?? ""}
                onChange={(event) => setReceipts((current) => ({ ...current, [business.id]: event.target.value }))}
              />
              <button type="button" onClick={() => void recordCash(business.id)}>Record ₹999 cash</button>
            </span>
          )}
          {business.status !== "active" && (
            <button type="button" onClick={() => void setStatus(business.id, "active")}>Approve</button>
          )}
          {business.status !== "suspended" && (
            <button type="button" className="portal-link" onClick={() => void setStatus(business.id, "suspended")}>Suspend</button>
          )}
        </div>
      ))}
      {!businesses.length && !error && <p>No businesses yet.</p>}
    </section>
  );
}
