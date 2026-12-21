import { useEffect, useState } from "react";
import type { LatLng } from "../../ui/maps/MapPicker";
import { SubdomainSite } from "./SubdomainSite";

type Money = number | string;

export type PublicProduct = {
  id: string;
  name: string;
  description: string | null;
  regular_price_minor: Money;
  sale_price_minor: Money | null;
  tax_percent: Money;
  stock_quantity: number;
  image_id: string | null;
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
  businessId: string;
  name: string;
  description: string | null;
  businessKind: "product" | "service";
  templateId: string;
  templateLayout: "grid" | "showcase" | "minimal" | "menu" | "list" | "feature" | string;
  accent: string;
  logoUrl: string | null;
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

  return <SubdomainSite site={site} />;
}
