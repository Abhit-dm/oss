import { useEffect, useState } from "react";
import {
  AuthApiError,
  getCurrentUser,
  logout,
  refreshSession,
  type AuthUser,
} from "../../api/auth-api";

const expectedRoleByPath: Record<string, string[]> = {
  "/admin": ["super_admin"],
  "/employee": ["oss_employee"],
  "/crm": ["crm_executive"],
  "/business": ["business_owner"],
  "/vendor": ["vendor"],
  "/affiliate": ["affiliate_partner"],
  "/marketplace": ["customer"],
  "/transport": ["delivery_boy", "fleet_manager"],
};

export function ProtectedPortal() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [loadError, setLoadError] = useState("");
  const path = window.location.pathname;

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        let current: { user: AuthUser; redirectPath: string };
        try {
          current = await getCurrentUser();
        } catch (firstError) {
          if (!(firstError instanceof AuthApiError) || firstError.status !== 401) throw firstError;
          const renewed = await refreshSession();
          current = { user: renewed.user, redirectPath: renewed.redirectPath };
        }
        if (!active) return;
        const allowedRoles = expectedRoleByPath[path] ?? [];
        if (!current.user.roles.some((role) => allowedRoles.includes(role.key))) {
          setDenied(true);
        } else {
          setUser(current.user);
        }
      } catch {
        if (active) setLoadError("We couldn’t verify your session. Sign in again to continue.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [path]);

  async function signOut() {
    try {
      await logout();
      window.location.assign("/");
    } catch {
      setLoadError("Sign out could not reach the server. Please try again.");
    }
  }

  if (loading) return <main className="auth-page"><p role="status">Checking your OSS session…</p></main>;
  if (loadError) {
    return (
      <main className="auth-page">
        <section className="auth-page-card">
          <span className="section-kicker">SESSION REQUIRED</span>
          <h1>Sign in to continue.</h1>
          <p role="alert">{loadError}</p>
          <a className="button-primary full-button" href={`/login?next=${encodeURIComponent(path)}`}>Go to sign in</a>
        </section>
      </main>
    );
  }
  if (denied) {
    return (
      <main className="auth-page">
        <section className="auth-page-card" aria-labelledby="access-denied-title">
          <span className="section-kicker">ACCESS DENIED</span>
          <h1 id="access-denied-title">This portal isn’t available to your account.</h1>
          <a className="button-primary full-button" href="/">Return to OSS</a>
        </section>
      </main>
    );
  }
  if (!user) return null;

  return (
    <main className="auth-page">
      <section className="auth-page-card portal-card" aria-labelledby="portal-title">
        <div className="portal-topline">
          <a className="auth-brand" href="/">OSS <span>ONE STOP SOLUTIONS</span></a>
          <button className="text-link" onClick={() => void signOut()}>Sign out</button>
        </div>
        <span className="section-kicker">AUTHENTICATED PORTAL</span>
        <h1 id="portal-title">{portalTitle(path)}</h1>
        <p>Signed in as {user.fullName}. Access is verified by the centralized OSS API.</p>
        <div className="portal-permissions">
          <strong>Granted access</strong>
          {user.permissions
            .filter((permission) => permission.tenantId === null || user.roles.some((role) => role.tenantId === permission.tenantId))
            .map((permission) => (
              <span key={`${permission.tenantId ?? "global"}-${permission.key}`}>
                {permission.key.replaceAll(".", " ")}
                {permission.tenantId ? ` · business ${permission.tenantId}` : ""}
              </span>
            ))}
        </div>
        <div className="auth-empty-state">
          <strong>Portal modules are not part of Sprint 2.</strong>
          <p>Authentication and access checks are active. No sample dashboard data or unfinished business actions are shown here.</p>
        </div>
      </section>
    </main>
  );
}

function portalTitle(path: string): string {
  const titles: Record<string, string> = {
    "/admin": "OSS Admin",
    "/employee": "Employee Portal",
    "/crm": "CRM Portal",
    "/business": "Business Owner Portal",
    "/vendor": "Vendor Portal",
    "/affiliate": "Affiliate Portal",
    "/marketplace": "Customer Marketplace",
    "/transport": "Transport Portal",
  };
  return titles[path] ?? "OSS Portal";
}
