import { useEffect, useState, type FormEvent } from "react";
import { apiRequest, rupees } from "../../api/api-client";
import { BusinessPicker, Feedback, Field, ModulePage, NoBusinessNotice, rupeesToMinor, useAction, useOwnedBusinesses } from "./moduleKit";

type GstProfile = {
  legal_name: string;
  trade_name: string | null;
  gstin: string | null;
  pan: string | null;
  constitution: string | null;
  registration_type: string | null;
  registration_date: string | null;
  state_name: string | null;
  state_code: string | null;
  billing_address: string | null;
  place_of_business: string | null;
  verification_status: string;
} | null;

type Calculation = { taxableMinor: number; cgstMinor: number; sgstMinor: number; igstMinor: number; cessMinor: number; totalTaxMinor: number };

const gstRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i;

/** GST for the owner's business: registration details, tax rules and a calculator for a single bill. */
export function GstPage() {
  const owned = useOwnedBusinesses();
  return (
    <ModulePage title="GST" lead="Your GST registration, the tax rates you charge, and a calculator for each bill.">
      {owned.loading && <p role="status">Loading…</p>}
      {!owned.loading && !owned.businessId && <NoBusinessNotice error="Set up a business to manage GST." />}
      {owned.businessId && (
        <>
          <BusinessPicker businesses={owned.businesses} value={owned.businessId} onChange={owned.setBusinessId} />
          <GstWorkspace businessId={owned.businessId} />
        </>
      )}
    </ModulePage>
  );
}

function GstWorkspace({ businessId }: { businessId: string }) {
  const [profile, setProfile] = useState<GstProfile>(null);
  const [loadError, setLoadError] = useState("");

  async function load() {
    try {
      setProfile(await apiRequest<GstProfile>(`/gst/profile?businessId=${businessId}`));
      setLoadError("");
    } catch (caught) {
      setLoadError(caught instanceof Error ? caught.message : "Could not load GST details.");
    }
  }

  useEffect(() => {
    void load();
  }, [businessId]);

  return (
    <>
      <Feedback error={loadError} />
      <section className="oss-kpis" aria-label="GST status" style={{ marginBottom: "var(--space-6)" }}>
        <div className="oss-kpi"><span>Registration</span><strong>{profile?.gstin ? "GSTIN added" : "Not added"}</strong></div>
        <div className="oss-kpi"><span>Verification</span><strong style={{ textTransform: "capitalize" }}>{profile?.verification_status ?? "Not started"}</strong><span className="oss-kpi-hint">Checked by OSS staff</span></div>
      </section>
      <div className="oss-admin-two">
        <ProfileForm businessId={businessId} profile={profile} onSaved={load} />
        <div>
          <RuleForm businessId={businessId} />
          <Calculator businessId={businessId} />
        </div>
      </div>
    </>
  );
}

