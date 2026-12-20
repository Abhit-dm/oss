import { useEffect, useState, type FormEvent } from "react";
import { errorMessage, rupees } from "../../api/api-client";
import { businessApi, type Product } from "../../api/portal-api";
import { ProductMedia } from "./ProductMedia";

type ProductStatus = "draft" | "active" | "inactive" | "archived";

const statusLabel: Record<string, string> = {
  active: "Live",
  draft: "Draft",
  inactive: "Hidden",
  archived: "Archived",
};

const statusTone: Record<string, string> = {
  active: "oss-pill oss-pill-cod",
  draft: "oss-pill oss-pill-plan",
  inactive: "oss-pill oss-pill",
  archived: "oss-pill oss-pill",
};

/** Product catalogue: add, edit price and tax inline, publish or hide. */
export function ProductsPanel({ businessId }: { businessId: string }) {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [mediaId, setMediaId] = useState<string | null>(null);
  const hiddenStatus: ProductStatus = "inactive";
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function refresh() {
    try {
      setProducts((await businessApi.products(businessId)).items);
    } catch (caught) {
      setError(errorMessage(caught, "Could not load products."));
    }
  }

  useEffect(() => {
    setEditingId(null);
    setMediaId(null);
    void refresh();
  }, [businessId]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setError("");
    setNotice("");
    try {
      await businessApi.createProduct(businessId, {
        name: String(form.get("name")).trim(),
        sku: String(form.get("sku")).trim() || null,
        description: String(form.get("description")).trim() || null,
        regularPriceMinor: Math.round(Number(form.get("price")) * 100),
        taxPercent: Number(form.get("tax") || 0),
        status: String(form.get("publish")) === "on" ? "active" : "draft",
      });
      formElement.reset();
      setNotice("Product added.");
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not add the product."));
    }
  }

  async function update(product: Product, changes: Record<string, unknown>, message: string) {
    setError("");
    setNotice("");
    try {
      await businessApi.updateProduct(businessId, product.id, changes);
      setNotice(message);
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not update the product."));
    }
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>, product: Product) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await update(
      product,
      {
        name: String(form.get("name")).trim(),
        regularPriceMinor: Math.round(Number(form.get("price")) * 100),
        taxPercent: Number(form.get("tax") || 0),
        description: String(form.get("description")).trim() || null,
        stockQuantity: Math.max(0, Math.round(Number(form.get("stock") || 0))),
        lowStockThreshold: Math.max(0, Math.round(Number(form.get("lowStock") || 0))),
      },
      "Product saved.",
    );
    setEditingId(null);
  }

  return (
    <section className="oss-card" aria-labelledby="products-title">
      <div className="oss-page-head" style={{ marginBottom: 6 }}>
        <h2 id="products-title" className="oss-section-title" style={{ margin: 0 }}>Products & prices</h2>
        <span className="oss-muted">{products?.length ?? 0} products</span>
      </div>
      {error && <p className="oss-alert oss-alert-error" role="alert">{error}</p>}
      {notice && <p className="oss-alert oss-alert-success" role="status">{notice}</p>}

      <details style={{ marginBottom: 18 }}>
        <summary style={{ cursor: "pointer", fontWeight: 700, color: "#2f664c" }}>+ Add a product</summary>
        <form className="oss-form-grid" style={{ marginTop: 14 }} onSubmit={create}>
          <label className="oss-field">Name<input name="name" required maxLength={160} /></label>
          <label className="oss-field">SKU (optional)<input name="sku" maxLength={80} /></label>
          <label className="oss-field">Price (₹)<input name="price" type="number" min="0" step="0.01" required /></label>
          <label className="oss-field">GST %<input name="tax" type="number" min="0" max="100" step="0.01" defaultValue="0" /></label>
          <label className="oss-field oss-wide">Description<textarea name="description" rows={2} maxLength={5000} /></label>
          <label className="oss-field" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <input type="checkbox" name="publish" defaultChecked /> Publish to the shop now
          </label>
          <button type="submit" className="oss-btn oss-btn-primary">Add product</button>
        </form>
      </details>

      {products === null && <p role="status">Loading products…</p>}
      {products && !products.length && (
        <div className="oss-empty">
          <strong>No products yet.</strong>
          <p>Add your first product above. Published products appear in the OSS shop.</p>
        </div>
      )}
      {products && products.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table className="oss-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>SKU</th>
                <th className="num">Price</th>
                <th className="num">GST</th>
                <th className="num">Stock</th>
                <th>Status</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {products.map((product) => (
                <ProductRow
                  key={product.id}
                  product={product}
                  editing={editingId === product.id}
                  mediaOpen={mediaId === product.id}
                  businessId={businessId}
                  onMedia={() => setMediaId(mediaId === product.id ? null : product.id)}
                  onEdit={() => setEditingId(editingId === product.id ? null : product.id)}
                  onSaveEdit={(event) => void saveEdit(event, product)}
                  onToggle={() => void update(product, { status: product.status === "active" ? hiddenStatus : "active" }, product.status === "active" ? "Product hidden from the shop." : "Product is live in the shop.")}
                  onArchive={() => void update(product, { status: "archived" }, "Product archived.")}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function ProductRow({
  product,
  businessId,
  editing,
  mediaOpen,
  onMedia,
  onEdit,
  onSaveEdit,
  onToggle,
  onArchive,
}: {
  product: Product;
  businessId: string;
  editing: boolean;
  mediaOpen: boolean;
  onMedia: () => void;
  onEdit: () => void;
  onSaveEdit: (event: FormEvent<HTMLFormElement>) => void;
  onToggle: () => void;
  onArchive: () => void;
}) {
  const price = Number(product.regular_price_minor) / 100;
  return (
    <>
      <tr>
        <td><strong>{product.name}</strong></td>
        <td className="oss-muted">{product.sku ?? "—"}</td>
        <td className="num">{rupees(product.regular_price_minor)}</td>
        <td className="num">{product.tax_percent ?? 0}%</td>
        <td className="num">
          <span className={Number(product.stock_quantity ?? 0) <= Number(product.low_stock_threshold ?? 0) ? "oss-stock-low" : ""}>
            {product.stock_quantity ?? 0}
          </span>
          {Number(product.stock_quantity ?? 0) <= Number(product.low_stock_threshold ?? 0) && <div className="oss-muted">Low stock</div>}
        </td>
        <td><span className={statusTone[product.status] ?? "oss-pill"}>{statusLabel[product.status] ?? product.status}</span></td>
        <td>
          <div className="oss-actions">
            <button type="button" className="oss-link" onClick={onEdit}>{editing ? "Close" : "Edit"}</button>
            <button type="button" className="oss-link" aria-expanded={mediaOpen} onClick={onMedia}>{mediaOpen ? "Close photos" : "Photos & variants"}</button>
            {product.status !== "archived" && (
              <button type="button" className="oss-link" onClick={onToggle}>
                {product.status === "active" ? "Hide" : "Publish"}
              </button>
            )}
            {product.status !== "archived" && (
              <button type="button" className="oss-btn oss-btn-outline" onClick={onArchive} style={{ padding: "4px 10px", fontSize: 12 }}>
                Archive
              </button>
            )}
          </div>
        </td>
      </tr>
      {editing && (
        <tr>
          <td colSpan={7}>
            <form className="oss-form-grid" onSubmit={onSaveEdit}>
              <label className="oss-field">Name<input name="name" defaultValue={product.name} required /></label>
              <label className="oss-field">Price (₹)<input name="price" type="number" min="0" step="0.01" defaultValue={price} required /></label>
              <label className="oss-field">GST %<input name="tax" type="number" min="0" max="100" step="0.01" defaultValue={product.tax_percent ?? 0} /></label>
              <label className="oss-field">Stock<input name="stock" type="number" min="0" step="1" defaultValue={product.stock_quantity ?? 0} /></label>
              <label className="oss-field">Warn me below<input name="lowStock" type="number" min="0" step="1" defaultValue={product.low_stock_threshold ?? 5} /></label>
              <label className="oss-field oss-wide">Description<textarea name="description" rows={2} defaultValue={product.description ?? ""} /></label>
              <button type="submit" className="oss-btn oss-btn-primary">Save changes</button>
            </form>
          </td>
        </tr>
      )}
      {mediaOpen && (
        <tr>
          <td colSpan={7}>
            <ProductMedia businessId={businessId} productId={product.id} productName={product.name} />
          </td>
        </tr>
      )}
    </>
  );
}
