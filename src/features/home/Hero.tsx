import { useId, useState, type FormEvent } from "react";
import { Bike, ShieldCheck, Store, Wallet } from "lucide-react";
import { isValidPincode, usePincode, writePincode } from "../../ui/pincode";

/** Compact hero: value proposition and the pincode as the primary action. */
export function Hero() {
  const savedPincode = usePincode();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const inputId = useId();
  const errorId = useId();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = draft.trim();
    if (!isValidPincode(value)) {
      setError("Enter a 6-digit pincode to see stores that deliver to you.");
      return;
    }
    writePincode(value);
    window.location.assign("/shop");
  }

  return (
    <section className="oss-hero" aria-labelledby="hero-title">
      <div>
        <h1 id="hero-title">Shop local. Pay cash on delivery.</h1>
        <p className="oss-hero-lede">Groceries, food, fashion and services from stores in your neighbourhood.</p>

        {savedPincode ? (
          <div className="oss-hero-form">
            <p className="oss-muted">Delivering to <strong style={{ color: "var(--color-text)" }}>{savedPincode}</strong></p>
            <div className="oss-hero-form-row">
              <a className="oss-btn oss-btn-primary" href="/shop">Start shopping</a>
            </div>
          </div>
        ) : (
          <form className="oss-hero-form" onSubmit={submit} noValidate>
            <label className="oss-field" htmlFor={inputId}>
              Enter your delivery pincode
              <span className="oss-field-hint">We show only the stores that deliver to your area.</span>
            </label>
            <div className="oss-hero-form-row">
              <input
                id={inputId}
                className="oss-input"
                inputMode="numeric"
                autoComplete="postal-code"
                maxLength={6}
                placeholder="e.g. 560001"
                value={draft}
                onChange={(event) => setDraft(event.target.value.replace(/\D/g, ""))}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
              />
              <button type="submit" className="oss-btn oss-btn-primary">Show stores</button>
            </div>
            {error && <span id={errorId} className="oss-field-error" role="alert">{error}</span>}
          </form>
        )}

        <div className="oss-hero-trust" aria-label="Highlights">
          <span className="oss-pill oss-pill-cod"><Wallet size={14} aria-hidden="true" /> COD available</span>
          <span className="oss-pill"><ShieldCheck size={14} aria-hidden="true" /> Verified local stores</span>
        </div>
      </div>

      <div className="oss-hero-visual" aria-hidden="true">
        <div style={{ display: "grid", gap: 16, justifyItems: "center" }}>
          <div style={{ display: "flex", gap: 20 }}>
            <Store size={56} strokeWidth={1.5} />
            <Bike size={56} strokeWidth={1.5} />
          </div>
          <span className="oss-muted" style={{ fontSize: "var(--text-small)" }}>Store to doorstep, in your area</span>
        </div>
      </div>
    </section>
  );
}
