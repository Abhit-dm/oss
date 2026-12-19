import { Pill, Shirt, ShoppingBasket, Smartphone, Sparkles, Utensils, type LucideIcon } from "lucide-react";

const categories: { label: string; hint: string; icon: LucideIcon }[] = [
  { label: "Groceries", hint: "Daily needs", icon: ShoppingBasket },
  { label: "Food", hint: "Meals and snacks", icon: Utensils },
  { label: "Fashion", hint: "Clothing and more", icon: Shirt },
  { label: "Electronics", hint: "Gadgets and accessories", icon: Smartphone },
  { label: "Pharmacy", hint: "Health essentials", icon: Pill },
  { label: "Home services", hint: "Local services", icon: Sparkles },
];

export function CategoryGrid() {
  return (
    <section className="oss-section" aria-labelledby="categories-title" style={{ paddingTop: 0 }}>
      <div className="oss-section-head">
        <div>
          <h2 id="categories-title">Shop by category</h2>
          <p>Pick a category to see stores that deliver to you.</p>
        </div>
      </div>
      <nav className="oss-categories" aria-label="Categories">
        {categories.map(({ label, hint, icon: Icon }) => (
          <a key={label} className="oss-category" href={`/shop?q=${encodeURIComponent(label)}`}>
            <span className="oss-category-icon" aria-hidden="true"><Icon size={22} /></span>
            <strong>{label}</strong>
            <small>{hint}</small>
          </a>
        ))}
      </nav>
    </section>
  );
}
