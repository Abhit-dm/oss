import { Home, LayoutGrid, ReceiptText, ShoppingCart, User } from "lucide-react";

const tabs = [
  { label: "Home", href: "/", icon: Home, match: (path: string) => path === "/" },
  { label: "Categories", href: "/shop", icon: LayoutGrid, match: (path: string) => path === "/shop" },
  { label: "Cart", href: "/shop#cart", icon: ShoppingCart, match: () => false },
  { label: "Orders", href: "/shop#orders", icon: ReceiptText, match: () => false },
  { label: "Account", href: "/login", icon: User, match: (path: string) => path === "/login" || path === "/register" },
];

/** Bottom tab bar for phones. Hidden on desktop by the stylesheet. */
export function TabBar() {
  const path = window.location.pathname;
  return (
    <nav className="oss-tabbar" aria-label="Main">
      {tabs.map(({ label, href, icon: Icon, match }) => (
        <a key={label} href={href} className="oss-tab" aria-current={match(path) ? "page" : undefined}>
          <Icon size={22} aria-hidden="true" />
          {label}
        </a>
      ))}
    </nav>
  );
}
