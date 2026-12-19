import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, ShieldCheck } from "lucide-react";
import {
  AuthApiError,
  getCurrentUser,
  logout,
  refreshSession,
  startOtp,
  verifyOtp,
  type AuthUser,
} from "./auth-api";

type Props = {
  initialMode?: "login" | "register";
  onAuthenticated?: (user: AuthUser, redirectPath: string) => void;
};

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

function errorText(error: unknown): string {
  if (!(error instanceof AuthApiError)) return "We could not complete that request. Please try again.";
  if (error.code === "INVALID_OTP") return "That code is not correct. Check it and try again.";
  if (error.code === "OTP_EXPIRED") return "That code has expired. Request a new one.";
  if (error.code === "OTP_ALREADY_USED") return "That code was already used. Request a new one.";
  if (error.code === "OTP_ATTEMPTS_EXCEEDED") return "Too many incorrect attempts. Request a new code.";
  if (error.code === "RATE_LIMITED") {
    return error.retryAfterSeconds
      ? `Please wait ${error.retryAfterSeconds} seconds before trying again.`
      : "Too many requests. Please try again later.";
  }
  if (error.code === "AUTHENTICATION_FAILED" || error.code === "UNAUTHENTICATED") {
    return "We could not verify an active account with those details.";
  }
  return error.message;
}

export function OtpForm({ initialMode = "login", onAuthenticated }: Props) {
  const [mode, setMode] = useState(initialMode);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [testCode, setTestCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function begin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const challenge = await startOtp({
        phone,
        purpose: mode,
        ...(mode === "register" ? { registration: { fullName, email: email || null } } : {}),
      });
      setChallengeId(challenge.challengeId);
      setTestCode(challenge.testCode ?? "");
      setCode("");
    } catch (requestError) {
      setError(errorText(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const result = await verifyOtp(challengeId, code);
      if (onAuthenticated) {
        onAuthenticated(result.user, result.redirectPath);
      } else {
        window.location.assign(result.redirectPath);
      }
    } catch (requestError) {
      setError(errorText(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  if (challengeId) {
    return (
      <form className="login-form" onSubmit={verify}>
        <p>Enter the verification code sent to <strong>{phone}</strong>.</p>
        {testCode && <p className="auth-test-code" role="status">Development/test OTP: <code>{testCode}</code></p>}
        <label>
          Verification code
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            value={code}
            onChange={(event) => { setCode(event.target.value.replace(/\D/g, "")); setError(""); }}
            required
          />
        </label>
        {error && <p className="login-error" role="alert">{error}</p>}
        <button className="button-primary full-button" type="submit" disabled={submitting}>
          {submitting ? "Verifying…" : "Verify and continue"} <ArrowRight size={16} />
        </button>
        <button
          className="text-link auth-secondary-action"
          type="button"
          disabled={submitting}
          onClick={() => { setChallengeId(""); setTestCode(""); setCode(""); setError(""); }}
        >
          Change number or request a new code
        </button>
      </form>
    );
  }

  return (
    <>
      <div className="auth-mode-switch" role="group" aria-label="Authentication type">
        <button type="button" className={mode === "login" ? "selected" : ""} onClick={() => { setMode("login"); setError(""); }}>Sign in</button>
        <button type="button" className={mode === "register" ? "selected" : ""} onClick={() => { setMode("register"); setError(""); }}>Create account</button>
      </div>
      <p className="auth-description">
        {mode === "register"
          ? "Create a customer account. Other role accounts require an authorized invitation."
          : "We’ll verify your mobile number with a one-time code."}
      </p>
      <form className="login-form" onSubmit={begin}>
        {mode === "register" && (
          <>
            <label>
              Full name
              <input autoComplete="name" value={fullName} onChange={(event) => { setFullName(event.target.value); setError(""); }} required maxLength={160} />
            </label>
            <label>
              Email address <span className="auth-optional">(optional)</span>
              <input type="email" autoComplete="email" value={email} onChange={(event) => { setEmail(event.target.value); setError(""); }} maxLength={254} />
            </label>
          </>
        )}
        <label>
          Mobile number (international format)
          <input
            type="tel"
            autoComplete="tel"
            placeholder="+14155550123"
            value={phone}
            onChange={(event) => { setPhone(event.target.value); setError(""); }}
            required
            maxLength={40}
          />
        </label>
        {error && <p className="login-error" role="alert">{error}</p>}
        <button className="button-primary full-button" type="submit" disabled={submitting}>
          {submitting ? "Sending code…" : mode === "register" ? "Verify mobile and register" : "Send sign-in code"}
          <ArrowRight size={16} />
        </button>
      </form>
      <p className="auth-safety-note"><ShieldCheck size={14} /> Your code is verified by OSS’s server.</p>
    </>
  );
}

export function AuthExperiencePage({ mode }: { mode: "login" | "register" }) {
  return (
    <main className="auth-page">
      <div className="auth-page-card">
        <a className="auth-brand" href="/">OSS <span>ONE STOP SOLUTIONS</span></a>
        <span className="section-kicker">SECURE ACCOUNT ACCESS</span>
        <h1>{mode === "register" ? "Create your account" : "Welcome back"}</h1>
        <OtpForm initialMode={mode} />
      </div>
    </main>
  );
}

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
