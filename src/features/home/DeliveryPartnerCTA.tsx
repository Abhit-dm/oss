import { Bike, Route, UserCheck } from "lucide-react";

const steps = [
  { title: "Sign in and add your details", icon: UserCheck },
  { title: "OSS verifies your profile", icon: Route },
  { title: "Go online and accept routes", icon: Bike },
];

/** Section for delivery partners. Secondary action only, so it never competes with the business section. */
export function DeliveryPartnerCTA() {
  return (
    <section className="oss-section" aria-labelledby="delivery-title" style={{ paddingTop: 0 }}>
      <div className="oss-cta oss-cta-delivery">
        <div className="oss-cta-row" style={{ alignItems: "center" }}>
          <div style={{ display: "grid", gap: "var(--space-3)" }}>
            <span className="oss-pill" style={{ alignSelf: "flex-start", background: "#ffffff", color: "var(--color-warning)" }}>For delivery partners</span>
            <h2 id="delivery-title">Deliver in your area, on your schedule</h2>
            <p className="oss-muted">Go online when you are ready, accept routes near you and track each stop.</p>
          </div>
          <div style={{ display: "grid", gap: "var(--space-4)" }}>
            <ol style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "var(--space-2)" }}>
              {steps.map(({ title, icon: Icon }, index) => (
                <li key={title} style={{ display: "flex", gap: "var(--space-3)", alignItems: "center", fontSize: "var(--text-small)" }}>
                  <span className="oss-step-num" style={{ width: 32, height: 32, fontSize: 14, background: "var(--color-warning)" }} aria-hidden="true">{index + 1}</span>
                  <Icon size={18} aria-hidden="true" />
                  {title}
                </li>
              ))}
            </ol>
            <div className="oss-cta-actions">
              <a className="oss-btn oss-btn-outline" href="/login">Sign in to deliver</a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
