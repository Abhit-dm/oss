import { useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Bike, Home, Store, ShoppingBag } from "lucide-react";
import { AuthApiError, loginWithPassword, startOtp, verifyOtp } from "../../api/auth-api";

export type SignUpRole = "customer" | "business_owner" | "delivery_boy";
type AuthMode = "login" | "register";
type Step = "details" | "code";

const roleOptions = [
  {
    key: "customer",
    label: "customer",
    title: "Shop on OSS",
    text: "Order from shops near you. Pay cash when it arrives.",
    icon: ShoppingBag,
  },
  {
    key: "business_owner",
    label: "business owner",
    title: "Sell on OSS",
    text: "Run your shop or service: products, orders and delivery areas.",
    icon: Store,
  },
  {
    key: "delivery_boy",
    label: "delivery partner",
    title: "Deliver with OSS",
    text: "Go online, accept routes and deliver orders near you.",
    icon: Bike,
  },
] as const;

// Only India is offered today. Adding a country here adds it to the selector.
const countries = [{ code: "IN", name: "India", dialCode: "+91", flag: "🇮🇳", digits: 10 }] as const;
const country = countries[0];

const androidApps = [
  { label: "Download the customer app", href: "/downloads/oss-customer.apk" },
  { label: "Download the business owner app", href: "/downloads/oss-business-owner.apk" },
  { label: "Download the delivery partner app", href: "/downloads/oss-delivery-partner.apk" },
] as const;

function phoneInE164(localDigits: string): string {
  return `${country.dialCode}${localDigits}`;
}

function isValidLocalNumber(digits: string): boolean {
  return /^[6-9]\d{9}$/.test(digits);
}

function displayNumber(digits: string): string {
  return `${country.dialCode} ${digits.slice(0, 5)} ${digits.slice(5)}`;
}

function roleFromUrl(): SignUpRole | null {
  const value = new URLSearchParams(window.location.search).get("role");
  return roleOptions.find((option) => option.key === value)?.key ?? null;
}

function errorText(error: unknown): string {
  if (!(error instanceof AuthApiError)) return "We could not complete that request. Please try again.";
  if (error.code === "INVALID_OTP") return "That code is not correct. Check it and try again.";
  if (error.code === "OTP_EXPIRED") return "That code has expired. Request a new one.";
  if (error.code === "OTP_ALREADY_USED") return "That code was already used. Request a new one.";
  if (error.code === "OTP_ATTEMPTS_EXCEEDED") return "Too many incorrect attempts. Request a new code.";
  if (error.code === "OTP_PROVIDER_UNAVAILABLE") return "Mobile sign-in is not open for this number yet. Please try again later.";
  if (error.code === "RATE_LIMITED") {
    return error.retryAfterSeconds
      ? `Please wait ${error.retryAfterSeconds} seconds before trying again.`
      : "Too many requests. Please try again later.";
  }
  if (error.code === "AUTHENTICATION_FAILED" || error.code === "UNAUTHENTICATED") {
    return "We could not find an active account with those details.";
  }
  return error.message;
}

const returnPathKey = "oss.afterAuthPath";

/**
 * A storefront on a business subdomain sends its visitors to /login?next=/cart. The path is kept for after sign-in.
 * Only a path on this same host is accepted, so the parameter cannot send anyone to another site.
 */
function rememberReturnPath(): void {
  const next = new URLSearchParams(window.location.search).get("next");
  if (next && /^\/[A-Za-z0-9/_-]*$/.test(next) && !next.startsWith("//")) {
    window.sessionStorage.setItem(returnPathKey, next);
  }
}

function destinationAfterAuth(redirectPath: string, mode: AuthMode, role: SignUpRole): string {
  // A new business owner goes straight into the registration steps.
  if (mode === "register" && role === "business_owner") return "/register-business";
  const returnPath = window.sessionStorage.getItem(returnPathKey);
  window.sessionStorage.removeItem(returnPathKey);
  return returnPath ?? redirectPath;
}

export function SignInPage({ mode }: { mode: AuthMode }) {
  const role = roleFromUrl();
  rememberReturnPath();
  return (
    <div className="oss-auth-page">
      <AuthTopBar back={role ? { href: `/${mode}`, label: "Back" } : { href: "/", label: "Home" }} />
      <main className="oss-auth-main">
        {role ? <CodeAuth mode={mode} role={role} /> : <RolePicker mode={mode} />}
      </main>
    </div>
  );
}