function ProfileForm({ businessId, profile, onSaved }: { businessId: string; profile: GstProfile; onSaved: () => Promise<void> }) {
  const [legalName, setLegalName] = useState("");
  const [tradeName, setTradeName] = useState("");
  const [gstin, setGstin] = useState("");
  const [pan, setPan] = useState("");
  const [constitution, setConstitution] = useState("proprietorship");
  const [stateName, setStateName] = useState("");
  const [stateCode, setStateCode] = useState("");
  const [address, setAddress] = useState("");
  const action = useAction();

  useEffect(() => {
    setLegalName(profile?.legal_name ?? "");
    setTradeName(profile?.trade_name ?? "");
    setGstin(profile?.gstin ?? "");
    setPan(profile?.pan ?? "");
    setConstitution(profile?.constitution ?? "proprietorship");
    setStateName(profile?.state_name ?? "");
    setStateCode(profile?.state_code ?? "");
    setAddress(profile?.billing_address ?? "");
  }, [profile]);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      const cleanGstin = gstin.trim().toUpperCase();
      if (cleanGstin && !gstRegex.test(cleanGstin)) throw new Error("This GSTIN does not look right. It has 15 characters.");
      await apiRequest<{ id: string }>("/gst/profile", {
        method: "POST",
        body: JSON.stringify({
          businessId,
          legalName: legalName.trim(),
          tradeName: tradeName.trim() || null,
          gstin: cleanGstin || null,
          pan: pan.trim().toUpperCase() || null,
          constitution,
          stateName: stateName.trim() || null,
          stateCode: stateCode.trim() || null,
          billingAddress: address.trim() || null,
          placeOfBusiness: address.trim() || null,
        }),
      });
      await onSaved();
      return "GST details saved. OSS will check them against your GSTIN.";
    }, "The GST details could not be saved.");
  }

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)" }}>
      <h3 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Registration details</h3>
      <Feedback error={action.error} notice={action.notice} />
      <form className="oss-form-grid" onSubmit={save}>
        <Field label="Legal name"><input className="oss-input" required value={legalName} onChange={(event) => setLegalName(event.target.value)} /></Field>
        <Field label="Trade name"><input className="oss-input" value={tradeName} onChange={(event) => setTradeName(event.target.value)} /></Field>
        <Field label="GSTIN" hint="Leave blank if you are not registered yet."><input className="oss-input" value={gstin} onChange={(event) => setGstin(event.target.value)} /></Field>
        <Field label="PAN"><input className="oss-input" value={pan} onChange={(event) => setPan(event.target.value)} /></Field>
        <Field label="Constitution">
          <select className="oss-input" value={constitution} onChange={(event) => setConstitution(event.target.value)}>
            {["proprietorship", "partnership", "llp", "private limited", "public limited", "other"].map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </Field>
        <Field label="State"><input className="oss-input" value={stateName} onChange={(event) => setStateName(event.target.value)} /></Field>
        <Field label="State code" hint="Two digits, the first two of your GSTIN."><input className="oss-input" inputMode="numeric" value={stateCode} onChange={(event) => setStateCode(event.target.value)} /></Field>
        <Field label="Business address"><textarea className="oss-textarea" rows={2} value={address} onChange={(event) => setAddress(event.target.value)} /></Field>
        <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy} style={{ justifySelf: "start" }}>{action.busy ? "Saving…" : "Save details"}</button>
      </form>
    </section>
  );
}

function RuleForm({ businessId }: { businessId: string }) {
  const [code, setCode] = useState("");
  const [hsn, setHsn] = useState("");
  const [classification, setClassification] = useState("taxable");
  const [gstPercent, setGstPercent] = useState("18");
  const [cessPercent, setCessPercent] = useState("0");
  const [pricingMode, setPricingMode] = useState("exclusive");
  const [effectiveFrom, setEffectiveFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const action = useAction();

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      await apiRequest<{ id: string }>("/gst/rules", {
        method: "POST",
        body: JSON.stringify({
          businessId,
          code: code.trim().toUpperCase(),
          hsnSac: hsn.trim() || null,
          classification,
          gstPercent: Number(gstPercent),
          cessPercent: Number(cessPercent) || 0,
          pricingMode,
          effectiveFrom,
        }),
      });
      setCode("");
      return `Tax rule ${code.trim().toUpperCase()} saved. Use this code when you calculate GST.`;
    }, "The tax rule could not be saved.");
  }

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)", marginBottom: "var(--space-5)" }}>
      <h3 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Tax rule</h3>
      <Feedback error={action.error} notice={action.notice} />
      <form className="oss-form-grid" onSubmit={save}>
        <Field label="Rule code" hint="For example GROCERY-5 or SERVICE-18."><input className="oss-input" required value={code} onChange={(event) => setCode(event.target.value)} /></Field>
        <Field label="HSN or SAC code (optional)"><input className="oss-input" value={hsn} onChange={(event) => setHsn(event.target.value)} /></Field>
        <Field label="Classification">
          <select className="oss-input" value={classification} onChange={(event) => setClassification(event.target.value)}>
            <option value="taxable">Taxable</option>
            <option value="exempt">Exempt</option>
            <option value="zero_rated">Zero rated</option>
            <option value="nil_rated">Nil rated</option>
          </select>
        </Field>
        <Field label="GST rate (%)"><input className="oss-input" inputMode="decimal" required value={gstPercent} onChange={(event) => setGstPercent(event.target.value)} /></Field>
        <Field label="Cess (%)"><input className="oss-input" inputMode="decimal" value={cessPercent} onChange={(event) => setCessPercent(event.target.value)} /></Field>
        <Field label="Prices include GST?">
          <select className="oss-input" value={pricingMode} onChange={(event) => setPricingMode(event.target.value)}>
            <option value="exclusive">No, GST is added on top</option>
            <option value="inclusive">Yes, GST is inside the price</option>
          </select>
        </Field>
        <Field label="Applies from"><input className="oss-input" type="date" required value={effectiveFrom} onChange={(event) => setEffectiveFrom(event.target.value)} /></Field>
        <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy} style={{ justifySelf: "start" }}>Save rule</button>
      </form>
    </section>
  );
}

