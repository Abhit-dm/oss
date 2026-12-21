import { useState, type FormEvent } from "react";
import { errorMessage } from "../../api/api-client";
import { adminApi } from "../../api/portal-api";

export type AccountDetails = {
  fullName: string;
  phone: string;
  email: string | null;
  vehicleType?: string | null;
};

type AccountEditorProps = {
  userId: string;
  initial: AccountDetails;
  showVehicle?: boolean;
  onSaved: () => void;
  onCancel: () => void;
};

/** Super admin form that corrects an owner's or delivery partner's details. Saving updates the login number too. */
export function AccountEditor({ userId, initial, showVehicle = false, onSaved, onCancel }: AccountEditorProps) {
  const [form, setForm] = useState({
    fullName: initial.fullName,
    phone: initial.phone,
    email: initial.email ?? "",
    vehicleType: initial.vehicleType ?? "",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await adminApi.updateAccount(userId, {
        fullName: form.fullName.trim(),
        phone: form.phone.trim(),
        email: form.email.trim() || null,
        ...(showVehicle ? { vehicleType: form.vehicleType.trim() || null } : {}),
      });
      onSaved();
    } catch (caught) {
      setError(errorMessage(caught, "The details could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="oss-account-editor" onSubmit={save} aria-label="Edit account details">
      <div className="oss-account-editor-grid">
        <label className="oss-field">
          <span>Full name</span>
          <input className="oss-input" required value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} />
        </label>
        <label className="oss-field">
          <span>Mobile number (login)</span>
          <input className="oss-input" required inputMode="tel" placeholder="+919876543210" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
          <span className="oss-field-hint">International format, starting with +. The owner or partner signs in with this number.</span>
        </label>
        <label className="oss-field">
          <span>Email (optional)</span>
          <input className="oss-input" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
        </label>
        {showVehicle && (
          <label className="oss-field">
            <span>Vehicle</span>
            <input className="oss-input" value={form.vehicleType} onChange={(event) => setForm({ ...form, vehicleType: event.target.value })} />
          </label>
        )}
      </div>
      {error && <p className="oss-alert oss-alert-error" role="alert">{error}</p>}
      <div className="oss-actions">
        <button type="button" className="oss-btn oss-btn-ghost" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className="oss-btn oss-btn-primary" disabled={busy}>{busy ? "Saving…" : "Save details"}</button>
      </div>
    </form>
  );
}
