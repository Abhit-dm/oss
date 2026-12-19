import { useEffect, useState, type FormEvent } from "react";
import { LayoutGrid, LogOut, Search, ShoppingCart, User } from "lucide-react";
import { getCurrentUser, logout, type AuthUser } from "../api/auth-api";
import { PincodeSelector } from "./PincodeSelector";

const categories = ["Groceries", "Food", "Fashion", "Electronics", "Pharmacy", "Home services"];

/** Where each role lands after sign-in. */
export function homeForUser(user: AuthUser | null): string {
  if (!user) return "/login";
  const keys = new Set(user.roles.map((role) => role.key));
  if (keys.has("super_admin") || keys.has("oss_employee")) return "/admin";
  if (keys.has("business_owner")) return "/business";
  if (keys.has("delivery_boy")) return "/transport";
  if (keys.has("affiliate_partner")) return "/affiliate";
  return "/shop";
}

export function Header({ initialQuery = "" }: { initialQuery?: string }) {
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
    <header className="oss-header">
      <div className="oss-header-row">
        <a href="/" className="oss-logo" aria-label="OSS home">
          <span className="oss-logo-mark" aria-hidden="true">O</span>
          <span>OSS</span>
        </a>

        <PincodeSelector />

        <form className="oss-header-search oss-search" role="search" onSubmit={search}>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search groceries, food, fashion and services"
            aria-label="Search products and stores"
          />
          <button type="submit" aria-label="Search">
            <Search size={20} aria-hidden="true" />
          </button>
        </form>

        <nav className="oss-header-actions" aria-label="Account and cart">
          <a href="/shop#cart" className="oss-icon-btn" aria-label="Cart">
            <ShoppingCart size={20} aria-hidden="true" />
            <span className="oss-icon-label">Cart</span>
          </a>
          {user ? (
            <>
              <a href={homeForUser(user)} className="oss-icon-btn" aria-label={`Account, ${user.fullName}`}>
                <User size={20} aria-hidden="true" />
                <span className="oss-icon-label">{user.fullName.split(" ")[0]}</span>
              </a>
              <button type="button" className="oss-icon-btn" onClick={() => void signOut()} aria-label="Sign out">
                <LogOut size={20} aria-hidden="true" />
              </button>
            </>
          ) : (
            <a href="/login" className="oss-icon-btn">
              <User size={20} aria-hidden="true" />
              <span className="oss-icon-label">Sign in</span>
            </a>
          )}
        </nav>
      </div>

      <div className="oss-subnav">
        <nav className="oss-subnav-row" aria-label="Categories and services">
          <a href="/shop"><LayoutGrid size={16} aria-hidden="true" style={{ marginRight: 6 }} />All products</a>
          {categories.map((category) => (
            <a key={category} href={`/shop?q=${encodeURIComponent(category)}`}>{category}</a>
          ))}
          <a href="/register-business">Sell on OSS</a>
          <a href="/transport">Deliver with OSS</a>
          <a href="/get-app">Get the app</a>
        </nav>
      </div>
    </header>
  );
}
