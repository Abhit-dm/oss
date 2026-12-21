import { useEffect, useState, type FormEvent } from "react";
import { apiRequest, errorMessage } from "../../api/api-client";

type StaffMember = { id: string; phone: string; full_name: string; has_account: boolean };

/** Owner's staff list. Staff sign in with their phone number and see only this business's orders. */
export function StaffPanel({ businessId }: { businessId: string }) {
  const [staff, setStaff] = useState<StaffMember[] | null>(null);
  const [phone, setPhone] = useState("");
  const [fullName, setFullName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function load() {
    apiRequest<{ items: StaffMember[] }>(`/businesses/${businessId}/staff`)
      .then((result) => setStaff(result.items))
      .catch((caught) => setError(errorMessage(caught, "Could not load staff.")));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId]);

  async function addStaff(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/businesses/${businessId}/staff`, {
        method: "POST",
        body: JSON.stringify({ phone: phone.trim(), fullName: fullName.trim() }),
      });
      setPhone("");
      setFullName("");
      load();
    } catch (caught) {
      setError(errorMessage(caught, "The staff member could not be added."));
    } finally {
      setBusy(false);
    }
  }

  async function removeStaff(staffId: string) {
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/businesses/${businessId}/staff/${staffId}/remove`, { method: "POST" });
      load();
    } catch (caught) {
      setError(errorMessage(caught, "The staff member could not be removed."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {error && <p role="alert" className="oss-alert oss-alert-error">{error}</p>}
      <section className="oss-card">
        <h2>Add a staff member</h2>
        <p className="oss-muted">Staff sign in with this phone number and see only your business's orders. They can mark orders packed.</p>
        <form onSubmit={addStaff} style={{ display: "grid", gap: 8, maxWidth: 420 }}>
          <input className="oss-input" required placeholder="Phone number with country code, e.g. +919876543210" value={phone} onChange={(event) => setPhone(event.target.value)} />
          <input className="oss-input" required placeholder="Full name" value={fullName} onChange={(event) => setFullName(event.target.value)} />
          <button type="submit" className="oss-btn oss-btn-primary" disabled={busy}>Add staff</button>
        </form>
      </section>
      <section className="oss-card">
        <h2>Your staff</h2>
        {staff === null && <p className="oss-muted">Loading…</p>}
        {staff?.length === 0 && <p className="oss-muted">No staff yet.</p>}
        {staff?.map((member) => (
          <div key={member.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "8px 0", borderBottom: "1px solid #e8e4da" }}>
            <span>
              {member.full_name} · {member.phone}
              <br /><span className="oss-muted">{member.has_account ? "Has an account" : "Will get access when they sign in with this number"}</span>
            </span>
            <button type="button" className="oss-btn oss-btn-ghost" disabled={busy} onClick={() => void removeStaff(member.id)}>Remove</button>
          </div>
        ))}
      </section>
    </div>
  );
}
