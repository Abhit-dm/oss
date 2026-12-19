import { useEffect, useState } from "react";

export const websiteTemplates = [
  { id:"fashion", name:"Atelier Fashion", category:"Fashion", description:"Editorial fashion storefront", layout:"editorial" },
  { id:"grocery", name:"Fresh Market", category:"Grocery", description:"Bright produce and grocery marketplace", layout:"market" },
  { id:"electronics", name:"TechGrid", category:"Electronics", description:"Structured technology showroom", layout:"grid" },
  { id:"jewellery", name:"Vela Jewel", category:"Jewellery", description:"Luxury jewellery showcase", layout:"luxury" },
  { id:"restaurant", name:"Saffron Table", category:"Restaurant", description:"Photographic restaurant experience", layout:"restaurant" },
  { id:"beauty", name:"Bloom Spa", category:"Beauty", description:"Premium wellness service layout", layout:"wellness" },
  { id:"healthcare", name:"CarePoint", category:"Healthcare", description:"Clear trustworthy clinic layout", layout:"clinical" },
  { id:"events", name:"Luma Stories", category:"Events", description:"Visual event and photography portfolio", layout:"portfolio" },
  { id:"home-services", name:"HomeHero", category:"Home Services", description:"Professional local service marketplace", layout:"services" },
  { id:"professional", name:"Northstar Business", category:"Professional", description:"Modern professional services website", layout:"corporate" },
] as const;

export type TemplateId = typeof websiteTemplates[number]["id"];

export function TemplatePreview({ templateId, businessName="Your Business", compact=false, heading }: {
  templateId:TemplateId; businessName?:string; compact?:boolean; heading?:string;
}) {
  const template = websiteTemplates.find((item)=>item.id===templateId)!;
  const layoutClass = `template-${template.layout}`;
  return (
    <article className={`template-preview ${layoutClass} ${compact?"compact":""}`}>
      <nav><strong>{businessName}</strong><span>Services&nbsp;&nbsp; About&nbsp;&nbsp; Contact</span></nav>
      <section className="template-hero">
        <div><small>{template.category}</small><h2>{heading || template.name}</h2><p>{template.description}</p><button>Explore</button></div>
        <div className="template-art" aria-hidden="true"><span /></div>
      </section>
      <section className="template-features">
        <div><b>Featured</b><span>Curated collection</span></div>
        <div><b>About</b><span>Our story and promise</span></div>
        <div><b>Contact</b><span>Talk to our team</span></div>
      </section>
    </article>
  );
}

export function WebsiteBuilderPage() {
  const [selected,setSelected] = useState<TemplateId>("fashion");
  const [filter,setFilter] = useState("All");
  const [heading,setHeading] = useState("Everything, thoughtfully selected.");
  const [viewport,setViewport] = useState<"desktop"|"tablet"|"mobile">("desktop");
  const [saved,setSaved] = useState("");
  useEffect(()=>{ setSaved(""); },[selected,heading]);
  const templates = filter==="All" ? websiteTemplates : websiteTemplates.filter((item)=>item.category===filter);
  return (
    <main className="website-builder">
      <aside className="builder-sidebar">
        <a className="auth-brand" href="/">OSS <span>Website Builder</span></a>
        <h1>Choose a template</h1>
        <label>Category
          <select value={filter} onChange={(event)=>setFilter(event.target.value)}>
            <option>All</option>{websiteTemplates.map((item)=><option key={item.category}>{item.category}</option>)}
          </select>
        </label>
        <div className="template-list">
          {templates.map((template)=><button className={selected===template.id?"selected":""} key={template.id} onClick={()=>setSelected(template.id)}>
            <b>{template.name}</b><small>{template.category}</small>
          </button>)}
        </div>
      </aside>
      <section className="builder-workspace">
        <header>
          <div className="viewport-switch">
            {(["desktop","tablet","mobile"] as const).map((item)=><button className={viewport===item?"selected":""} key={item} onClick={()=>setViewport(item)}>{item}</button>)}
          </div>
          <div><button onClick={()=>setSaved("Draft saved locally.")}>Save draft</button><button className="button-primary" onClick={()=>setSaved("Publishing requires the connected OSS API.")}>Publish changes</button></div>
        </header>
        {saved && <p className="builder-status" role="status">{saved}</p>}
        <div className={`preview-frame ${viewport}`}>
          <TemplatePreview templateId={selected} compact={viewport==="mobile"} heading={heading} />
        </div>
        <div className="builder-editor">
          <label>Main heading<input value={heading} onChange={(event)=>setHeading(event.target.value)} /></label>
          <label>Primary color<input type="color" defaultValue="#1d4ed8" /></label>
        </div>
      </section>
    </main>
  );
}
