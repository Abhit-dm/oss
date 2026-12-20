import { useEffect, useState, type FormEvent } from "react";
import { Copy, RefreshCw } from "lucide-react";
import { errorMessage } from "../../api/api-client";
import { adminApi, type StaffRow } from "../../api/portal-api";
import { StateMessage } from "../../ui/StateMessage";

export const staffRoles = [
  { key: "oss_employee", label: "Operations" },
  { key: "crm_executive", label: "CRM" },
  { key: "finance_admin", label: "Finance" },
  { key: "super_admin", label: "Super admin" },
] as const;

const roleLabel: Record<string, string> = Object.fromEntries(staffRoles.map((role) => [role.key, role.label]));

// A readable 14-character password with a digit and a symbol. Shown once so the admin can hand it over.
export function generateStaffPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const values = crypto.getRandomValues(new Uint32Array(12));
  const core = Array.from(values, (value) => alphabet[value % alphabet.length]).join("");
  return `${core}@${2 + (values[0] % 7)}`;
}

function formatDate(value: string | null): string {
  return value ? new Date(value).toLocaleDateString("en-IN", { dateStyle: "medium" }) : "Not set";
}

export function StaffAccounts() {
  const [staff, setStaff] = useState<StaffRow[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function refresh() {
    try {
      setStaff((await adminApi.staff()).items);
    } catch (caught) {
      setError(errorMessage(caught, "Could not load staff accounts."));
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function removeAccess(row: StaffRow) {
    if (!window.confirm(`Remove ${row.full_name}'s access? They will be signed out of staff tools and their account is disabled. The record is kept for the audit log.`)) return;
    setError("");
    setNotice("");
    try {
      await adminApi.removeStaffAccess(row.id);
      setNotice(`${row.full_name}'s access has been removed.`);
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not remove access."));
    }
  }

  async function changeRole(row: StaffRow, roleKey: string) {
    setError("");
    setNotice("");
    try {
      await adminApi.changeStaffRole(row.id, roleKey);
      setNotice(`${row.full_name} now has the ${roleLabel[roleKey] ?? roleKey} role.`);
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not change the role."));
    }
  }

  async function toggleStatus(row: StaffRow) {
    const next = row.status === "active" ? "suspended" : "active";
    if (next === "suspended" && !window.confirm(`Suspend ${row.full_name}? They will not be able to sign in.`)) return;
    setError("");
    setNotice("");
    try {
      await adminApi.setUserStatus(row.id, next);
      setNotice(next === "active" ? `${row.full_name} can sign in again.` : `${row.full_name} is suspended.`);
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not change the account status."));
    }
  }

  return (
    <div className="oss-admin-stack">
      <CreateStaffForm onCreated={(message) => { setNotice(message); void refresh(); }} />

      <section className="oss-card" aria-labelledby="staff-list-title">
        <div className="oss-admin-card-head">
          <h2 id="staff-list-title">Staff accounts</h2>
          {staff && <span className="oss-count">{staff.length}</span>}
        </div>
        {notice && <p className="oss-alert oss-alert-success" role="status">{notice}</p>}
        {error && <p className="oss-alert oss-alert-error" role="alert">{error}</p>}
        {staff === null && !error && <p className="oss-muted" role="status">Loading staff accounts…</p>}
        {staff && !staff.length && <StateMessage kind="empty" title="No staff accounts yet">Create the first operations or finance account above.</StateMessage>}
        {staff && staff.length > 0 && (
          <div className="oss-table-wrap">
            <table className="oss-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Mobile</th>
                  <th scope="col">Role</th>
                  <th scope="col">Status</th>
                  <th scope="col">Password set</th>
                  <th scope="col"><span className="oss-sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {staff.map((row) => (
                  <StaffTableRow
                    key={row.id}
                    row={row}
                    onToggleStatus={() => void toggleStatus(row)}
                    onChangeRole={(roleKey) => void changeRole(row, roleKey)}
                    onRemoveAccess={() => void removeAccess(row)}
                    onMessage={setNotice}
                    onError={setError}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function StaffTableRow({
  row,
  onToggleStatus,
  onChangeRole,
  onRemoveAccess,
  onMessage,
  onError,
}: {
  row: StaffRow;
  onToggleStatus: () => void;
  onChangeRole: (roleKey: string) => void;
  onRemoveAccess: () => void;
  onMessage: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [resetting, setResetting] = useState(false);
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    onError("");
    try {
      await adminApi.resetStaffPassword(row.id, password);
      onMessage(`New password saved for ${row.full_name}. Share it with them privately.`);
      setResetting(false);
      setPassword("");
    } catch (caught) {
      onError(errorMessage(caught, "Could not reset the password."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <tr>
        <td><strong>{row.full_name}</strong>{row.email ? <div className="oss-muted">{row.email}</div> : null}</td>
        <td>{row.phone}</td>
        <td>
          <label className="oss-sr-only" htmlFor={`role-${row.id}`}>Role for {row.full_name}</label>
          <select id={`role-${row.id}`} className="oss-input oss-admin-role" value={row.roles[0] ?? "oss_employee"} onChange={(event) => onChangeRole(event.target.value)}>
            {staffRoles.map((role) => <option key={role.key} value={role.key}>{role.label}</option>)}
          </select>
        </td>
        <td><span className={`oss-pill ${row.status === "active" ? "oss-pill-cod" : "oss-pill-danger"}`}>{row.status}</span></td>
        <td>{formatDate(row.password_set_at)}</td>
        <td className="num">
          <div className="oss-actions">
            <button type="button" className="oss-btn oss-btn-outline" aria-expanded={resetting} onClick={() => setResetting((value) => !value)}>
              Set new password
            </button>
            <button type="button" className="oss-btn oss-btn-ghost" onClick={onToggleStatus}>
              {row.status === "active" ? "Suspend" : "Reactivate"}
            </button>
            <button type="button" className="oss-btn oss-btn-ghost oss-danger-text" onClick={onRemoveAccess}>
              Remove access
            </button>
          </div>
        </td>
      </tr>
      {resetting && (
        <tr>
          <td colSpan={6}>
            <form className="oss-admin-inline" onSubmit={savePassword}>
              <PasswordInput id={`reset-${row.id}`} label={`New password for ${row.full_name}`} value={password} onChange={setPassword} />
              <button type="submit" className="oss-btn oss-btn-primary" disabled={saving || password.length < 10}>
                {saving ? "Saving…" : "Save password"}
              </button>
            </form>
          </td>
        </tr>
      )}
    </>
  );
}

function PasswordInput({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="oss-field oss-admin-password">
      <label htmlFor={id}>{label}</label>
      <div className="oss-admin-password-row">
        <input id={id} className="oss-input" type="text" autoComplete="new-password" minLength={10} maxLength={128} value={value} required
          onChange={(event) => onChange(event.target.value)} />
        <button type="button" className="oss-btn oss-btn-outline" onClick={() => onChange(generateStaffPassword())} aria-label="Generate a password">
          <RefreshCw size={16} aria-hidden="true" /> Generate
        </button>
        <button type="button" className="oss-btn oss-btn-ghost" onClick={() => void copy()} disabled={!value} aria-label="Copy the password">
          <Copy size={16} aria-hidden="true" /> {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <span className="oss-field-hint">At least 10 characters. Use a generated one, or type your own.</span>
    </div>
  );
}

function CreateStaffForm({ onCreated }: { onCreated: (message: string) => void }) {
  const [fullName, setFullName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [roleKey, setRoleKey] = useState<string>("oss_employee");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^[6-9]\d{9}$/.test(mobile)) {
      setError("Enter a valid 10-digit Indian mobile number.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await adminApi.createStaff({
        fullName: fullName.trim(),
        phone: `+91${mobile}`,
        email: email.trim() || null,
        roleKey,
        password,
      });
      onCreated(`${fullName.trim()} can now sign in at /staff-login with the password you set.`);
      setFullName("");
      setMobile("");
      setEmail("");
      setPassword("");
    } catch (caught) {
      setError(errorMessage(caught, "Could not create the staff account."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="oss-card" aria-labelledby="create-staff-title">
      <h2 id="create-staff-title">Add a staff account</h2>
      <p className="oss-muted oss-admin-hint">Staff sign in with their mobile number and this password, at the staff sign-in page. Share the password with them privately.</p>
      <form className="oss-admin-form" onSubmit={submit}>
        <label className="oss-field">
          Full name
          <input className="oss-input" value={fullName} maxLength={160} required onChange={(event) => setFullName(event.target.value)} />
        </label>
        <div className="oss-field">
          <label htmlFor="staff-mobile">Mobile number</label>
          <div className="oss-phone-row">
            <span className="oss-input oss-phone-country" aria-hidden="true">🇮🇳 India (+91)</span>
            <input id="staff-mobile" className="oss-input" type="tel" inputMode="numeric" placeholder="98765 43210" required value={mobile}
              onChange={(event) => setMobile(event.target.value.replace(/\D/g, "").slice(0, 10))} />
          </div>
        </div>
        <label className="oss-field">
          Email <span className="oss-field-hint">(optional)</span>
          <input className="oss-input" type="email" value={email} maxLength={254} onChange={(event) => setEmail(event.target.value)} />
        </label>
        <label className="oss-field">
          Role
          <select className="oss-input" value={roleKey} onChange={(event) => setRoleKey(event.target.value)}>
            {staffRoles.map((role) => <option key={role.key} value={role.key}>{role.label}</option>)}
          </select>
        </label>
        <div className="oss-admin-form-wide">
          <PasswordInput id="staff-password" label="Password" value={password} onChange={setPassword} />
        </div>
        {error && <p className="oss-field-error oss-admin-form-wide" role="alert">{error}</p>}
        <div className="oss-admin-form-wide">
          <button type="submit" className="oss-btn oss-btn-primary" disabled={saving || password.length < 10}>
            {saving ? "Creating…" : "Create staff account"}
          </button>
        </div>
      </form>
    </section>
  );
}
