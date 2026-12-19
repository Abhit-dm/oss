import { useState,type FormEvent } from "react";
import { searchBusSchedules } from "../../api/auth-api";

export function BusBookingPage() {
  const [from,setFrom]=useState("");
  const [to,setTo]=useState("");
  const [date,setDate]=useState("");
  const [items,setItems]=useState<Array<{id:string;departure_at:string;arrival_at:string;operator_name:string;display_name:string;bus_type:string;origin:string;destination:string}>>([]);
  const [error,setError]=useState("");
  async function search(event:FormEvent) {
    event.preventDefault(); setError("");
    try{setItems((await searchBusSchedules(from,to,date)).items);}catch(caught){setError(caught instanceof Error?caught.message:"Could not search bus schedules.");}
  }
  return (
    <main className="commerce-page">
      <header><a href="/">OSS Bus Reservations</a></header>
      <form className="product-form" onSubmit={search}>
        <label>From<input value={from} onChange={(event)=>setFrom(event.target.value)} required/></label>
        <label>To<input value={to} onChange={(event)=>setTo(event.target.value)} required/></label>
        <label>Journey date<input type="date" value={date} onChange={(event)=>setDate(event.target.value)} required/></label>
        <button type="submit">Search buses</button>
      </form>
      {error&&<p role="alert">{error}</p>}
      <section className="commerce-grid">
        {items.map((item)=><article key={item.id}>
          <span>{item.operator_name}</span><h2>{item.display_name}</h2>
          <p>{item.bus_type} · {item.origin} to {item.destination}</p>
          <strong>{new Date(item.departure_at).toLocaleString()} – {new Date(item.arrival_at).toLocaleString()}</strong>
        </article>)}
        {!items.length&&!error&&<p>No search performed or no published schedules found.</p>}
      </section>
    </main>
  );
}
