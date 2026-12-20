import { useEffect, useState, type ReactNode } from "react";
import { errorMessage } from "../../api/api-client";
import { businessApi, type MyBusiness } from "../../api/portal-api";
import { Header } from "../../ui/Header";

/** Page frame shared by the module screens. Same header and width as the shop. */
export function ModulePage({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  return (
    <>
      <Header />
      <main className="oss-page">
        <div className="oss-container">
          <div className="oss-page-head">
            <div>
              <h1>{title}</h1>
              {lead && <p className="oss-muted" style={{ marginTop: 4 }}>{lead}</p>}
            </div>
          </div>
          {children}
        </div>
      </main>
    </>
  );
}

/** The signed-in owner's businesses. The first one is selected by default. */
export function useOwnedBusinesses() {
  const [businesses, setBusinesses] = useState<MyBusiness[]>([]);
  const [businessId, setBusinessId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    businessApi.mine()
      .then((items) => {
        setBusinesses(items);
        setBusinessId(items[0]?.id ?? "");
      })
      .catch((caught) => setError(errorMessage(caught, "Sign in with a business owner account to use this screen.")))
      .finally(() => setLoading(false));
  }, []);

  return { businesses, businessId, setBusinessId, loading, error };
}

export function BusinessPicker({ businesses, value, onChange }: { businesses: MyBusiness[]; value: string; onChange: (id: string) => void }) {
  if (businesses.length < 2) return null;
  return (
    <label className="oss-field" style={{ maxWidth: 360, marginBottom: "var(--space-4)" }}>
      <span>Business</span>
      <select className="oss-input" value={value} onChange={(event) => onChange(event.target.value)}>
        {businesses.map((business) => <option key={business.id} value={business.id}>{business.name}</option>)}
      </select>
    </label>
  );
}

export function NoBusinessNotice({ error }: { error: string }) {
  return (
    <section className="oss-card" style={{ padding: "var(--space-6)" }}>
      <p>{error || "You need a business on OSS before you can use this screen."}</p>
      <a className="oss-btn oss-btn-primary" href="/register-business" style={{ marginTop: "var(--space-4)" }}>Set up your business</a>
    </section>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="oss-field">
      <span>{label}</span>
      {children}
      {hint && <span className="oss-field-hint">{hint}</span>}
    </label>
  );
}

export function Feedback({ error, notice }: { error?: string; notice?: string }) {
  if (error) return <p className="oss-alert oss-alert-error" role="alert">{error}</p>;
  if (notice) return <p className="oss-alert oss-alert-success" role="status">{notice}</p>;
  return null;
}

/** Runs one screen action at a time and keeps its message. The action returns the success text. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function run(action: () => Promise<string | void>, fallback: string, done?: () => void) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const message = await action();
      if (message) setNotice(message);
      done?.();
    } catch (caught) {
      setError(errorMessage(caught, fallback));
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, notice, run, setError, setNotice };
}

/** Converts a rupee text box value to paise. Returns null when the box is empty or not a valid amount. */
export function rupeesToMinor(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const amount = Number(trimmed);
  if (!Number.isFinite(amount) || amount < 0) return null;
  return Math.round(amount * 100);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

/** Turns a datetime-local box value into an ISO string with an offset, as the API expects. */
export function localToIso(value: string): string {
  return new Date(value).toISOString();
}
