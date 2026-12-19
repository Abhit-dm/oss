import { useEffect, useState, type FormEvent } from "react";
import { LogOut, MapPin, Search } from "lucide-react";
import { getCurrentUser, logout, type AuthUser } from "../api/auth-api";

const categories = ["Groceries", "Food", "Fashion", "Electronics", "Pharmacy", "Home services"];

/** Where each role lands after sign-in. Keeps the header's "Dashboard" link correct for everyone. */
export function homeForUser(user: AuthUser | null): string {
  if (!user) return "/login";
  const keys = new Set(user.roles.map((role) => role.key));
  if (keys.has("super_admin") || keys.has("oss_employee")) return "/admin";
  if (keys.has("business_owner")) return "/business";
  if (keys.has("delivery_boy")) return "/transport";
  if (keys.has("affiliate_partner")) return "/affiliate";
  return "/shop";
}

export function AppHeader({ initialQuery = "" }: { initialQuery?: string }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [query, setQuery] = useState(initialQuery);

  useEffect(() => {
    getCurrentUser()
      .then(({ user: current }) => setUser(current))
      .catch(() => setUser(null));
  }, []);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = query.trim();
    window.location.assign(term ? `/shop?q=${encodeURIComponent(term)}` : "/shop");
  }

  async function signOut() {
    await logout().catch(() => undefined);
    window.location.assign("/");
  }

  return (
    <header className="ui-header">
      <div className="ui-header-main">
        <a href="/" className="ui-brand" aria-label="OSS home">
          <span className="ui-brand-mark">O</span>
          <span>OSS</span>
        </a>
        <a href="/shop" className="ui-header-link">
          <MapPin size={14} aria-hidden="true" /> Deliver to
          <small>Choose pincode in checkout</small>
        </a>
        <form className="ui-search" role="search" onSubmit={search}>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search products and stores"
            aria-label="Search products and stores"
          />
          <button type="submit" aria-label="Search">
            <Search size={18} aria-hidden="true" />
          </button>
        </form>
        {user ? (
          <>
            <a href={homeForUser(user)} className="ui-header-link">
              Hello, {user.fullName.split(" ")[0]}
              <small>Your dashboard</small>
            </a>
            <button type="button" className="ui-header-link" onClick={() => void signOut()} aria-label="Sign out">
              <LogOut size={16} aria-hidden="true" />
            </button>
          </>
        ) : (
          <a href="/login" className="ui-header-link">
            Sign in
            <small>Account and orders</small>
          </a>
        )}
      </div>
      <nav className="ui-header-nav" aria-label="Categories and services">
        <a href="/shop">All products</a>
        {categories.map((category) => (
          <a key={category} href={`/shop?q=${encodeURIComponent(category)}`}>{category}</a>
        ))}
        <a href="/register-business">Sell on OSS</a>
        <a href="/transport">Deliver with OSS</a>
        <a href="/get-app">Get the app</a>
      </nav>
    </header>
  );
}
