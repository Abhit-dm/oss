import { useEffect, useState } from "react";
import { errorMessage } from "../../api/api-client";
import { getCurrentUser } from "../../api/auth-api";
import { cartApi, marketplaceApi, type Product } from "../../api/portal-api";
import { Footer } from "../../ui/Footer";
import { Header } from "../../ui/Header";
import { ProductCard, ProductCardSkeleton } from "../../ui/ProductCard";
import { StateMessage } from "../../ui/StateMessage";
import { TabBar } from "../../ui/TabBar";
import { usePincode } from "../../ui/pincode";
import { BusinessCTA } from "./BusinessCTA";
import { CategoryGrid } from "./CategoryGrid";
import { DeliveryPartnerCTA } from "./DeliveryPartnerCTA";
import { Hero } from "./Hero";
import { HowItWorks } from "./HowItWorks";

type LoadState =
  | { status: "loading" }
  | { status: "ready"; products: Product[] }
  | { status: "error"; message: string };

export function HomePage() {
  const pincode = usePincode();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [customer, setCustomer] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [cartError, setCartError] = useState("");

  useEffect(() => {
    getCurrentUser()
      .then(({ user }) => setCustomer(user.roles.some((role) => role.key === "customer")))
      .catch(() => setCustomer(false));
  }, []);

  useEffect(() => {
    setState({ status: "loading" });
    marketplaceApi.products(pincode ?? undefined)
      .then((result) => setState({ status: "ready", products: result.items.slice(0, 10) }))
      .catch((caught) => setState({ status: "error", message: errorMessage(caught, "Products could not be loaded.") }));
  }, [pincode]);

  async function addToCart(product: Product, variantId: string | null) {
    setAddingId(product.id);
    setNotice("");
    setCartError("");
    try {
      await cartApi.add({ businessId: product.business_id, productId: product.id, variantId, quantity: 1 });
      setNotice(`${product.name} added to your cart.`);
    } catch (caught) {
      setCartError(errorMessage(caught, "Could not add this item."));
    } finally {
      setAddingId(null);
    }
  }

  return (
    <>
      <Header />
      <main className="oss-page">
        <div className="oss-container" style={{ paddingTop: "var(--space-6)" }}>
          <Hero />

          <section className="oss-section" aria-labelledby="available-title" style={{ paddingBottom: 0 }}>
            <div className="oss-section-head">
              <div>
                <h2 id="available-title">Available now</h2>
                <p>{pincode ? `Stores delivering to ${pincode}.` : "Set your pincode to see stores that deliver to you."}</p>
              </div>
              <a className="oss-link" href="/shop">See all</a>
            </div>

            {state.status === "loading" && (
              <div className="oss-products" aria-busy="true" aria-label="Loading products">
                {Array.from({ length: 5 }, (_, index) => <ProductCardSkeleton key={index} />)}
              </div>
            )}

            {state.status === "error" && (
              <StateMessage
                kind="error"
                title="Products could not be loaded"
                action={<button type="button" className="oss-btn oss-btn-outline" onClick={() => window.location.reload()}>Try again</button>}
              >
                {state.message}
              </StateMessage>
            )}

            {state.status === "ready" && state.products.length === 0 && (
              <StateMessage
                kind="empty"
                title={pincode ? `No stores deliver to ${pincode} yet` : "No products listed yet"}
              >
                Try another pincode, or check back soon as stores join OSS.
              </StateMessage>
            )}

            {cartError && <p className="oss-alert oss-alert-error" role="alert" style={{ marginTop: "var(--space-4)" }}>{cartError}</p>}
            {notice && <p className="oss-alert oss-alert-success" role="status" style={{ marginTop: "var(--space-4)" }}>{notice}</p>}

            {state.status === "ready" && state.products.length > 0 && (
              <div className="oss-products" style={{ marginTop: "var(--space-4)" }}>
                {state.products.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    signedIn={customer}
                    adding={addingId === product.id}
                    onAdd={(variantId) => void addToCart(product, variantId)}
                  />
                ))}
              </div>
            )}
          </section>

          <div style={{ marginTop: "var(--space-10)" }}>
            <CategoryGrid />
          </div>
          <HowItWorks />
          <BusinessCTA />
          <DeliveryPartnerCTA />
        </div>
      </main>
      <Footer />
      <TabBar />
    </>
  );
}
