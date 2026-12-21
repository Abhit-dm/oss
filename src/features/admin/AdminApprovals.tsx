import { Fragment, useEffect, useState } from "react";
import { apiRequest, errorMessage } from "../../api/api-client";
import { adminApi, type AdminBusiness, type PendingDeliveryProfile } from "../../api/portal-api";
import { StateMessage } from "../../ui/StateMessage";
import { AccountEditor } from "./AccountEditor";

const CASH_SUBSCRIPTION_MINOR = 99900;

// Everything waiting for an OSS decision. Business and partner decisions both start here.
export function ApprovalsQueue({ canEdit = false }: { canEdit?: boolean }) {
  return (
    <div className="oss-admin-stack">
      <DeliveryApprovals canEdit={canEdit} />
      <BusinessApprovals />
      <ListingApprovals />
    </div>
  );
}

type PendingListings = {
  services: { id: string; name: string; pricing_type: string; duration_minutes: number; business_name: string }[];
  hotels: { id: string; name: string; city: string | null; property_type: string; business_name: string }[];
};

/** Services and hotels that owners have sent in. Customers see them only after approval. */
export function ListingApprovals() {
  const [pending, setPending] = useState<PendingListings>({ services: [], hotels: [] });
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");

  async function load() {
    try {
      setPending(await apiRequest<PendingListings>("/admin/listings/pending"));
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Listings could not be loaded.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function decide(kind: "services" | "hotels", id: string, decision: "approve" | "reject") {
    setBusyId(id);
    setError("");
    try {
      await apiRequest<void>(`/admin/${kind === "services" ? "services" : "hotels"}/${id}/decision`, {
        method: "POST",
        body: JSON.stringify({ decision }),
      });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The decision could not be saved.");
    } finally {
      setBusyId("");
    }
  }

  const total = pending.services.length + pending.hotels.length;
  return (
    <section className="oss-card" aria-labelledby="listing-apps-title">
      <div className="oss-admin-card-head">
        <h2 id="listing-apps-title">Services and hotels</h2>
        <span className="oss-count">{total} waiting</span>
      </div>
      <p className="oss-muted oss-admin-hint">Customers see a listing only after you approve it.</p>
      {error && <p className="oss-alert oss-alert-error" role="alert">{error}</p>}
      {total === 0 && !error && <StateMessage kind="empty" title="No listings waiting">Services and hotels appear here when owners send them in.</StateMessage>}
      {pending.services.map((service) => (
        <div key={service.id} className="oss-admin-row">
          <div>
            <strong>{service.name}</strong>
            <span className="oss-muted"> · Service · {service.business_name} · {service.duration_minutes} min</span>
          </div>
          <div className="oss-actions">
            <button className="oss-btn oss-btn-outline" type="button" disabled={busyId === service.id} onClick={() => void decide("services", service.id, "reject")}>Reject</button>
            <button className="oss-btn oss-btn-primary" type="button" disabled={busyId === service.id} onClick={() => void decide("services", service.id, "approve")}>Approve</button>
          </div>
        </div>
      ))}
      {pending.hotels.map((hotel) => (
        <div key={hotel.id} className="oss-admin-row">
          <div>
            <strong>{hotel.name}</strong>
            <span className="oss-muted"> · Hotel · {hotel.business_name} · {hotel.city ?? "—"} · {hotel.property_type}</span>
          </div>
          <div className="oss-actions">
            <button className="oss-btn oss-btn-outline" type="button" disabled={busyId === hotel.id} onClick={() => void decide("hotels", hotel.id, "reject")}>Reject</button>
            <button className="oss-btn oss-btn-primary" type="button" disabled={busyId === hotel.id} onClick={() => void decide("hotels", hotel.id, "approve")}>Approve</button>
          </div>
        </div>
      ))}
    </section>
  );
}

type DeliveryFilter = "pending" | "approved";

export function DeliveryApprovals({ canEdit = false }: { canEdit?: boolean }) {
  const [filter, setFilter] = useState<DeliveryFilter>("pending");
  const [profiles, setProfiles] = useState<PendingDeliveryProfile[] | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function refresh() {
    try {
      setProfiles(await adminApi.pendingDeliveryProfiles(filter));
      setError("");
    } catch (caught) {
      setError(errorMessage(caught, "Could not load delivery partner applications."));
    }
  }

  useEffect(() => {
    setProfiles(null);
    void refresh();
    // refresh reads the current filter; it changes only when the filter does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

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
        <h2 id="delivery-apps-title">Delivery partners</h2>
        <div className="oss-filter-tabs" role="group" aria-label="Filter delivery partners">
          <button type="button" aria-pressed={filter === "pending"} onClick={() => setFilter("pending")}>Waiting</button>
          <button type="button" aria-pressed={filter === "approved"} onClick={() => setFilter("approved")}>Approved</button>
        </div>
      </div>
      {error && <p className="oss-alert oss-alert-error" role="alert">{error}</p>}
      {profiles === null && !error && <p className="oss-muted" role="status">Loading delivery partners…</p>}
      {profiles && !profiles.length && !error && (
        <StateMessage kind="empty" title={filter === "pending" ? "No partner applications waiting" : "No approved partners yet"}>
          {filter === "pending" ? "New delivery partner profiles appear here for review." : "Approved partners appear here."}
        </StateMessage>
      )}
      {profiles?.map((profile) => (
        <Fragment key={profile.id}>
          <div className="oss-admin-row">
            <div>
              <strong>{profile.full_name}</strong>
              <span className="oss-muted"> · {profile.vehicle_type ?? "vehicle not given"} · {profile.phone ?? "no phone"}</span>
            </div>
            <div className="oss-actions">
              {canEdit && (
                <button type="button" className="oss-btn oss-btn-ghost" onClick={() => setEditingId(editingId === profile.id ? null : profile.id)}>Edit details</button>
              )}
              {filter === "pending" && (
                <>
                  <button type="button" className="oss-btn oss-btn-outline" onClick={() => void decide(profile.id, "rejected")}>Reject</button>
                  <button type="button" className="oss-btn oss-btn-primary" onClick={() => void decide(profile.id, "approved")}>Approve</button>
                </>
              )}
            </div>
          </div>
          {editingId === profile.id && (
            <AccountEditor
              userId={profile.user_id}
              showVehicle
              initial={{ fullName: profile.full_name, phone: profile.phone ?? "", email: null, vehicleType: profile.vehicle_type }}
              onSaved={() => { setEditingId(null); void refresh(); }}
              onCancel={() => setEditingId(null)}
            />
          )}
        </Fragment>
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
            <label className="oss-admin-receipt-field">
              <span>Cash receipt no.</span>
              <input
                className="oss-input oss-admin-receipt"
                placeholder="e.g. RCP-0123"
                value={receipts[business.id] ?? ""}
                onChange={(event) => setReceipts((current) => ({ ...current, [business.id]: event.target.value }))}
              />
            </label>
            <button type="button" className="oss-btn oss-btn-outline" onClick={() => void recordCash(business.id)}>Record ₹999 cash</button>
            <button type="button" className="oss-btn oss-btn-primary" onClick={() => void approve(business.id)}>Approve</button>
          </div>
        </div>
      ))}
    </section>
  );
}
