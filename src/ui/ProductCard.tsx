import { ShoppingCart } from "lucide-react";
import { rupees } from "../api/api-client";
import type { Product } from "../api/portal-api";

/**
 * Product tile used on the homepage and in the shop. Shows the first photo when the product has one,
 * otherwise the first letter of the name.
 */
export function ProductCard({
  product,
  signedIn,
  adding,
  onAdd,
}: {
  product: Product;
  signedIn: boolean;
  adding: boolean;
  onAdd: () => void;
}) {
  const hasSale = product.sale_price_minor !== null && product.sale_price_minor !== undefined;
  const tax = Number(product.tax_percent ?? 0);

  return (
    <article className="oss-product">
      <div className="oss-product-media" role={product.image_id ? undefined : "img"} aria-label={product.image_id ? undefined : `${product.name} (no photo yet)`}>
        {product.image_id
          ? <img src={`/api/v1/product-images/${product.image_id}`} alt={product.name} loading="lazy" />
          : product.name.slice(0, 1).toUpperCase()}
      </div>
      <div className="oss-product-body">
        <h3>{product.name}</h3>
        <span className="oss-product-store">{product.business_name ?? "Local store"}</span>
        <span className="oss-pill oss-pill-cod" style={{ alignSelf: "flex-start", marginTop: 4 }}>COD available</span>
        <div className="oss-price-row">
          <span className="oss-price">{rupees(hasSale ? product.sale_price_minor! : product.regular_price_minor)}</span>
          {hasSale && <span className="oss-price-was">{rupees(product.regular_price_minor)}</span>}
        </div>
        <span className="oss-unit">{tax > 0 ? `Incl. ${tax}% GST` : "Price per item"}</span>
      </div>
      {signedIn ? (
        <button type="button" className="oss-btn oss-btn-primary" disabled={adding} onClick={onAdd}>
          <ShoppingCart size={16} aria-hidden="true" /> {adding ? "Adding…" : "Add to cart"}
        </button>
      ) : (
        <a className="oss-btn oss-btn-outline" href="/login">Sign in to buy</a>
      )}
    </article>
  );
}

/** Placeholder shown while products load. Same size as a card, so nothing jumps. */
export function ProductCardSkeleton() {
  return (
    <div className="oss-product oss-skeleton-card" aria-hidden="true">
      <div className="oss-product-media oss-skeleton" style={{ border: 0 }} />
      <div className="oss-product-body" style={{ gap: 8 }}>
        <div className="oss-skeleton" style={{ height: 14, width: "85%" }} />
        <div className="oss-skeleton" style={{ height: 12, width: "55%" }} />
        <div className="oss-skeleton" style={{ height: 18, width: "40%", marginTop: 8 }} />
      </div>
      <div className="oss-skeleton" style={{ height: 44 }} />
    </div>
  );
}
