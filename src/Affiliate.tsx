import { useEffect,useState } from "react";
import { getAffiliateDashboard } from "./auth-api";

export function AffiliatePage() {
  const [dashboard,setDashboard]=useState<{affiliate:{affiliate_code:string;status:string};performance:{referral_count:number;approved_amount:string|number;payable_amount:string|number;paid_amount:string|number;reversed_amount:string|number}}|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>{void getAffiliateDashboard().then(setDashboard).catch((caught)=>setError(caught instanceof Error?caught.message:"Could not load affiliate dashboard."));},[]);
  return (
    <main className="commerce-page">
      <header><a href="/">OSS Affiliate</a></header>
      {error&&<p role="alert">{error}</p>}
      {!dashboard&&!error&&<p role="status">Loading affiliate dashboard…</p>}
      {dashboard&&<section className="commerce-grid">
        <article><span>Affiliate ID</span><h2>{dashboard.affiliate.affiliate_code}</h2><p>{dashboard.affiliate.status}</p></article>
        <article><span>Referrals</span><h2>{dashboard.performance.referral_count}</h2></article>
        <article><span>Approved commission</span><h2>₹{(Number(dashboard.performance.approved_amount)/100).toFixed(2)}</h2></article>
        <article><span>Payable commission</span><h2>₹{(Number(dashboard.performance.payable_amount)/100).toFixed(2)}</h2></article>
        <article><span>Paid commission</span><h2>₹{(Number(dashboard.performance.paid_amount)/100).toFixed(2)}</h2></article>
        <article><span>Reversed commission</span><h2>₹{(Number(dashboard.performance.reversed_amount)/100).toFixed(2)}</h2></article>
      </section>}
    </main>
  );
}
