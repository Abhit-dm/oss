import { useEffect, useState } from "react";
import { ShoppingCart } from "lucide-react";
import { rupees } from "../api/api-client";
import { marketplaceApi, type Product, type ProductVariant } from "../api/portal-api";

/**
 * Product tile used on the homepage and in the shop. Shows the first photo when the product has one,
 * otherwise the first letter of the name. Products with variants show a picker; the chosen variant's
 * price and stock replace the product's own.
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
  onAdd: (variantId: string | null) => void;
}) {
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [variantId, setVariantId] = useState<string | null>(null);
  const [variantsLoaded, setVariantsLoaded] = useState(false);
  const hasVariants = Number(product.variant_count ?? 0) > 0;

  useEffect(() => {
    if (!hasVariants) return;
    let active = true;
    marketplaceApi.variants(product.id)
      .then((data) => {
        if (!active) return;
        setVariants(data.items);
        setVariantsLoaded(true);
        const firstInStock = data.items.find((variant) => variant.stock_quantity > 0) ?? data.items[0];
        setVariantId(firstInStock?.id ?? null);
      })
      .catch(() => {
        if (active) {
          setVariants([]);
          setVariantsLoaded(true);
        }
      });
    return () => {
      active = false;
    };
  }, [product.id, hasVariants]);

  const selected = variants.find((variant) => variant.id === variantId) ?? null;
  const price = selected?.price_minor ?? (selected ? product.regular_price_minor : null);
  const hasSale = !selected && product.sale_price_minor !== null && product.sale_price_minor !== undefined;
  const tax = Number(product.tax_percent ?? 0);
  const loadingOptions = hasVariants && !variantsLoaded;
  const outOfStock = hasVariants ? !selected || selected.stock_quantity <= 0 : false;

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
          <span className="oss-price">{rupees(price ?? (hasSale ? product.sale_price_minor! : product.regular_price_minor))}</span>
          {hasSale && <span className="oss-price-was">{rupees(product.regular_price_minor)}</span>}
        </div>
        <span className="oss-unit">{tax > 0 ? `Incl. ${tax}% GST` : "Price per item"}</span>
        {hasVariants && variants.length > 0 && (
          <>
            <label className="oss-sr-only" htmlFor={`variant-${product.id}`}>Choose an option for {product.name}</label>
            <select
              id={`variant-${product.id}`}
              className="oss-input"
              value={variantId ?? ""}
              onChange={(event) => setVariantId(event.target.value)}
              style={{ marginTop: 6 }}
            >
              {variants.map((variant) => (
                <option key={variant.id} value={variant.id} disabled={variant.stock_quantity <= 0}>
                  {variant.name}{variant.stock_quantity <= 0 ? " (out of stock)" : ""}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
      {signedIn ? (
        <button
          type="button"
          className="oss-btn oss-btn-primary"
          disabled={adding || loadingOptions || outOfStock}
          onClick={() => onAdd(hasVariants ? variantId : null)}
        >
          <ShoppingCart size={16} aria-hidden="true" />{" "}
          {loadingOptions ? "Loading options…" : outOfStock ? "Out of stock" : adding ? "Adding…" : "Add to cart"}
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
