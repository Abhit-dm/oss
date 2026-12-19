import { useState } from "react";
import { getFleetVehicles } from "../../api/auth-api";

export function FleetPage() {
  const [businessId,setBusinessId]=useState("");
  const [items,setItems]=useState<Array<{id:string;name:string;registration_number:string;category:string;status:string}>>([]);
  const [error,setError]=useState("");
  async function load(){setError("");try{setItems((await getFleetVehicles(businessId)).items);}catch(caught){setError(caught instanceof Error?caught.message:"Could not load fleet.");}}
  return (
    <main className="commerce-page">
      <header><a href="/">OSS Fleet</a></header>
      <div className="product-form">
        <label>Business ID<input value={businessId} onChange={(event)=>setBusinessId(event.target.value)} /></label>
        <button onClick={load}>Load fleet</button>
      </div>
      {error&&<p role="alert">{error}</p>}
      <section className="commerce-grid">
        {items.map((vehicle)=><article key={vehicle.id}><span>{vehicle.category}</span><h2>{vehicle.name}</h2><p>{vehicle.registration_number}</p><strong>{vehicle.status}</strong></article>)}
        {!items.length&&!error&&<p>Enter an authorized business ID to load fleet vehicles.</p>}
      </section>
    </main>
  );
}