// The business owner account step shown at the start of registration.
export function BusinessSignUpCard() {
  return <CodeAuth mode="register" role="business_owner" />;
}

export function StaffSignInPage() {
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isValidLocalNumber(mobile)) {
      setError("Enter a valid 10-digit mobile number.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const result = await loginWithPassword(phoneInE164(mobile), password);
      window.location.assign(result.redirectPath);
    } catch (requestError) {
      setError(errorText(requestError));
      setSubmitting(false);
    }
  }

  return (
    <div className="oss-auth-page">
      <AuthTopBar back={{ href: "/login", label: "Back" }} />
      <main className="oss-auth-main">
        <section className="oss-auth-card" aria-labelledby="auth-title">
          <div>
            <h1 id="auth-title">OSS staff sign in</h1>
            <p className="oss-auth-lead">For OSS staff and admins only. Customers, business owners and delivery partners sign in with a one-time code.</p>
          </div>
          <form className="oss-auth-form" onSubmit={signIn}>
            <MobileField value={mobile} onChange={(digits) => { setMobile(digits); setError(""); }} />
            <label className="oss-field" htmlFor="auth-password">
              Password
              <input
                id="auth-password"
                className="oss-input"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => { setPassword(event.target.value); setError(""); }}
                required
                maxLength={128}
              />
            </label>
            {error && <p className="oss-field-error" role="alert">{error}</p>}
            <button className="oss-btn oss-btn-primary oss-btn-block" type="submit" disabled={submitting}>
              {submitting ? "Signing in…" : "Sign in"} <ArrowRight size={16} aria-hidden="true" />
            </button>
          </form>
          <div className="oss-auth-foot">
            <a className="oss-auth-link" href="/login">Not staff? Go to sign in</a>
          </div>
        </section>
      </main>
    </div>
  );
}

function AuthTopBar({ back }: { back: { href: string; label: string } }) {
  return (
    <header className="oss-auth-top">
      <a href={back.href}><ArrowLeft size={18} aria-hidden="true" />{back.label}</a>
      <a href="/" aria-label="Go to the OSS home page"><Home size={18} aria-hidden="true" />OSS home</a>
    </header>
  );
}

function RolePicker({ mode }: { mode: AuthMode }) {
  const isRegister = mode === "register";
  return (
    <section className="oss-auth-card" aria-labelledby="auth-title">
      <div>
        <h1 id="auth-title">{isRegister ? "Create your OSS account" : "Sign in to OSS"}</h1>
        <p className="oss-auth-lead">Choose what you want to do. We send a one-time code to your mobile number. No password needed.</p>
      </div>
      <nav className="oss-role-list" aria-label={isRegister ? "Choose an account type" : "Choose how you sign in"}>
        {roleOptions.map((option) => {
          const Icon = option.icon;
          return (
            <a key={option.key} className="oss-role-card" href={`/${mode}?role=${option.key}`}>
              <span className="oss-role-icon"><Icon size={22} aria-hidden="true" /></span>
              <span>
                <strong>{option.title}</strong>
                <span className="oss-role-text">{option.text}</span>
              </span>
              <ArrowRight size={20} aria-hidden="true" />
            </a>
          );
        })}
      </nav>
      <div className="oss-auth-foot">
        {isRegister
          ? <a className="oss-auth-link" href="/login">Already have an account? Sign in</a>
          : <a className="oss-auth-link" href="/register">New to OSS? Create an account</a>}
        <a className="oss-auth-link" href="/staff-login">OSS staff sign in</a>
      </div>
      <AndroidLinks />
    </section>
  );
}

