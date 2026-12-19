import { useEffect, useState } from "react";
import { MapPicker, type LatLng } from "../../ui/maps/MapPicker";

type Money = number | string;

export type PublicProduct = {
  id: string;
  name: string;
  description: string | null;
  regular_price_minor: Money;
  sale_price_minor: Money | null;
  tax_percent: Money;
};

export type PublicService = {
  id: string;
  name: string;
  description: string | null;
  pricing_type: string;
  regular_price_minor: Money | null;
  sale_price_minor: Money | null;
  duration_minutes: number;
  location: string | null;
};

export type PublicSiteData = {
  subdomain: string;
  name: string;
  description: string | null;
  businessKind: "product" | "service";
  templateId: string;
  content: { heading?: string; tagline?: string; phone?: string; address?: string };
  location: LatLng | null;
  products: PublicProduct[];
  services: PublicService[];
};

/** Reads the subdomain from the host (demo.oss.abhitcare.cloud) or from /site/<name> for local testing. */
export function siteSubdomainFromLocation(hostname: string, pathname: string): string | null {
  const suffix = ".oss.abhitcare.cloud";
  if (hostname.endsWith(suffix)) {
    const label = hostname.slice(0, -suffix.length);
    if (label && !label.includes(".") && label !== "www" && label !== "api") return label;
  }
  const match = /^\/site\/([a-z0-9-]+)\/?$/.exec(pathname);
  return match ? match[1]! : null;
}

export function PublicSitePage({ subdomain }: { subdomain: string }) {
  const [site, setSite] = useState<PublicSiteData | null>(null);
  const [state, setState] = useState<"loading" | "missing" | "ready" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/v1/public/sites/${encodeURIComponent(subdomain)}`, { credentials: "omit" })
      .then(async (response) => {
        if (response.status === 404) return { missing: true as const };
        if (!response.ok) throw new Error(`Request failed (${response.status})`);
        return { missing: false as const, body: (await response.json()) as { data: PublicSiteData } };
      })
      .then((result) => {
        if (cancelled) return;
        if (result.missing) {
          setState("missing");
        } else {
          setSite(result.body.data);
          setState("ready");
        }
      })
      .catch(() => {
        if (!cancelled) setState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [subdomain]);

  if (state === "loading") return <main className="site-page"><p>Loading website…</p></main>;
  if (state === "missing") return <main className="site-page"><h1>Website not found</h1><p>This website is not published yet.</p></main>;
  if (state === "error" || !site) return <main className="site-page"><h1>Website unavailable</h1><p>Try again in a moment.</p></main>;

  return site.templateId === "services-studio" ? <ServicesStudio site={site} /> : <EcommerceStore site={site} />;
}

function EcommerceStore({ site }: { site: PublicSiteData }) {
  return (
    <main className="site-page site-ecommerce">
      <header className="site-hero">
        <p className="site-kicker">{site.name}</p>
        <h1>{site.content.heading || site.name}</h1>
        {site.content.tagline && <p className="site-tagline">{site.content.tagline}</p>}
        <a className="button-primary" href="/shop">Shop on OSS</a>
      </header>
      <section className="site-section" aria-label="Products">
        <h2>Products</h2>
        {site.products.length === 0 && <p>No products are listed yet.</p>}
        <div className="site-grid">
          {site.products.map((product) => {
            const price = Number(product.sale_price_minor ?? product.regular_price_minor);
            const tax = Number(product.tax_percent);
            return (
              <article key={product.id} className="site-card">
                <h3>{product.name}</h3>
                {product.description && <p>{product.description}</p>}
                <strong>{formatRupees(price)}</strong>
                <span className="site-muted">{tax > 0 ? `+ ${tax}% tax` : "Tax included"}</span>
              </article>
            );
          })}
        </div>
      </section>
      <SiteContact site={site} />
    </main>
  );
}

function ServicesStudio({ site }: { site: PublicSiteData }) {
  return (
    <main className="site-page site-services">
      <header className="site-hero">
        <p className="site-kicker">{site.name}</p>
        <h1>{site.content.heading || site.name}</h1>
        {site.content.tagline && <p className="site-tagline">{site.content.tagline}</p>}
        <a className="button-primary" href="/services">Book a service on OSS</a>
      </header>
      <section className="site-section" aria-label="Services">
        <h2>Services</h2>
        {site.services.length === 0 && <p>No services are listed yet.</p>}
        <div className="site-grid">
          {site.services.map((service) => {
            const price = service.regular_price_minor === null ? null : Number(service.sale_price_minor ?? service.regular_price_minor);
            return (
              <article key={service.id} className="site-card">
                <h3>{service.name}</h3>
                {service.description && <p>{service.description}</p>}
                <strong>{price === null ? "Price on request" : formatRupees(price)}</strong>
                <span className="site-muted">{service.duration_minutes} min{service.location ? ` · ${service.location}` : ""}</span>
              </article>
            );
          })}
        </div>
      </section>
      <SiteContact site={site} />
    </main>
  );
}

function SiteContact({ site }: { site: PublicSiteData }) {
  return (
    <section className="site-section" aria-label="Contact">
      <h2>Contact</h2>
      {site.content.phone && <p>Phone: <a href={`tel:${site.content.phone}`}>{site.content.phone}</a></p>}
      {site.content.address && <p>{site.content.address}</p>}
      {site.location && <MapPicker value={site.location} label={`Map of ${site.name}`} height={280} />}
    </section>
  );
}

export function formatRupees(minor: number): string {
  return `₹${(minor / 100).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}
