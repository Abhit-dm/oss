import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, Banknote } from "lucide-react";
import {
  createBusinessRegistration,
  getBusinessCategories,
  getCurrentUser,
  getSubscriptionPlans,
  submitBusinessRegistration,
  updateBusinessRegistration,
  type AuthUser,
} from "../../api/auth-api";
import { apiRequest } from "../../api/api-client";
import { businessApi, type PinCodeSetting } from "../../api/portal-api";
import { Header } from "../../ui/Header";
import { BusinessSignUpCard } from "../auth/AuthPages";

type Category = { id: string; code: string; name: string; businessKind: "product" | "service"; active: boolean };
type Plan = { id: string; name: string; amount_minor: string | number; currency: string; billing_cycle: string | null; description: string | null };

type Draft = {
  kind: "product" | "service";
  categoryId: string;
  name: string;
  description: string;
  categoryNote: string;
  establishmentDate: string;
  registrationType: string;
  gstRegistered: boolean;
  gstin: string;
  pan: string;
  registrationNumber: string;
  subdomain: string;
  websiteEmail: string;
  websitePhone: string;
  whatsapp: string;
  pinCodes: string;
  planId: string;
};

const emptyDraft: Draft = {
  kind: "product",
  categoryId: "",
  name: "",
  description: "",
  categoryNote: "",
  establishmentDate: "",
  registrationType: "",
  gstRegistered: false,
  gstin: "",
  pan: "",
  registrationNumber: "",
  subdomain: "",
  websiteEmail: "",
  websitePhone: "",
  whatsapp: "",
  pinCodes: "",
  planId: "",
};

const stepNames = ["Business", "Legal details", "Contact", "Delivery areas", "Plan and review"] as const;

// The server stores the whole details block each time, so every save sends all fields.
function detailsPayload(draft: Draft): Record<string, unknown> {
  return {
    establishmentDate: draft.establishmentDate || null,
    registrationType: draft.registrationType.trim() || null,
    gstRegistered: draft.gstRegistered,
    gstin: draft.gstin.trim().toUpperCase() || null,
    pan: draft.pan.trim().toUpperCase() || null,
    registrationNumber: draft.registrationNumber.trim() || null,
    requestedSubdomain: draft.subdomain.trim().toLowerCase() || null,
    categoryNote: draft.categoryNote.trim() || null,
    websiteEmail: draft.websiteEmail.trim() || null,
    websitePhone: draft.websitePhone.trim() || null,
    whatsapp: draft.whatsapp.trim() || null,
  };
}

type SavedRegistration = {
  business_kind: "product" | "service";
  category_id: string;
  name: string;
  description: string | null;
  category_note: string | null;
  establishment_date: string | null;
  registration_type: string | null;
  gst_registered: boolean;
  gstin: string | null;
  pan: string | null;
  registration_number: string | null;
  requested_subdomain: string | null;
  website_email: string | null;
  website_phone: string | null;
  whatsapp: string | null;
};

/** Rebuilds the form from a saved draft, so a refresh or another device picks up where the owner stopped. */
function draftFromSaved(saved: SavedRegistration, pinCodes: PinCodeSetting[]): Draft {
  return {
    ...emptyDraft,
    kind: saved.business_kind,
    categoryId: saved.category_id,
    name: saved.name,
    description: saved.description ?? "",
    categoryNote: saved.category_note ?? "",
    establishmentDate: saved.establishment_date ? String(saved.establishment_date).slice(0, 10) : "",
    registrationType: saved.registration_type ?? "",
    gstRegistered: saved.gst_registered,
    gstin: saved.gstin ?? "",
    pan: saved.pan ?? "",
    registrationNumber: saved.registration_number ?? "",
    subdomain: saved.requested_subdomain ?? "",
    websiteEmail: saved.website_email ?? "",
    websitePhone: saved.website_phone ?? "",
    whatsapp: saved.whatsapp ?? "",
    pinCodes: pinCodes.filter((pin) => pin.active).map((pin) => pin.pinCode).join(", "),
  };
}

