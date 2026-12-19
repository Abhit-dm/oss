import { useEffect, useState, type FormEvent } from "react";
import {
  createBusinessRegistration,
  getBusinessCategories,
  getSubscriptionPlans,
  submitBusinessRegistration,
  updateBusinessRegistration,
  AuthApiError,
  initiateBusinessPayment,
  getCurrentUser,
  type AuthUser,
} from "./auth-api";

type Category = { id:string; code:string; name:string; businessKind:"product"|"service"; active:boolean };
type Plan = { id:string; name:string; amount_minor:string|number; currency:string; billing_cycle:string|null; gst_percent:string|number; description:string|null };

export function BusinessRegistrationPage({ user }: { user: AuthUser }) {
  const [categories,setCategories] = useState<Category[]>([]);
  const [plans,setPlans] = useState<Plan[]>([]);
  const [kind,setKind] = useState<"product"|"service">("product");
  const [categoryId,setCategoryId] = useState("");
  const [name,setName] = useState("");
  const [description,setDescription] = useState("");
  const [businessId,setBusinessId] = useState("");
  const [step,setStep] = useState(1);
  const [error,setError] = useState("");
  const [status,setStatus] = useState("");

  useEffect(() => {
    Promise.all([getBusinessCategories(),getSubscriptionPlans()])
      .then(([categoriesResult,plansResult]) => { setCategories(categoriesResult.items); setPlans(plansResult.items); })
      .catch((caught) => setError(caught instanceof Error ? caught.message : "Could not load registration options."));
  }, []);

  async function createDraft(event:FormEvent) {
    event.preventDefault(); setError("");
    try {
      const result = await createBusinessRegistration({name,categoryId,businessKind:kind,description});
      setBusinessId(result.id); setStep(2);
    } catch(caught) { setError(caught instanceof AuthApiError ? caught.message : String(caught)); }
  }

  async function saveProfile(event:FormEvent) {
    event.preventDefault(); setError("");
    const form = new FormData(event.currentTarget as HTMLFormElement);
    try {
      await updateBusinessRegistration(businessId,{
        establishmentDate:String(form.get("establishmentDate") || "") || null,
        registrationType:String(form.get("registrationType") || "") || null,
        gstRegistered:form.get("gstRegistered")==="on",
        gstin:String(form.get("gstin") || "") || null,
        pan:String(form.get("pan") || "") || null,
        registrationNumber:String(form.get("registrationNumber") || "") || null,
        requestedSubdomain:String(form.get("subdomain") || "") || null,
        websiteEmail:String(form.get("websiteEmail") || "") || null,
        websitePhone:String(form.get("websitePhone") || "") || null,
        whatsapp:String(form.get("whatsapp") || "") || null,
      });
      setStep(3);
    } catch(caught) { setError(caught instanceof AuthApiError ? caught.message : String(caught)); }
  }

  async function submit(event:FormEvent) {
    event.preventDefault(); setError("");
    const planId = String(new FormData(event.currentTarget as HTMLFormElement).get("plan") || "");
    try {
      const result = await submitBusinessRegistration(businessId,planId);
      setStatus(result.status);
    } catch(caught) { setError(caught instanceof AuthApiError ? caught.message : String(caught)); }
  }

  async function testPayment() {
    setError("");
    try { await initiateBusinessPayment(businessId); }
    catch(caught) { setError(caught instanceof AuthApiError ? caught.message : "Payment gateway configuration is pending."); }
  }

  const filteredCategories = categories.filter((category) => category.businessKind === kind);
  return (
    <main className="auth-page business-registration-page">
      <section className="auth-page-card wide-auth-card">
        <a className="auth-brand" href="/">OSS <span>ONE STOP SOLUTIONS</span></a>
        <span className="section-kicker">BUSINESS ONBOARDING</span>
        <h1>Register your business</h1>
        <p>Signed in as {user.fullName}. Your verified account will be linked to this registration.</p>
        <div className="registration-progress" aria-label="Registration progress">
          {[1,2,3].map((item)=><span className={step>=item?"active":""} key={item}>Step {item}</span>)}
        </div>
        {error && <p className="login-error" role="alert">{error}</p>}
        {step===1 && (
          <form className="login-form" onSubmit={createDraft}>
            <div className="auth-mode-switch">
              <button type="button" className={kind==="product"?"selected":""} onClick={()=>{setKind("product");setCategoryId("");}}>Product-based</button>
              <button type="button" className={kind==="service"?"selected":""} onClick={()=>{setKind("service");setCategoryId("");}}>Service-based</button>
            </div>
            <label>Business name<input value={name} onChange={(event)=>setName(event.target.value)} required maxLength={160}/></label>
            <label>Category<select value={categoryId} onChange={(event)=>setCategoryId(event.target.value)} required><option value="">Select category</option>{filteredCategories.map((category)=><option value={category.id} key={category.id}>{category.name}</option>)}</select></label>
            <label>Description<textarea value={description} onChange={(event)=>setDescription(event.target.value)} maxLength={2000}/></label>
            <button className="button-primary full-button" type="submit">Save draft and continue</button>
          </form>
        )}
        {step===2 && (
          <form className="login-form" onSubmit={saveProfile}>
            <label>Establishment date<input name="establishmentDate" type="date"/></label>
            <label>Registration type<input name="registrationType"/></label>
            <label><input name="gstRegistered" type="checkbox"/> GST registered</label>
            <label>GSTIN<input name="gstin" maxLength={15}/></label>
            <label>PAN<input name="pan" maxLength={10}/></label>
            <label>Business registration number<input name="registrationNumber"/></label>
            <label>Desired subdomain<input name="subdomain" placeholder="your-business"/></label>
            <label>Business email<input name="websiteEmail" type="email"/></label>
            <label>Website contact number<input name="websitePhone"/></label>
            <label>WhatsApp number<input name="whatsapp"/></label>
            <button className="button-primary full-button" type="submit">Save and continue</button>
          </form>
        )}
        {step===3 && (
          <>
            <form className="login-form" onSubmit={submit}>
              <label>Subscription plan<select name="plan" required><option value="">Select plan</option>{plans.map((plan)=><option value={plan.id} key={plan.id}>{plan.name} — {plan.currency} {Number(plan.amount_minor)/100}{plan.billing_cycle ? ` / ${plan.billing_cycle}` : " — billing cycle to be configured"}</option>)}</select></label>
              <label><input type="checkbox" required/> I accept the applicable terms and conditions.</label>
              <button className="button-primary full-button" type="submit">Submit for payment</button>
            </form>
            {status && <div className="registration-status" role="status"><strong>Status: {status}</strong><button type="button" onClick={testPayment}>Check payment configuration</button></div>}
          </>
        )}
      </section>
    </main>
  );
}

export function BusinessRegistrationGate() {
  const [user,setUser] = useState<AuthUser|null>(null);
  const [error,setError] = useState("");
  useEffect(()=>{ getCurrentUser().then((result)=>setUser(result.user)).catch(()=>setError("Please sign in before registering a business.")); },[]);
  if(error) return <main className="auth-page"><section className="auth-page-card"><h1>Sign in required</h1><p role="alert">{error}</p><a className="button-primary full-button" href="/login">Go to sign in</a></section></main>;
  if(!user) return <main className="auth-page"><p role="status">Checking your OSS session…</p></main>;
  return <BusinessRegistrationPage user={user}/>;
}
