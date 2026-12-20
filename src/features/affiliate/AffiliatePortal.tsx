import { useEffect, useState, type FormEvent } from "react";
import { Copy, Share2 } from "lucide-react";
import { ApiError, errorMessage, rupees } from "../../api/api-client";
import { getAffiliateDashboard, type AuthUser } from "../../api/auth-api";
import { affiliateApi } from "../../api/portal-api";
import { PortalShell } from "../../app/PortalShell";

type Dashboard = {
  affiliate: { id: string; affiliate_code: string; status: string };
  performance: {
    referral_count: number;
    approved_amount: string | number;
    payable_amount: string | number;
    paid_amount: string | number;
    reversed_amount: string | number;
  };
};

export function AffiliatePortalPage() {
  return (
    <PortalShell title="Affiliate partner" allowedRoles={["affiliate_partner", "customer"]}>
      {(user) => <AffiliateDashboard user={user} />}
    </PortalShell>
  );
}

function AffiliateDashboard({ user }: { user: AuthUser }) {
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [needsRegistration, setNeedsRegistration] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    try {
      setDashboard(await getAffiliateDashboard() as Dashboard);
      setNeedsRegistration(false);
    } catch (caught) {
      if (caught instanceof ApiError && (caught.status === 403 || caught.status === 404)) setNeedsRegistration(true);
      else setError(errorMessage(caught, "Could not load your affiliate dashboard."));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  if (dashboard) return <AffiliateOverview dashboard={dashboard} user={user} />;
  if (needsRegistration) return <AffiliateSignup onRegistered={() => void load()} user={user} />;
  return error
    ? <main className="oss-portal-body"><p role="alert" className="oss-field-error">{error}</p></main>
    : <main className="oss-portal-body"><p role="status" className="oss-muted">Loading your affiliate dashboard…</p></main>;
}

function AffiliateOverview({ dashboard, user }: { dashboard: Dashboard; user: AuthUser }) {
  const [copied, setCopied] = useState(false);
  const referralLink = `${window.location.origin}/register?ref=${dashboard.affiliate.affiliate_code}`;
  const statusText = dashboard.affiliate.status.replace(/_/g, " ");

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <main className="oss-portal-body">
      <div className="oss-page-head">
        <div>
          <h1>Hi {user.fullName.split(" ")[0]}, here is your partner dashboard</h1>
          <p className="oss-muted">Share your link. You earn commission on approved sales from the businesses you bring to OSS.</p>
        </div>
        <span className="oss-pill oss-pill-plan">Status: {statusText}</span>
      </div>

      <section className="oss-kpis" aria-label="Commission summary">
        <div className="oss-card oss-kpi"><span>Referrals</span><strong>{dashboard.performance.referral_count}</strong></div>
        <div className="oss-card oss-kpi"><span>Approved commission</span><strong>{rupees(dashboard.performance.approved_amount)}</strong></div>
        <div className="oss-card oss-kpi"><span>Payable now</span><strong>{rupees(dashboard.performance.payable_amount)}</strong></div>
        <div className="oss-card oss-kpi"><span>Paid out</span><strong>{rupees(dashboard.performance.paid_amount)}</strong></div>
        <div className="oss-card oss-kpi"><span>Reversed</span><strong>{rupees(dashboard.performance.reversed_amount)}</strong></div>
      </section>

      <section className="oss-card oss-share" aria-labelledby="share-title">
        <div>
          <h2 id="share-title" className="oss-wizard-title">Your referral link</h2>
          <p className="oss-muted">Your code is <strong>{dashboard.affiliate.affiliate_code}</strong>. Anyone who signs up with this link is linked to you.</p>
        </div>
        <div className="oss-share-row">
          <code className="oss-share-link">{referralLink}</code>
          <button type="button" className="oss-btn oss-btn-primary" onClick={() => void copyLink()}>
            <Copy size={16} aria-hidden="true" /> {copied ? "Copied" : "Copy link"}
          </button>
          <a className="oss-btn oss-btn-outline" href={`https://wa.me/?text=${encodeURIComponent(`Shop and sell locally with OSS: ${referralLink}`)}`} target="_blank" rel="noopener noreferrer">
            <Share2 size={16} aria-hidden="true" /> Share on WhatsApp
          </a>
        </div>
      </section>

      <section className="oss-card" aria-labelledby="how-title">
        <h2 id="how-title" className="oss-wizard-title">How earnings work</h2>
        <ol className="oss-plain-steps">
          <li>A business signs up with your link and completes registration.</li>
          <li>OSS approves the business and its sales are recorded.</li>
          <li>Approved commission becomes payable, and OSS pays it out.</li>
        </ol>
      </section>
    </main>
  );
}

function AffiliateSignup({ user, onRegistered }: { user: AuthUser; onRegistered: () => void }) {
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSubmitting(true);
    setError("");
    try {
      await affiliateApi.register({
        address: String(form.get("address") || "") || null,
        referralSource: String(form.get("referralSource") || "") || null,
        termsAccepted: true,
      });
      onRegistered();
    } catch (caught) {
      setError(errorMessage(caught, "Could not register as an affiliate."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="oss-portal-body">
      <section className="oss-card oss-auth-form" style={{ maxWidth: 560, margin: "0 auto", width: "100%" }} aria-labelledby="affiliate-title">
        <div>
          <h1 id="affiliate-title" className="oss-wizard-title">Become an affiliate partner</h1>
          <p className="oss-muted">Hi {user.fullName}. Refer businesses to OSS and earn commission on their approved sales. Signing up takes one minute.</p>
        </div>
        <form className="oss-wizard-form" onSubmit={register}>
          <label className="oss-field">
            Your address <span className="oss-field-hint">(optional)</span>
            <input className="oss-input" name="address" autoComplete="street-address" />
          </label>
          <label className="oss-field">
            How will you promote OSS? <span className="oss-field-hint">(optional)</span>
            <input className="oss-input" name="referralSource" placeholder="For example, WhatsApp groups, shops I know" />
          </label>
          <label className="oss-check">
            <input type="checkbox" required />
            <span>I accept the affiliate terms.</span>
          </label>
          {error && <p className="oss-field-error" role="alert">{error}</p>}
          <button type="submit" className="oss-btn oss-btn-primary oss-btn-block" disabled={submitting}>
            {submitting ? "Registering…" : "Register as affiliate"}
          </button>
        </form>
      </section>
    </main>
  );
}
