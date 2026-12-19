import { useEffect,useState } from "react";
import { getCustomerInvoices } from "../../api/auth-api";

export function BillingPage() {
  const [items,setItems]=useState<Array<{id:string;invoice_number:string;grand_total_minor:string|number;paid_minor:string|number;status:string;invoice_date:string}>>([]);
  const [error,setError]=useState("");
  useEffect(()=>{void getCustomerInvoices().then((data)=>setItems(data.items)).catch((caught)=>setError(caught instanceof Error?caught.message:"Could not load invoices."));},[]);
  return (
    <main className="commerce-page">
      <header><a href="/">OSS Billing</a></header>
      {error&&<p role="alert">{error}</p>}
      <section className="commerce-grid">
        {items.map((item)=><article key={item.id}><span>{item.invoice_number}</span><h2>₹{(Number(item.grand_total_minor)/100).toFixed(2)}</h2><p>{item.status} · paid ₹{(Number(item.paid_minor)/100).toFixed(2)}</p></article>)}
        {!items.length&&!error&&<p>No customer invoices found.</p>}
      </section>
    </main>
  );
}
