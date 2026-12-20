import { useEffect, useState } from "react";
import { errorMessage } from "../../api/api-client";
import { adminApi, type AdminBusiness, type PendingDeliveryProfile } from "../../api/portal-api";
import { StateMessage } from "../../ui/StateMessage";

const CASH_SUBSCRIPTION_MINOR = 99900;

// Everything waiting for an OSS decision. Business and partner decisions both start here.
export function ApprovalsQueue() {
  return (
    <div className="oss-admin-stack">
      <DeliveryApprovals />
      <BusinessApprovals />
    </div>
  );
}

export function DeliveryApprovals() {
  const [profiles, setProfiles] = useState<PendingDeliveryProfile[] | null>(null);
  const [error, setError] = useState("");

  async function refresh() {
    try {
      setProfiles(await adminApi.pendingDeliveryProfiles("pending"));
    } catch (caught) {
      setError(errorMessage(caught, "Could not load delivery partner applications."));
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function decide(profileId: string, status: "approved" | "rejected") {
    setError("");
    try {
      await adminApi.setDeliveryApproval(profileId, status);
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not record the decision."));
    }
  }

  return (
    <section className="oss-card" aria-labelledby="delivery-apps-title">
      <div className="oss-admin-card-head">
        <h2 id="delivery-apps-title">Delivery partner applications</h2>
        {profiles && <span className="oss-count">{profiles.length} waiting</span>}
      </div>
      {error && <p className="oss-alert oss-alert-error" role="alert">{error}</p>}
      {profiles === null && !error && <p className="oss-muted" role="status">Loading applications…</p>}
      {profiles && !profiles.length && !error && (
        <StateMessage kind="empty" title="No partner applications waiting">New delivery partner profiles appear here for review.</StateMessage>
      )}
      {profiles?.map((profile) => (
        <div key={profile.id} className="oss-admin-row">
          <div>
            <strong>{profile.full_name}</strong>
            <span className="oss-muted"> · {profile.vehicle_type ?? "vehicle not given"} · {profile.phone ?? "no phone"}</span>
          </div>
          <div className="oss-actions">
            <button type="button" className="oss-btn oss-btn-primary" onClick={() => void decide(profile.id, "approved")}>Approve</button>
            <button type="button" className="oss-btn oss-btn-outline" onClick={() => void decide(profile.id, "rejected")}>Reject</button>
          </div>
        </div>
      ))}
    </section>
  );
}

export function BusinessApprovals() {
  const [businesses, setBusinesses] = useState<AdminBusiness[] | null>(null);
  const [receipts, setReceipts] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  async function refresh() {
    try {
      const result = await adminApi.businesses();
      setBusinesses(result.items.filter((business) => business.status === "pending_admin_approval"));
    } catch (caught) {
      setError(errorMessage(caught, "Could not load businesses waiting for approval."));
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function approve(businessId: string) {
    setError("");
    try {
      await adminApi.setBusinessStatus(businessId, "active");
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not approve the business."));
    }
  }

  async function recordCash(businessId: string) {
    const receiptReference = receipts[businessId]?.trim() ?? "";
    if (!receiptReference) {
      setError("Enter the cash receipt number before recording payment.");
      return;
    }
    setError("");
    try {
      await adminApi.recordCashPayment(businessId, { amountMinor: CASH_SUBSCRIPTION_MINOR, receiptReference });
      setReceipts((current) => ({ ...current, [businessId]: "" }));
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not record the cash payment."));
    }
  }

  return (
    <section className="oss-card" aria-labelledby="business-apps-title">
      <div className="oss-admin-card-head">
        <h2 id="business-apps-title">Businesses waiting for approval</h2>
        {businesses && <span className="oss-count">{businesses.length} waiting</span>}
      </div>
      <p className="oss-muted oss-admin-hint">Subscription is ₹999, paid in cash. Record the receipt number, then approve.</p>
      {error && <p className="oss-alert oss-alert-error" role="alert">{error}</p>}
      {businesses === null && !error && <p className="oss-muted" role="status">Loading businesses…</p>}
      {businesses && !businesses.length && !error && (
        <StateMessage kind="empty" title="No businesses waiting">New registrations appear here once the owner submits the registration wizard.</StateMessage>
      )}
      {businesses?.map((business) => (
        <div key={business.id} className="oss-admin-row">
          <div>
            <strong>{business.name}</strong>
            <span className="oss-muted"> · {business.business_kind} · {business.requested_subdomain ?? "no web address"}</span>
          </div>
          <div className="oss-actions">
            <input
              className="oss-input oss-admin-receipt"
              aria-label={`Cash receipt number for ${business.name}`}
              placeholder="Cash receipt no."
              value={receipts[business.id] ?? ""}
              onChange={(event) => setReceipts((current) => ({ ...current, [business.id]: event.target.value }))}
            />
            <button type="button" className="oss-btn oss-btn-outline" onClick={() => void recordCash(business.id)}>Record ₹999 cash</button>
            <button type="button" className="oss-btn oss-btn-primary" onClick={() => void approve(business.id)}>Approve</button>
          </div>
        </div>
      ))}
    </section>
  );
}
