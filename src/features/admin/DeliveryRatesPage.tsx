import { useEffect, useState, type FormEvent } from "react";
import { apiRequest, errorMessage, rupees } from "../../api/api-client";
import { getCurrentUser } from "../../api/auth-api";
import { PortalShell } from "../../app/PortalShell";

type Zone = { id: string; name: string; pin_codes: string[]; base_minor: string | number; per_km_minor: string | number };
type Change = {
  id: string; kind: "zone_rate" | "surcharge"; zone_name: string | null; payload: Record<string, unknown>; status: string; requested_by_name: string | null; created_at: string;
};

export function DeliveryRatesPage() {
  return (
    <PortalShell title="Delivery rates" allowedRoles={["super_admin", "oss_employee"]}>
      {() => <DeliveryRatesWorkspace />}
    </PortalShell>
  );
}

/** Zones and rates for delivery charges. OSS employees propose changes; a super admin approves them. */
function DeliveryRatesWorkspace() {
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [zones, setZones] = useState<Zone[]>([]);
  const [pending, setPending] = useState<Change[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  // Zone form (super admin only).
  const [zoneName, setZoneName] = useState("");
  const [zonePins, setZonePins] = useState("");
  const [zoneBase, setZoneBase] = useState("");
  const [zonePerKm, setZonePerKm] = useState("");

  // Change form (everyone on this page; OSS employees' changes wait for approval).
  const [zoneId, setZoneId] = useState("");
  const [kind, setKind] = useState<"zone_rate" | "surcharge">("zone_rate");
  const [base, setBase] = useState("");
  const [perKm, setPerKm] = useState("");
  const [extra, setExtra] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [reason, setReason] = useState("");

  function load() {
    apiRequest<{ items: Zone[] }>("/admin/delivery/zones")
      .then((result) => setZones(result.items))
      .catch((caught) => setError(errorMessage(caught, "Zones could not be loaded.")));
    apiRequest<{ items: Change[] }>("/admin/delivery/changes?status=pending")
      .then((result) => setPending(result.items))
      .catch(() => setPending([]));
  }

  useEffect(() => {
    getCurrentUser()
      .then((result) => setIsSuperAdmin(result.user.roles.some((role) => role.key === "super_admin")))
      .catch(() => setIsSuperAdmin(false));
    load();
  }, []);

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(success);
      load();
    } catch (caught) {
      setError(errorMessage(caught, "The change could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  function createZone(event: FormEvent) {
    event.preventDefault();
    const pinCodes = zonePins.split(/[\s,]+/).map((code) => code.trim()).filter(Boolean);
    void run(() => apiRequest("/admin/delivery/zones", {
      method: "POST",
      body: JSON.stringify({ name: zoneName.trim(), pinCodes, baseMinor: Math.round(Number(zoneBase) * 100), perKmMinor: Math.round(Number(zonePerKm) * 100) }),
    }), "Zone created.");
  }

  function proposeChange(event: FormEvent) {
    event.preventDefault();
    const body: Record<string, unknown> = { kind, zoneId: zoneId || null, reason: reason.trim() || null };
    if (kind === "zone_rate") {
      body.baseMinor = Math.round(Number(base) * 100);
      body.perKmMinor = Math.round(Number(perKm) * 100);
    } else {
      body.extraMinor = Math.round(Number(extra) * 100);
      body.startsAt = new Date(startsAt).toISOString();
      body.endsAt = new Date(endsAt).toISOString();
    }
    void run(() => apiRequest("/admin/delivery/changes", { method: "POST", body: JSON.stringify(body) }),
      isSuperAdmin ? "Change applied." : "Change sent for super admin approval.");
  }

  function decide(changeId: string, decision: "approve" | "reject") {
    void run(() => apiRequest(`/admin/delivery/changes/${changeId}/decision`, { method: "POST", body: JSON.stringify({ decision }) }),
      decision === "approve" ? "Change approved." : "Change rejected.");
  }

  return (
    <div className="oss-container" style={{ display: "grid", gap: 20 }}>
      {error && <p role="alert" className="oss-alert oss-alert-error">{error}</p>}
      {notice && <p role="status" className="oss-alert oss-alert-success">{notice}</p>}

      <section className="oss-card">
        <h2>Zones and standard rates</h2>
        {zones.length === 0 && <p className="oss-muted">No zones yet.</p>}
        {zones.length > 0 && (
          <table className="oss-table">
            <thead><tr><th>Zone</th><th>Pincodes</th><th>Base</th><th>Per km</th></tr></thead>
            <tbody>
              {zones.map((zone) => (
                <tr key={zone.id}>
                  <td>{zone.name}</td>
                  <td>{zone.pin_codes.join(", ")}</td>
                  <td>{rupees(Number(zone.base_minor))}</td>
                  <td>{rupees(Number(zone.per_km_minor))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {isSuperAdmin && (
          <form onSubmit={createZone} style={{ display: "grid", gap: 8, marginTop: 16 }}>
            <strong>Add a zone</strong>
            <input className="oss-input" required placeholder="Zone name" value={zoneName} onChange={(event) => setZoneName(event.target.value)} />
            <input className="oss-input" required placeholder="Pincodes, separated by commas" value={zonePins} onChange={(event) => setZonePins(event.target.value)} />
            <input className="oss-input" required type="number" min="0" step="0.01" placeholder="Base charge (₹)" value={zoneBase} onChange={(event) => setZoneBase(event.target.value)} />
            <input className="oss-input" required type="number" min="0" step="0.01" placeholder="Charge per km (₹)" value={zonePerKm} onChange={(event) => setZonePerKm(event.target.value)} />
            <button type="submit" className="oss-btn oss-btn-primary" disabled={busy}>Add zone</button>
          </form>
        )}
      </section>

      <section className="oss-card">
        <h2>{isSuperAdmin ? "Change a rate" : "Propose a rate change"}</h2>
        <p className="oss-muted">{isSuperAdmin ? "Changes apply at once." : "Your change waits for super admin approval."}</p>
        <form onSubmit={proposeChange} style={{ display: "grid", gap: 8 }}>
          <select className="oss-input" value={kind} onChange={(event) => setKind(event.target.value as "zone_rate" | "surcharge")}>
            <option value="zone_rate">Change a zone's standard rate</option>
            <option value="surcharge">Add a time-limited surcharge (rush, weather, traffic)</option>
          </select>
          <select className="oss-input" required={kind === "zone_rate"} value={zoneId} onChange={(event) => setZoneId(event.target.value)}>
            <option value="">{kind === "surcharge" ? "All zones" : "Choose a zone"}</option>
            {zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}
          </select>
          {kind === "zone_rate" ? (
            <>
              <input className="oss-input" required type="number" min="0" step="0.01" placeholder="New base charge (₹)" value={base} onChange={(event) => setBase(event.target.value)} />
              <input className="oss-input" required type="number" min="0" step="0.01" placeholder="New charge per km (₹)" value={perKm} onChange={(event) => setPerKm(event.target.value)} />
            </>
          ) : (
            <>
              <input className="oss-input" required type="number" min="0" step="0.01" placeholder="Extra charge (₹)" value={extra} onChange={(event) => setExtra(event.target.value)} />
              <label>Starts <input className="oss-input" required type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /></label>
              <label>Ends (the surcharge stops automatically) <input className="oss-input" required type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} /></label>
            </>
          )}
          <input className="oss-input" placeholder="Reason (optional)" value={reason} onChange={(event) => setReason(event.target.value)} />
          <button type="submit" className="oss-btn oss-btn-primary" disabled={busy}>{isSuperAdmin ? "Apply" : "Send for approval"}</button>
        </form>
      </section>

      {isSuperAdmin && (
        <section className="oss-card">
          <h2>Waiting for approval</h2>
          {pending.length === 0 && <p className="oss-muted">Nothing waiting.</p>}
          {pending.map((change) => (
            <div key={change.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: "8px 0", borderBottom: "1px solid #e8e4da" }}>
              <span>
                {change.kind === "zone_rate" ? "Rate change" : "Surcharge"} · {change.zone_name ?? "All zones"} · requested by {change.requested_by_name ?? "OSS employee"}
                <br /><span className="oss-muted">{JSON.stringify(change.payload)}</span>
              </span>
              <span style={{ display: "flex", gap: 8 }}>
                <button type="button" className="oss-btn oss-btn-primary" disabled={busy} onClick={() => decide(change.id, "approve")}>Approve</button>
                <button type="button" className="oss-btn oss-btn-ghost" disabled={busy} onClick={() => decide(change.id, "reject")}>Reject</button>
              </span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
