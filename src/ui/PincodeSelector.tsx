import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { MapPin } from "lucide-react";
import { isValidPincode, usePincode, writePincode } from "./pincode";

/**
 * The delivery pincode, always visible in the header. Shops, prices and
 * delivery availability depend on it, so it is the first thing users can change.
 */
export function PincodeSelector() {
  const pincode = usePincode();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputId = useId();
  const errorId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle() {
    setDraft(pincode ?? "");
    setError("");
    setOpen((current) => !current);
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = draft.trim();
    if (!isValidPincode(value)) {
      setError("Enter a 6-digit pincode.");
      return;
    }
    writePincode(value);
    setOpen(false);
  }

  function clear() {
    writePincode(null);
    setDraft("");
    setOpen(false);
  }

  return (
    <div className="oss-pincode" ref={wrapRef}>
      <button type="button" className="oss-pincode-btn" aria-expanded={open} aria-haspopup="dialog" onClick={toggle}>
        <MapPin size={20} aria-hidden="true" />
        <span className="oss-pincode-label">
          <small>Deliver to</small>
          <strong>{pincode ? pincode : "Set pincode"}</strong>
        </span>
      </button>

      {open && (
        <div className="oss-pincode-popover" role="dialog" aria-label="Choose delivery pincode">
          <form onSubmit={save} style={{ display: "grid", gap: 12 }} noValidate>
            <label className="oss-field" htmlFor={inputId}>
              Delivery pincode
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
                autoFocus
              />
            </label>
            {error && <span id={errorId} className="oss-field-error" role="alert">{error}</span>}
            <span className="oss-field-hint">Shops and prices shown depend on this pincode.</span>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="submit" className="oss-btn oss-btn-primary oss-btn-block">Save pincode</button>
              {pincode && (
                <button type="button" className="oss-btn oss-btn-outline" onClick={clear}>Clear</button>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
