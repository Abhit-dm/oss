import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { errorMessage, rupees } from "../../api/api-client";
import { businessApi, type ProductVariant } from "../../api/portal-api";

const MAX_PHOTOS = 6;

type PhotoRef = { id: string };

/** Photos and variants for one product. Shown under the product row when the owner opens it. */
export function ProductMedia({ businessId, productId, productName }: { businessId: string; productId: string; productName: string }) {
  const [photos, setPhotos] = useState<PhotoRef[] | null>(null);
  const [variants, setVariants] = useState<ProductVariant[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    try {
      const [photoResult, variantResult] = await Promise.all([
        businessApi.productImages(businessId, productId),
        businessApi.productVariants(businessId, productId),
      ]);
      setPhotos(photoResult.items);
      setVariants(variantResult.items);
    } catch (caught) {
      setError(errorMessage(caught, "Could not load photos and variants."));
    }
  }

  useEffect(() => {
    void refresh();
  }, [businessId, productId]);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await businessApi.uploadProductImage(businessId, productId, file);
      setNotice("Photo added.");
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "The photo could not be uploaded."));
    } finally {
      setBusy(false);
    }
  }

  async function removePhoto(imageId: string) {
    setError("");
    setNotice("");
    try {
      await businessApi.deleteProductImage(businessId, productId, imageId);
      setNotice("Photo removed.");
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not remove the photo."));
    }
  }

  async function addVariant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const priceText = String(data.get("price") ?? "").trim();
    setError("");
    setNotice("");
    try {
      await businessApi.createVariant(businessId, productId, {
        name: String(data.get("name") ?? "").trim(),
        sku: String(data.get("sku") ?? "").trim() || null,
        priceMinor: priceText ? Math.round(Number(priceText) * 100) : null,
        stockQuantity: Number(data.get("stock") ?? 0),
      });
      form.reset();
      setNotice("Variant added.");
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not add the variant."));
    }
  }

  async function changeVariant(variant: ProductVariant, changes: Record<string, unknown>, message: string) {
    setError("");
    setNotice("");
    try {
      await businessApi.updateVariant(businessId, productId, variant.id, changes);
      setNotice(message);
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not update the variant."));
    }
  }

  return (
    <div className="oss-media" aria-label={`Photos and variants for ${productName}`}>
      {error && <p className="oss-alert oss-alert-error" role="alert">{error}</p>}
      {notice && <p className="oss-alert oss-alert-success" role="status">{notice}</p>}

      <section className="oss-media-section" aria-labelledby={`photos-${productId}`}>
        <h3 id={`photos-${productId}`}>Photos</h3>
        <p className="oss-muted">JPEG, PNG or WebP, up to 2 MB each, up to {MAX_PHOTOS}. The first photo shows in the shop.</p>
        <div className="oss-media-grid">
          {photos?.map((photo, index) => (
            <figure key={photo.id} className="oss-media-photo">
              <img src={`/api/v1/product-images/${photo.id}`} alt={`${productName} photo ${index + 1}`} loading="lazy" />
              <button type="button" className="oss-link" onClick={() => void removePhoto(photo.id)}>Remove</button>
            </figure>
          ))}
          {photos && photos.length === 0 && <p className="oss-muted">No photos yet. Products with photos sell better.</p>}
        </div>
        {photos && photos.length < MAX_PHOTOS && (
          <label className="oss-btn oss-btn-outline oss-media-upload">
            {busy ? "Uploading…" : "Add a photo"}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="oss-sr-only" onChange={(event) => void upload(event)} disabled={busy} />
          </label>
        )}
      </section>

      <section className="oss-media-section" aria-labelledby={`variants-${productId}`}>
        <h3 id={`variants-${productId}`}>Variants</h3>
        <p className="oss-muted">Sizes, flavours or colours, each with its own stock and optional price. Leave the price empty to use the product price.</p>
        {variants && variants.length > 0 && (
          <div style={{ overflowX: "auto" }}>
            <table className="oss-table">
              <thead>
                <tr><th>Variant</th><th>SKU</th><th className="num">Price</th><th className="num">Stock</th><th>Shop</th></tr>
              </thead>
              <tbody>
                {variants.map((variant) => (
                  <tr key={variant.id}>
                    <td><strong>{variant.name}</strong></td>
                    <td className="oss-muted">{variant.sku ?? "—"}</td>
                    <td className="num">{variant.price_minor !== null ? rupees(variant.price_minor) : "Product price"}</td>
                    <td className="num">
                      <input
                        className="oss-input oss-media-stock"
                        type="number"
                        min={0}
                        defaultValue={variant.stock_quantity}
                        aria-label={`Stock for ${variant.name}`}
                        onBlur={(event) => {
                          const next = Number(event.target.value);
                          if (Number.isInteger(next) && next >= 0 && next !== variant.stock_quantity) {
                            void changeVariant(variant, { stockQuantity: next }, `Stock for ${variant.name} updated.`);
                          }
                        }}
                      />
                    </td>
                    <td>
                      <button type="button" className="oss-link" onClick={() => void changeVariant(variant, { active: !variant.active }, variant.active ? `${variant.name} hidden from the shop.` : `${variant.name} is live in the shop.`)}>
                        {variant.active ? "Hide" : "Show"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <form className="oss-form-grid" onSubmit={addVariant} style={{ marginTop: 12 }}>
          <label className="oss-field">Name<input name="name" required maxLength={120} placeholder="For example, 500 g" /></label>
          <label className="oss-field">SKU (optional)<input name="sku" maxLength={60} /></label>
          <label className="oss-field">Price (₹, optional)<input name="price" type="number" min="0" step="0.01" /></label>
          <label className="oss-field">Stock<input name="stock" type="number" min="0" max="100000" step="1" defaultValue="0" required /></label>
          <button type="submit" className="oss-btn oss-btn-primary">Add variant</button>
        </form>
      </section>
    </div>
  );
}
