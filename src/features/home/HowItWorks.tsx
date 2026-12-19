import { CreditCard, Store, Truck } from "lucide-react";

const steps = [
  { title: "Choose a store", body: "Browse stores that deliver to your pincode.", icon: Store },
  { title: "Check out", body: "Confirm your address on the map. Pay cash on delivery.", icon: CreditCard },
  { title: "Get it delivered", body: "A delivery partner brings your order to your door.", icon: Truck },
];

export function HowItWorks() {
  return (
    <section className="oss-section" aria-labelledby="how-title">
      <div className="oss-section-head">
        <div>
          <h2 id="how-title">How it works</h2>
          <p>Three steps from shelf to doorstep.</p>
        </div>
      </div>
      <ol className="oss-steps" style={{ listStyle: "none", padding: 0, margin: 0 }}>
        {steps.map(({ title, body, icon: Icon }, index) => (
          <li key={title} className="oss-step">
            <span className="oss-step-num" aria-hidden="true">{index + 1}</span>
            <Icon size={24} color="#0e6b57" aria-hidden="true" />
            <h3>{title}</h3>
            <p>{body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
