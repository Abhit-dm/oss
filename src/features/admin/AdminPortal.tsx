import { useEffect, useState } from "react";
import { errorMessage } from "../../api/api-client";
import { adminApi, type AdminBusiness, type PendingDeliveryProfile } from "../../api/portal-api";
import { PortalShell } from "../../app/PortalShell";
import { StateMessage } from "../../ui/StateMessage";

const CASH_SUBSCRIPTION_MINOR = 99900;

const statusPill: Record<string, string> = {
  active: "oss-pill oss-pill-cod",
  pending_admin_approval: "oss-pill oss-pill-plan",
  suspended: "oss-pill",
};

export function AdminPortalPage() {
  return (
    <PortalShell title="OSS operations" allowedRoles={["super_admin", "oss_employee"]}>
      {() => (
        <div className="oss-portal-body">
          <DeliveryApprovals />
          <BusinessApprovals />
        </div>
      )}
    </PortalShell>
  );
}

function DeliveryApprovals() {
  const [profiles, setProfiles] = useState<PendingDeliveryProfile[] | null>(null);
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
      <h2 id="delivery-apps-title" style={{ fontSize: "var(--text-h3)" }}>Delivery partner applications</h2>
      {error && <p className="oss-alert oss-alert-error" role="alert" style={{ marginTop: 12 }}>{error}</p>}
      {profiles === null && !error && <p className="oss-muted" role="status" style={{ marginTop: 12 }}>Loading applications…</p>}
      {profiles && !profiles.length && !error && (
        <div style={{ marginTop: 12 }}>
          <StateMessage kind="empty" title="No applications waiting">New delivery partner profiles appear here for review.</StateMessage>
        </div>
      )}
      {profiles?.map((profile) => (
        <div key={profile.id} className="oss-row">
          <span>
            <strong>{profile.full_name}</strong>
            <span className="oss-muted"> · {profile.vehicle_type ?? "vehicle not given"} · {profile.phone ?? "no phone"}</span>
          </span>
          <div className="oss-actions">
            <button type="button" className="oss-btn oss-btn-primary" onClick={() => void decide(profile.id, "approved")}>Approve</button>
            <button type="button" className="oss-btn oss-btn-outline" onClick={() => void decide(profile.id, "rejected")}>Reject</button>
          </div>
        </div>
      ))}
    </section>
  );
}

function BusinessApprovals() {
  const [businesses, setBusinesses] = useState<AdminBusiness[] | null>(null);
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
    setError("");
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
    <section className="oss-card" aria-labelledby="businesses-title">
      <h2 id="businesses-title" style={{ fontSize: "var(--text-h3)" }}>Businesses</h2>
      <p className="oss-muted" style={{ marginTop: 4, fontSize: "var(--text-small)" }}>
        Subscription is ₹999, paid in cash. Record the receipt, then approve.
      </p>
      {error && <p className="oss-alert oss-alert-error" role="alert" style={{ marginTop: 12 }}>{error}</p>}
      {businesses === null && !error && <p className="oss-muted" role="status" style={{ marginTop: 12 }}>Loading businesses…</p>}
      {businesses && !businesses.length && !error && (
        <div style={{ marginTop: 12 }}>
          <StateMessage kind="empty" title="No businesses yet">Businesses appear here after they submit their registration.</StateMessage>
        </div>
      )}
      {businesses?.map((business) => (
        <div key={business.id} className="oss-row">
          <span>
            <strong>{business.name}</strong>
            <span className="oss-muted"> · {business.business_kind} · {business.requested_subdomain ?? "no subdomain"}</span>
          </span>
          <span className={statusPill[business.status] ?? "oss-pill"}>{business.status.replace(/_/g, " ")}</span>
          <div className="oss-actions">
            {business.status === "pending_admin_approval" && (
              <>
                <input
                  className="oss-input"
                  style={{ maxWidth: 200 }}
                  aria-label={`Cash receipt number for ${business.name}`}
                  placeholder="Cash receipt no."
                  value={receipts[business.id] ?? ""}
                  onChange={(event) => setReceipts((current) => ({ ...current, [business.id]: event.target.value }))}
                />
                <button type="button" className="oss-btn oss-btn-outline" onClick={() => void recordCash(business.id)}>Record ₹999 cash</button>
              </>
            )}
            {business.status !== "active" && (
              <button type="button" className="oss-btn oss-btn-primary" onClick={() => void setStatus(business.id, "active")}>Approve</button>
            )}
            {business.status !== "suspended" && (
              <button type="button" className="oss-btn oss-btn-ghost" onClick={() => void setStatus(business.id, "suspended")}>Suspend</button>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}
