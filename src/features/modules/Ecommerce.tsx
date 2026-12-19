import { useEffect,useState,type FormEvent } from "react";
import { createBusinessProduct,getBusinessProducts,getMarketplaceProducts,type AuthUser } from "../../api/auth-api";

export function MarketplacePage() {
  const [search,setSearch]=useState("");
  const [items,setItems]=useState<Array<{id:string;name:string;description:string|null;regular_price_minor:string|number;sale_price_minor:string|number|null;business_name:string}>>([]);
  const [error,setError]=useState("");
  useEffect(()=>{getMarketplaceProducts(search).then((data)=>setItems(data.items)).catch((caught)=>setError(caught instanceof Error?caught.message:"Could not load products."));},[search]);
  return (
    <main className="commerce-page">
      <header><a href="/">OSS Marketplace</a><label><span>Search</span><input value={search} onChange={(event)=>setSearch(event.target.value)} /></label></header>
      {error&&<p role="alert">{error}</p>}
      <section className="commerce-grid">
        {items.map((item)=><article key={item.id}><span>{item.business_name}</span><h2>{item.name}</h2><p>{item.description}</p><strong>₹{(Number(item.sale_price_minor??item.regular_price_minor)/100).toFixed(2)}</strong></article>)}
        {!items.length&&!error&&<p>No active marketplace products.</p>}
      </section>
    </main>
  );
}

export function ProductManagementPage({user,businessId}:{user:AuthUser;businessId:string}) {
  const [items,setItems]=useState<Array<{id:string;name:string;sku:string|null;regular_price_minor:string|number;status:string}>>([]);
  const [error,setError]=useState("");
  async function refresh(){try{setItems((await getBusinessProducts(businessId)).items);}catch(caught){setError(caught instanceof Error?caught.message:"Could not load products.");}}
  useEffect(()=>{void refresh();},[businessId]);
  async function create(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    try{
      await createBusinessProduct(businessId,{name:String(form.get("name")),description:String(form.get("description")),sku:String(form.get("sku"))||null,regularPriceMinor:Number(form.get("price"))*100,status:"draft"});
      event.currentTarget.reset();await refresh();
    }catch(caught){setError(caught instanceof Error?caught.message:"Could not create product.");}
  }
  return (
    <main className="commerce-page">
      <h1>Product management</h1><p>{user.fullName}</p>{error&&<p role="alert">{error}</p>}
      <form onSubmit={create} className="product-form">
        <label>Name<input name="name" required/></label>
        <label>SKU<input name="sku"/></label>
        <label>Regular price (₹)<input name="price" type="number" min="0" step="0.01" required/></label>
        <label>Description<textarea name="description"/></label>
        <button type="submit">Create product</button>
      </form>
      <section className="commerce-grid">{items.map((item)=><article key={item.id}><h2>{item.name}</h2><p>{item.sku||"No SKU"} · {item.status}</p><strong>₹{(Number(item.regular_price_minor)/100).toFixed(2)}</strong></article>)}</section>
    </main>
  );
}
