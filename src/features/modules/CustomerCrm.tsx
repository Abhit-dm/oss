import { useEffect,useState } from "react";
import { getMyCrmProfile } from "../../api/auth-api";

export function CustomerCrmPage() {
  const [profile,setProfile]=useState<{full_name:string;phone:string;cashback_available:string|number;loyalty_points:string|number;loyalty_tier:string}|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>{void getMyCrmProfile().then(setProfile).catch((caught)=>setError(caught instanceof Error?caught.message:"Could not load customer profile."));},[]);
  return (
    <main className="commerce-page">
      <header><a href="/">OSS Customer Account</a></header>
      {error&&<p role="alert">{error}</p>}
      {!profile&&!error&&<p role="status">Loading customer profile…</p>}
      {profile&&<section className="commerce-grid">
        <article><span>Profile</span><h2>{profile.full_name}</h2><p>{profile.phone}</p></article>
        <article><span>Cashback wallet</span><h2>₹{(Number(profile.cashback_available)/100).toFixed(2)}</h2></article>
        <article><span>Loyalty</span><h2>{profile.loyalty_points} points</h2><p>{profile.loyalty_tier}</p></article>
        <article><span>Customer account</span><h2>My orders, bookings and support</h2><p>Central OSS account links are prepared through existing APIs.</p></article>
      </section>}
    </main>
  );
}