function parsePinCodes(text: string): string[] | null {
  const codes = text.split(/[\s,]+/).map((code) => code.trim()).filter(Boolean);
  if (codes.length === 0 || !codes.every((code) => /^\d{6}$/.test(code))) return null;
  return [...new Set(codes)];
}

function rupees(amountMinor: string | number): string {
  return `₹${(Number(amountMinor) / 100).toLocaleString("en-IN")}`;
}

function messageFor(caught: unknown): string {
  if (caught instanceof Error && caught.message) return caught.message;
  return "We could not save this step. Please try again.";
}

export function BusinessRegistrationGate() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    getCurrentUser()
      .then((result) => setUser(result.user))
      .catch(() => setUser(null))
      .finally(() => setChecked(true));
  }, []);

  if (!checked) return <main className="oss-page"><p role="status">Checking your OSS session…</p></main>;
  if (!user) {
    return (
      <>
        <Header />
        <main className="oss-page oss-start">
          <div className="oss-start-grid">
            <section aria-labelledby="start-title">
              <span className="oss-start-eyebrow">Sell on OSS</span>
              <h1 id="start-title">Start selling in your neighbourhood</h1>
              <p className="oss-start-lead">Set up your shop in about ten minutes. Nearby customers order from you and pay cash when the order arrives.</p>
              <ol className="oss-start-steps">
                <li><strong>Create your account</strong><span>Your mobile number and a one-time code.</span></li>
                <li><strong>Tell us about your business</strong><span>Name, category, and GST details if you have them.</span></li>
                <li><strong>Choose where you deliver</strong><span>Enter the pincodes you serve.</span></li>
                <li><strong>Pay ₹999 in cash and go live</strong><span>OSS records your receipt, reviews your shop and approves it.</span></li>
              </ol>
              <p className="oss-muted oss-start-note">Each step is saved as you go. Sign in again and the form picks up where you stopped.</p>
            </section>
            <section aria-label="Create your business owner account">
              <BusinessSignUpCard />
            </section>
          </div>
        </main>
      </>
    );
  }
  return <BusinessRegistrationWizard user={user} />;
}