function CodeAuth({ mode, role }: { mode: AuthMode; role: SignUpRole }) {
  const isRegister = mode === "register";
  const roleLabel = roleOptions.find((option) => option.key === role)?.label ?? "customer";
  const [step, setStep] = useState<Step>("details");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [mobile, setMobile] = useState("");
  const [code, setCode] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [testCode, setTestCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function requestCode() {
    if (!isValidLocalNumber(mobile)) {
      setError("Enter a valid 10-digit mobile number.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const challenge = await startOtp({
        phone: phoneInE164(mobile),
        purpose: mode,
        ...(isRegister
          ? { registration: { fullName: fullName.trim(), email: email.trim() || null, accountType: role } }
          : {}),
      });
      setChallengeId(challenge.challengeId);
      setTestCode(challenge.testCode ?? "");
      setCode("");
      setStep("code");
    } catch (requestError) {
      setError(errorText(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  function submitDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void requestCode();
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const result = await verifyOtp(challengeId, code);
      window.location.assign(destinationAfterAuth(result.redirectPath, mode, role));
    } catch (requestError) {
      setError(errorText(requestError));
      setSubmitting(false);
    }
  }

  if (step === "code") {
    return (
      <section className="oss-auth-card" aria-labelledby="auth-title">
        <div>
          <h1 id="auth-title">Enter your code</h1>
          <p className="oss-auth-lead">We sent a one-time code to {displayNumber(mobile)}.</p>
        </div>
        {testCode && (
          <p className="oss-test-code" role="status">Test mode: use the code <strong>{testCode}</strong></p>
        )}
        <form className="oss-auth-form" onSubmit={verify}>
          <label className="oss-field" htmlFor="auth-code">
            One-time code
            <input
              id="auth-code"
              className="oss-input oss-otp-input"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) => { setCode(event.target.value.replace(/\D/g, "")); setError(""); }}
              required
            />
          </label>
          {error && <p className="oss-field-error" role="alert">{error}</p>}
          <button className="oss-btn oss-btn-primary oss-btn-block" type="submit" disabled={submitting}>
            {submitting ? "Checking…" : isRegister ? "Create account" : "Sign in"}
          </button>
        </form>
        <div className="oss-auth-foot">
          <button type="button" className="oss-auth-link" disabled={submitting} onClick={() => void requestCode()}>
            Resend code
          </button>
          <button type="button" className="oss-auth-link" disabled={submitting} onClick={() => { setStep("details"); setError(""); }}>
            Change mobile number
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="oss-auth-card" aria-labelledby="auth-title">
      <div>
        <h1 id="auth-title">{isRegister ? `Create your ${roleLabel} account` : `Sign in as a ${roleLabel}`}</h1>
        <p className="oss-auth-lead">
          {isRegister
            ? "Enter your details. We verify your mobile number with a one-time code."
            : "Enter your mobile number. We send you a one-time code."}
        </p>
      </div>
      <form className="oss-auth-form" onSubmit={submitDetails}>
        {isRegister && (
          <>
            <label className="oss-field" htmlFor="auth-name">
              Full name
              <input id="auth-name" className="oss-input" autoComplete="name" value={fullName} maxLength={160} required
                onChange={(event) => { setFullName(event.target.value); setError(""); }} />
            </label>
            <label className="oss-field" htmlFor="auth-email">
              Email <span className="oss-field-hint">(optional)</span>
              <input id="auth-email" className="oss-input" type="email" autoComplete="email" value={email} maxLength={254}
                onChange={(event) => { setEmail(event.target.value); setError(""); }} />
            </label>
          </>
        )}
        <MobileField value={mobile} onChange={(digits) => { setMobile(digits); setError(""); }} />
        {error && <p className="oss-field-error" role="alert">{error}</p>}
        <button className="oss-btn oss-btn-primary oss-btn-block" type="submit" disabled={submitting}>
          {submitting ? "Sending code…" : "Send code"} <ArrowRight size={16} aria-hidden="true" />
        </button>
      </form>
      <div className="oss-auth-foot">
        {isRegister
          ? <a className="oss-auth-link" href={`/login?role=${role}`}>Already registered? Sign in</a>
          : <a className="oss-auth-link" href={`/register?role=${role}`}>New here? Create an account</a>}
      </div>
    </section>
  );
}

function MobileField({ value, onChange }: { value: string; onChange: (digits: string) => void }) {
  return (
    <div className="oss-field">
      <label htmlFor="auth-mobile">Mobile number</label>
      <div className="oss-phone-row">
        <select id="auth-country" className="oss-input oss-phone-country" aria-label="Country code" defaultValue={country.code}>
          {countries.map((item) => (
            <option key={item.code} value={item.code}>{item.flag} {item.name} ({item.dialCode})</option>
          ))}
        </select>
        <input
          id="auth-mobile"
          className="oss-input"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder="98765 43210"
          value={value}
          required
          onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, country.digits))}
        />
      </div>
      <span className="oss-field-hint">Enter the 10 digits after {country.dialCode}.</span>
    </div>
  );
}

function AndroidLinks() {
  return (
    <div className="oss-app-links" aria-label="Android apps">
      <p className="oss-field-hint">Prefer the Android app?</p>
      {androidApps.map((app) => (
        <a key={app.href} className="oss-btn oss-btn-outline oss-btn-block" href={app.href} download>
          {app.label}
        </a>
      ))}
    </div>
  );
}
