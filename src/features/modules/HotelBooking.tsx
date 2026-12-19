import { useEffect,useState,type FormEvent } from "react";
import { getHotels } from "../../api/auth-api";

export function HotelBookingPage() {
  const [city,setCity]=useState("");
  const [items,setItems]=useState<Array<{id:string;name:string;property_type:string;city:string|null;description:string|null}>>([]);
  const [error,setError]=useState("");
  useEffect(()=>{void getHotels().then((data)=>setItems(data.items)).catch((caught)=>setError(caught instanceof Error?caught.message:"Could not load hotels."));},[]);
  async function search(event:FormEvent){event.preventDefault();setError("");try{setItems((await getHotels(city)).items);}catch(caught){setError(caught instanceof Error?caught.message:"Could not search hotels.");}}
  return (
    <main className="commerce-page">
      <header><a href="/">OSS Hotels</a></header>
      <form className="product-form" onSubmit={search}>
        <label>Destination<input value={city} onChange={(event)=>setCity(event.target.value)} placeholder="City"/></label>
        <label>Check-in<input type="date"/></label>
        <label>Check-out<input type="date"/></label>
        <button type="submit">Search hotels</button>
      </form>
      {error&&<p role="alert">{error}</p>}
      <section className="commerce-grid">
        {items.map((item)=><article key={item.id}><span>{item.property_type}</span><h2>{item.name}</h2><p>{item.city||"Location"} · {item.description||"Approved property"}</p></article>)}
        {!items.length&&!error&&<p>No approved hotel properties found.</p>}
      </section>
    </main>
  );
}