function Calculator({ businessId }: { businessId: string }) {
  const [ruleCode, setRuleCode] = useState("");
  const [sourceType, setSourceType] = useState("order");
  const [reference, setReference] = useState("");
  const [supplierState, setSupplierState] = useState("");
  const [customerState, setCustomerState] = useState("");
  const [amount, setAmount] = useState("");
  const [result, setResult] = useState<Calculation | null>(null);
  const action = useAction();

  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      const taxable = rupeesToMinor(amount);
      if (taxable === null) throw new Error("Enter the amount before GST.");
      const data = await apiRequest<Calculation>("/gst/calculate", {
        method: "POST",
        body: JSON.stringify({
          businessId,
          sourceType,
          sourceReference: reference.trim(),
          taxRuleCode: ruleCode.trim().toUpperCase(),
          supplierStateCode: supplierState.trim(),
          customerStateCode: customerState.trim(),
          taxableMinor: taxable,
        }),
      });
      setResult(data);
      return "Calculated and recorded for this reference.";
    }, "The GST could not be calculated.");
  }

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)" }}>
      <h3 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Calculate GST on a bill</h3>
      <Feedback error={action.error} notice={action.notice} />
      <form className="oss-form-grid" onSubmit={calculate}>
        <Field label="Tax rule code"><input className="oss-input" required value={ruleCode} onChange={(event) => setRuleCode(event.target.value)} /></Field>
        <Field label="Bill for">
          <select className="oss-input" value={sourceType} onChange={(event) => setSourceType(event.target.value)}>
            <option value="order">Shop order</option>
            <option value="service_booking">Service booking</option>
            <option value="bus_booking">Bus booking</option>
            <option value="hotel_reservation">Hotel reservation</option>
            <option value="subscription_invoice">Subscription</option>
          </select>
        </Field>
        <Field label="Reference"><input className="oss-input" required value={reference} onChange={(event) => setReference(event.target.value)} /></Field>
        <Field label="Amount before GST (₹)"><input className="oss-input" inputMode="decimal" required value={amount} onChange={(event) => setAmount(event.target.value)} /></Field>
        <Field label="Your state code"><input className="oss-input" inputMode="numeric" required value={supplierState} onChange={(event) => setSupplierState(event.target.value)} /></Field>
        <Field label="Customer's state code"><input className="oss-input" inputMode="numeric" required value={customerState} onChange={(event) => setCustomerState(event.target.value)} /></Field>
        <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy} style={{ justifySelf: "start" }}>{action.busy ? "Calculating…" : "Calculate"}</button>
      </form>
      {result && (
        <dl className="oss-card" style={{ padding: "var(--space-4)", marginTop: "var(--space-4)", display: "grid", gridTemplateColumns: "1fr auto", gap: "var(--space-2)" }}>
          <dt>Taxable value</dt><dd>{rupees(result.taxableMinor)}</dd>
          <dt>CGST</dt><dd>{rupees(result.cgstMinor)}</dd>
          <dt>SGST</dt><dd>{rupees(result.sgstMinor)}</dd>
          <dt>IGST</dt><dd>{rupees(result.igstMinor)}</dd>
          <dt>Cess</dt><dd>{rupees(result.cessMinor)}</dd>
          <dt><strong>Total tax</strong></dt><dd><strong>{rupees(result.totalTaxMinor)}</strong></dd>
        </dl>
      )}
    </section>
  );
}