export function BusinessRegistrationWizard({ user }: { user: AuthUser }) {
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [businessId, setBusinessId] = useState("");
  const [categories, setCategories] = useState<Category[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submittedStatus, setSubmittedStatus] = useState("");
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    void resumeDraft();
  }, []);

  useEffect(() => {
    Promise.all([getBusinessCategories(), getSubscriptionPlans()])
      .then(([categoriesResult, plansResult]) => {
        setCategories(categoriesResult.items);
        setPlans(plansResult.items);
      })
      .catch((caught) => setLoadError(messageFor(caught)));
  }, []);

  /** Finds the owner's unsubmitted business and continues from the details step. */
  async function resumeDraft() {
    try {
      const mine = await businessApi.mine();
      const unsubmitted = mine.find((business) => business.status === "draft");
      if (!unsubmitted) return;
      const [saved, pinCodes] = await Promise.all([
        apiRequest<SavedRegistration>(`/business/registrations/${unsubmitted.id}`),
        businessApi.pincodes(unsubmitted.id),
      ]);
      setDraft(draftFromSaved(saved, pinCodes));
      setBusinessId(unsubmitted.id);
      setStep(1);
    } catch {
      // Nothing to resume, or the list could not load. The owner can still start a new registration.
    }
  }

  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setError("");
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (caught) {
      setError(messageFor(caught));
    } finally {
      setBusy(false);
    }
  }

  function saveBusiness(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (businessId) {
      setStep(1);
      return;
    }
    void run(async () => {
      const created = await createBusinessRegistration({
        name: draft.name.trim(),
        categoryId: draft.categoryId,
        businessKind: draft.kind,
        description: draft.description.trim() || null,
      });
      setBusinessId(created.id);
      setStep(1);
    });
  }

  function saveDetails(event: FormEvent<HTMLFormElement>, next: number) {
    event.preventDefault();
    void run(async () => {
      await updateBusinessRegistration(businessId, detailsPayload(draft));
      setStep(next);
    });
  }

  function saveAreas(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      const codes = parsePinCodes(draft.pinCodes);
      if (!codes) throw new Error("Enter 6-digit pincodes, separated by commas.");
      await businessApi.savePincodes(businessId, codes);
      setStep(4);
    });
  }

  function submitRegistration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      const result = await submitBusinessRegistration(businessId, draft.planId);
      setSubmittedStatus(result.status);
    });
  }

  const categoriesForKind = categories.filter((category) => category.businessKind === draft.kind);
  const selectedPlan = plans.find((plan) => plan.id === draft.planId);
  const selectedCategory = categories.find((category) => category.id === draft.categoryId);
  const pinCodeCount = parsePinCodes(draft.pinCodes)?.length ?? 0;

  return (
    <>
      <Header />
      <main className="oss-page oss-wizard-page">
        <div className="oss-page-head">
          <div>
            <h1>Register your business</h1>
            <p className="oss-muted">Signed in as {user.fullName}. Five short steps. Your shop goes live after the cash payment and OSS review.</p>
          </div>
        </div>
        {loadError && <p className="oss-alert oss-alert-error" role="alert">{loadError}</p>}
        <div className="oss-wizard">
          <ol className="oss-wizard-steps" aria-label="Registration steps">
            {stepNames.map((name, index) => {
              const state = index < step || submittedStatus ? "done" : index === step ? "current" : "todo";
              return (
                <li key={name} className={`oss-wizard-step oss-wizard-step-${state}`} aria-current={index === step && !submittedStatus ? "step" : undefined}>
                  <span className="oss-wizard-step-num">{state === "done" ? <Check size={14} aria-hidden="true" /> : index + 1}</span>
                  <span>{name}</span>
                </li>
              );
            })}
          </ol>

          <section className="oss-card oss-wizard-panel" aria-live="polite">
            {submittedStatus ? (
              <SubmittedPanel status={submittedStatus} planName={selectedPlan?.name} />
            ) : (
              <>
                <h2 className="oss-wizard-title">{stepNames[step]}</h2>
                {step === 0 && (
                  <form className="oss-wizard-form" onSubmit={saveBusiness}>
                    <fieldset className="oss-wizard-fieldset" disabled={Boolean(businessId)}>
                      <div className="oss-choice-group" role="radiogroup" aria-label="Business type">
                        <ChoiceCard
                          selected={draft.kind === "product"}
                          title="I sell products"
                          text="Shops, kitchens, stores. Customers order and pay cash on delivery."
                          onSelect={() => { change("kind", "product"); change("categoryId", ""); }}
                        />
                        <ChoiceCard
                          selected={draft.kind === "service"}
                          title="I offer services"
                          text="Repairs, salons, home services. Customers book and pay cash."
                          onSelect={() => { change("kind", "service"); change("categoryId", ""); }}
                        />
                      </div>
                      <label className="oss-field">
                        Business name
                        <input className="oss-input" value={draft.name} maxLength={160} required onChange={(event) => change("name", event.target.value)} />
                      </label>
                      <label className="oss-field">
                        Category
                        <select className="oss-input" value={draft.categoryId} required onChange={(event) => change("categoryId", event.target.value)}>
                          <option value="">Choose a category</option>
                          {categoriesForKind.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                        </select>
                      </label>
                      {selectedCategory?.code === "product_other" && (
                        <label className="oss-field">
                          Describe your business
                          <span className="oss-field-hint">OSS reviews this note and puts your business in a category.</span>
                          <textarea className="oss-input oss-textarea" value={draft.categoryNote} maxLength={500} rows={2} required onChange={(event) => change("categoryNote", event.target.value)} />
                        </label>
                      )}
                      <label className="oss-field">
                        Short description <span className="oss-field-hint">(optional, shown to customers)</span>
                        <textarea className="oss-input oss-textarea" value={draft.description} maxLength={2000} rows={3} onChange={(event) => change("description", event.target.value)} />
                      </label>
                    </fieldset>
                    <WizardNav busy={busy} error={error} canBack={false} nextLabel={businessId ? "Continue" : "Save and continue"} />
                  </form>
                )}

                {step === 1 && (
                  <form className="oss-wizard-form" onSubmit={(event) => saveDetails(event, 2)}>
                    <label className="oss-field">
                      Date the business started <span className="oss-field-hint">(optional)</span>
                      <input className="oss-input" type="date" value={draft.establishmentDate} onChange={(event) => change("establishmentDate", event.target.value)} />
                    </label>
                    <label className="oss-field">
                      Business type <span className="oss-field-hint">(for example proprietorship, partnership, private limited)</span>
                      <input className="oss-input" value={draft.registrationType} maxLength={80} onChange={(event) => change("registrationType", event.target.value)} />
                    </label>
                    <label className="oss-check">
                      <input type="checkbox" checked={draft.gstRegistered} onChange={(event) => change("gstRegistered", event.target.checked)} />
                      <span>We are registered for GST</span>
                    </label>
                    {draft.gstRegistered && (
                      <label className="oss-field">
                        GSTIN
                        <input className="oss-input" value={draft.gstin} maxLength={15} onChange={(event) => change("gstin", event.target.value)} />
                      </label>
                    )}
                    <label className="oss-field">
                      PAN <span className="oss-field-hint">(optional)</span>
                      <input className="oss-input" value={draft.pan} maxLength={10} onChange={(event) => change("pan", event.target.value)} />
                    </label>
                    <label className="oss-field">
                      Registration number <span className="oss-field-hint">(optional, shop or trade licence)</span>
                      <input className="oss-input" value={draft.registrationNumber} maxLength={60} onChange={(event) => change("registrationNumber", event.target.value)} />
                    </label>
                    <WizardNav busy={busy} error={error} onBack={() => setStep(0)} />
                  </form>
                )}

                {step === 2 && (
                  <form className="oss-wizard-form" onSubmit={(event) => saveDetails(event, 3)}>
                    <label className="oss-field">
                      Business email <span className="oss-field-hint">(optional)</span>
                      <input className="oss-input" type="email" value={draft.websiteEmail} maxLength={254} onChange={(event) => change("websiteEmail", event.target.value)} />
                    </label>
                    <label className="oss-field">
                      Phone number for customers <span className="oss-field-hint">(optional)</span>
                      <input className="oss-input" type="tel" value={draft.websitePhone} maxLength={20} onChange={(event) => change("websitePhone", event.target.value)} />
                    </label>
                    <label className="oss-field">
                      WhatsApp number <span className="oss-field-hint">(optional)</span>
                      <input className="oss-input" type="tel" value={draft.whatsapp} maxLength={20} onChange={(event) => change("whatsapp", event.target.value)} />
                    </label>
                    <label className="oss-field">
                      Your web address <span className="oss-field-hint">(optional, letters, numbers and dashes)</span>
                      <span className="oss-subdomain">
                        <input className="oss-input" value={draft.subdomain} maxLength={40} placeholder="your-shop" onChange={(event) => change("subdomain", event.target.value)} />
                        <span>.oss.abhitcare.cloud</span>
                      </span>
                    </label>
                    <WizardNav busy={busy} error={error} onBack={() => setStep(1)} />
                  </form>
                )}

                {step === 3 && (
                  <form className="oss-wizard-form" onSubmit={saveAreas}>
                    <label className="oss-field">
                      Pincodes you deliver to
                      <textarea className="oss-input oss-textarea" rows={3} required value={draft.pinCodes} placeholder="560001, 560002, 560034"
                        onChange={(event) => change("pinCodes", event.target.value)} />
                      <span className="oss-field-hint">Separate pincodes with commas. Customers outside these areas cannot place orders with you.</span>
                    </label>
                    <p className="oss-muted">{pinCodeCount > 0 ? `${pinCodeCount} pincode${pinCodeCount === 1 ? "" : "s"} ready to save.` : "Enter at least one pincode."}</p>
                    <WizardNav busy={busy} error={error} onBack={() => setStep(2)} nextLabel="Save areas and continue" />
                  </form>
                )}

                {step === 4 && (
                  <form className="oss-wizard-form" onSubmit={submitRegistration}>
                    <dl className="oss-review">
                      <ReviewRow label="Business">{draft.name} · {draft.kind === "product" ? "Products" : "Services"}</ReviewRow>
                      <ReviewRow label="Category">{selectedCategory?.name ?? "Not chosen"}</ReviewRow>
                      <ReviewRow label="GST">{draft.gstRegistered ? `Registered${draft.gstin ? ` · ${draft.gstin.toUpperCase()}` : ""}` : "Not registered"}</ReviewRow>
                      <ReviewRow label="Web address">{draft.subdomain ? `${draft.subdomain.toLowerCase()}.oss.abhitcare.cloud` : "Not requested"}</ReviewRow>
                      <ReviewRow label="Delivery areas">{pinCodeCount} pincode{pinCodeCount === 1 ? "" : "s"}</ReviewRow>
                    </dl>
                    <label className="oss-field">
                      Subscription plan
                      <select className="oss-input" required value={draft.planId} onChange={(event) => change("planId", event.target.value)}>
                        <option value="">Choose a plan</option>
                        {plans.map((plan) => (
                          <option key={plan.id} value={plan.id}>
                            {plan.name} · {rupees(plan.amount_minor)}{plan.billing_cycle ? ` / ${plan.billing_cycle}` : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="oss-cash-note">
                      <Banknote size={20} aria-hidden="true" />
                      <div>
                        <strong>Pay in cash at the OSS office</strong>
                        <p>The business plan is ₹999 and is paid in cash only. OSS staff record your receipt, then review and approve your business.</p>
                      </div>
                    </div>
                    <label className="oss-check">
                      <input type="checkbox" required />
                      <span>I agree to the OSS seller terms and confirm these details are correct.</span>
                    </label>
                    <WizardNav busy={busy} error={error} onBack={() => setStep(3)} nextLabel="Submit registration" />
                  </form>
                )}
              </>
            )}
          </section>
        </div>
      </main>
    </>
  );
}

function ChoiceCard({ selected, title, text, onSelect }: { selected: boolean; title: string; text: string; onSelect: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={selected} className={`oss-choice${selected ? " oss-choice-selected" : ""}`} onClick={onSelect}>
      <strong>{title}</strong>
      <span>{text}</span>
    </button>
  );
}

function ReviewRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="oss-review-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function WizardNav({
  busy,
  error,
  onBack,
  canBack = true,
  nextLabel = "Save and continue",
}: {
  busy: boolean;
  error: string;
  onBack?: () => void;
  canBack?: boolean;
  nextLabel?: string;
}) {
  return (
    <>
      {error && <p className="oss-field-error" role="alert">{error}</p>}
      <div className="oss-wizard-nav">
        {canBack && onBack ? (
          <button type="button" className="oss-btn oss-btn-ghost" onClick={onBack} disabled={busy}>
            <ArrowLeft size={16} aria-hidden="true" /> Back
          </button>
        ) : <span />}
        <button type="submit" className="oss-btn oss-btn-primary" disabled={busy}>
          {busy ? "Saving…" : nextLabel} {!busy && <ArrowRight size={16} aria-hidden="true" />}
        </button>
      </div>
    </>
  );
}

function SubmittedPanel({ status, planName }: { status: string; planName?: string }) {
  return (
    <div className="oss-submitted" role="status">
      <span className="oss-role-icon"><Check size={22} aria-hidden="true" /></span>
      <h2 className="oss-wizard-title">Registration submitted</h2>
      <p>Status: <strong>{status}</strong>{planName ? ` · Plan: ${planName}` : ""}</p>
      <ol className="oss-plain-steps">
        <li>Pay ₹999 in cash at the OSS office.</li>
        <li>OSS staff record your receipt.</li>
        <li>OSS reviews your business and approves it. You get access to your dashboard.</li>
      </ol>
      <a className="oss-btn oss-btn-outline" href="/">Back to OSS home</a>
    </div>
  );
}
