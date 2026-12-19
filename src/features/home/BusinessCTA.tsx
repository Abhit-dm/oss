import { Check } from "lucide-react";

const benefits = [
  "List products with prices and GST",
  "Choose the pincodes you deliver to",
  "Publish a website with your details and map location",
  "Receive cash-on-delivery orders from nearby customers",
];

/** Section for shop owners. Its primary button is the only primary action here. */
export function BusinessCTA() {
  return (
    <section className="oss-section" aria-labelledby="business-title" style={{ paddingTop: 0 }}>
      <div className="oss-cta oss-cta-business">
        <div className="oss-cta-row" style={{ alignItems: "center" }}>
          <div style={{ display: "grid", gap: "var(--space-3)" }}>
            <span className="oss-pill" style={{ alignSelf: "flex-start", background: "#ffffff", color: "var(--color-primary)" }}>For businesses</span>
            <h2 id="business-title">Sell to customers on your street</h2>
            <p className="oss-muted">Set up your store in about ten minutes and start taking orders.</p>
            <div className="oss-cta-price">
              <strong>₹999</strong>
              <span className="oss-pill oss-pill-plan">Business plan, paid in cash</span>
            </div>
          </div>
          <div style={{ display: "grid", gap: "var(--space-4)" }}>
            <ul>
              {benefits.map((benefit) => (
                <li key={benefit}><Check size={18} aria-hidden="true" />{benefit}</li>
              ))}
            </ul>
            <div className="oss-cta-actions">
              <a className="oss-btn oss-btn-primary" href="/register-business">Register your business</a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
