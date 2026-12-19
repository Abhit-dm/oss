import { useEffect, useState, type FormEvent } from "react";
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
      if (caught instanceof ApiError && caught.status === 403) setNeedsRegistration(true);
      else if (caught instanceof ApiError && caught.status === 404) setNeedsRegistration(true);
      else setError(errorMessage(caught, "Could not load your affiliate dashboard."));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  if (dashboard) {
    const referralLink = `${window.location.origin}/register?ref=${dashboard.affiliate.affiliate_code}`;
    return (
      <div className="portal-stack">
        <section className="portal-card">
          <h2>Your referral code</h2>
          <p><strong>{dashboard.affiliate.affiliate_code}</strong> · {dashboard.affiliate.status.replace(/_/g, " ")}</p>
          <p>Share this link: <code>{referralLink}</code></p>
        </section>
        <section className="portal-grid-small">
          <Metric label="Referrals" value={String(dashboard.performance.referral_count)} />
          <Metric label="Approved commission" value={rupees(dashboard.performance.approved_amount)} />
          <Metric label="Payable commission" value={rupees(dashboard.performance.payable_amount)} />
          <Metric label="Paid commission" value={rupees(dashboard.performance.paid_amount)} />
          <Metric label="Reversed commission" value={rupees(dashboard.performance.reversed_amount)} />
        </section>
      </div>
    );
  }

  if (needsRegistration) return <AffiliateSignup onRegistered={() => void load()} user={user} />;
  return error ? <p role="alert" className="portal-error">{error}</p> : <p role="status">Loading…</p>;
}

function AffiliateSignup({ user, onRegistered }: { user: AuthUser; onRegistered: () => void }) {
  const [error, setError] = useState("");

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await affiliateApi.register({
        address: String(form.get("address")) || null,
        referralSource: String(form.get("referralSource")) || null,
        termsAccepted: true,
      });
      onRegistered();
    } catch (caught) {
      setError(errorMessage(caught, "Could not register as an affiliate."));
    }
  }

  return (
    <section className="portal-card">
      <h2>Become an affiliate partner</h2>
      <p>Hi {user.fullName}. Refer businesses to OSS and earn commission on their approved sales.</p>
      {error && <p role="alert" className="portal-error">{error}</p>}
      <form className="portal-form" onSubmit={register}>
        <input name="address" placeholder="Your address" />
        <input name="referralSource" placeholder="How will you promote OSS?" />
        <label className="portal-checkbox"><input type="checkbox" required /> I accept the affiliate terms</label>
        <button type="submit">Register as affiliate</button>
      </form>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <article className="portal-metric">
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}
