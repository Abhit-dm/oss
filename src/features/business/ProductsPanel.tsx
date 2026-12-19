import { useEffect, useState, type FormEvent } from "react";
import { errorMessage, rupees } from "../../api/api-client";
import { businessApi, type Product } from "../../api/portal-api";

type ProductStatus = "draft" | "active" | "inactive" | "archived";

const statusLabel: Record<string, string> = {
  active: "Live",
  draft: "Draft",
  inactive: "Hidden",
  archived: "Archived",
};

const statusTone: Record<string, string> = {
  active: "ui-pill ui-pill-ok",
  draft: "ui-pill ui-pill-warn",
  inactive: "ui-pill ui-pill-off",
  archived: "ui-pill ui-pill-off",
};

/** Product catalogue: add, edit price and tax inline, publish or hide. */
export function ProductsPanel({ businessId }: { businessId: string }) {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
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
    void refresh();
  }, [businessId]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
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
      event.currentTarget.reset();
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
      },
      "Product saved.",
    );
    setEditingId(null);
  }

  return (
    <section className="ui-card" aria-labelledby="products-title">
      <div className="ui-page-head" style={{ marginBottom: 6 }}>
        <h2 id="products-title" className="ui-section-title" style={{ margin: 0 }}>Products & prices</h2>
        <span className="ui-muted">{products?.length ?? 0} products</span>
      </div>
      {error && <p className="ui-alert ui-alert-error" role="alert">{error}</p>}
      {notice && <p className="ui-alert ui-alert-ok" role="status">{notice}</p>}

      <details style={{ marginBottom: 18 }}>
        <summary style={{ cursor: "pointer", fontWeight: 700, color: "#2f664c" }}>+ Add a product</summary>
        <form className="ui-form-grid" style={{ marginTop: 14 }} onSubmit={create}>
          <label className="ui-field">Name<input name="name" required maxLength={160} /></label>
          <label className="ui-field">SKU (optional)<input name="sku" maxLength={80} /></label>
          <label className="ui-field">Price (₹)<input name="price" type="number" min="0" step="0.01" required /></label>
          <label className="ui-field">GST %<input name="tax" type="number" min="0" max="100" step="0.01" defaultValue="0" /></label>
          <label className="ui-field ui-wide">Description<textarea name="description" rows={2} maxLength={5000} /></label>
          <label className="ui-field" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <input type="checkbox" name="publish" defaultChecked /> Publish to the shop now
          </label>
          <button type="submit" className="ui-btn">Add product</button>
        </form>
      </details>

      {products === null && <p role="status">Loading products…</p>}
      {products && !products.length && (
        <div className="ui-empty">
          <strong>No products yet.</strong>
          <p>Add your first product above. Published products appear in the OSS shop.</p>
        </div>
      )}
      {products && products.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table className="ui-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>SKU</th>
                <th className="num">Price</th>
                <th className="num">GST</th>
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
  editing,
  onEdit,
  onSaveEdit,
  onToggle,
  onArchive,
}: {
  product: Product;
  editing: boolean;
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
        <td className="ui-muted">{product.sku ?? "—"}</td>
        <td className="num">{rupees(product.regular_price_minor)}</td>
        <td className="num">{product.tax_percent ?? 0}%</td>
        <td><span className={statusTone[product.status] ?? "ui-pill"}>{statusLabel[product.status] ?? product.status}</span></td>
        <td>
          <div className="ui-actions">
            <button type="button" className="ui-link" onClick={onEdit}>{editing ? "Close" : "Edit"}</button>
            {product.status !== "archived" && (
              <button type="button" className="ui-link" onClick={onToggle}>
                {product.status === "active" ? "Hide" : "Publish"}
              </button>
            )}
            {product.status !== "archived" && (
              <button type="button" className="ui-btn ui-btn-danger" onClick={onArchive} style={{ padding: "4px 10px", fontSize: 12 }}>
                Archive
              </button>
            )}
          </div>
        </td>
      </tr>
      {editing && (
        <tr>
          <td colSpan={6}>
            <form className="ui-form-grid" onSubmit={onSaveEdit}>
              <label className="ui-field">Name<input name="name" defaultValue={product.name} required /></label>
              <label className="ui-field">Price (₹)<input name="price" type="number" min="0" step="0.01" defaultValue={price} required /></label>
              <label className="ui-field">GST %<input name="tax" type="number" min="0" max="100" step="0.01" defaultValue={product.tax_percent ?? 0} /></label>
              <label className="ui-field ui-wide">Description<textarea name="description" rows={2} defaultValue={product.description ?? ""} /></label>
              <button type="submit" className="ui-btn">Save changes</button>
            </form>
          </td>
        </tr>
      )}
    </>
  );
}
