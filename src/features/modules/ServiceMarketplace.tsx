import { useEffect,useState } from "react";
import { getServices } from "../../api/auth-api";

export function ServiceMarketplacePage() {
  const [items,setItems]=useState<Array<{id:string;name:string;description:string|null;regular_price_minor:string|number|null;sale_price_minor:string|number|null;duration_minutes:number;business_name?:string}>>([]);
  const [error,setError]=useState("");
  useEffect(()=>{void getServices().then((data)=>setItems(data.items)).catch((caught)=>setError(caught instanceof Error?caught.message:"Could not load services."));},[]);
  return (
    <main className="commerce-page">
      <header><a href="/">OSS Services</a></header>
      {error&&<p role="alert">{error}</p>}
      <section className="commerce-grid">
        {items.map((item)=><article key={item.id}>
          <span>{item.business_name||"OSS service provider"}</span>
          <h2>{item.name}</h2>
          <p>{item.description||"Service details available from the provider."}</p>
          {item.duration_minutes&&<small>{item.duration_minutes} minutes</small>}
          {(item.sale_price_minor||item.regular_price_minor)&&<strong>₹{(Number(item.sale_price_minor||item.regular_price_minor)/100).toFixed(2)}</strong>}
        </article>)}
        {!items.length&&!error&&<p>No published services.</p>}
      </section>
    </main>
  );
}
