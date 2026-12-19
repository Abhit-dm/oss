import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Bike,
  Check,
  ChevronDown,
  Clock3,
  Heart,
  MapPin,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  X,
} from "lucide-react";
import { OtpForm } from "./AuthExperience";
import { getCurrentUser, logout, refreshSession, type AuthUser } from "./auth-api";

type CategoryId =
  | "All"
  | "Food"
  | "Grocery"
  | "Fashion"
  | "Electronics"
  | "Pharmacy"
  | "Movies & Entertainment"
  | "Banking & Financial Services"
  | "Auto";

type Product = {
  id: number;
  name: string;
  detail: string;
  price: number;
  category: Exclude<CategoryId, "All">;
  vendor: string;
  rating: string;
  time: string;
  image: string;
  tag?: string;
};
type ServiceOption = {
  title: string;
  description: string;
  action: string;
};

const categories: { name: CategoryId; icon: string; tone: string }[] = [
  { name: "Food", icon: "🍲", tone: "peach" },
  { name: "Grocery", icon: "🥬", tone: "mint" },
  { name: "Fashion", icon: "👗", tone: "lilac" },
  { name: "Electronics", icon: "🎧", tone: "blue" },
  { name: "Pharmacy", icon: "💊", tone: "rose" },
  { name: "Movies & Entertainment", icon: "🎬", tone: "sand" },
  { name: "Banking & Financial Services", icon: "🏦", tone: "mint" },
  { name: "Auto", icon: "🏍️", tone: "sand" },
];

const serviceOptions: Record<
  "Movies & Entertainment" | "Banking & Financial Services",
  ServiceOption[]
> = {
  "Movies & Entertainment": [
    {
      title: "Movie showtime finder",
      description: "Explore showtimes, theatre details, age ratings and venue information when listings are provided by an authorized partner.",
      action: "Request showtime access",
    },
    {
      title: "Tickets and seat selection",
      description: "A separate booking flow can handle seat maps, ticket confirmation and provider cancellation terms.",
      action: "Request ticket booking",
    },
  ],
  "Banking & Financial Services": [
    {
      title: "Banking information",
      description: "Find general information and official links from verified financial providers. This is not financial advice.",
      action: "Request banking information",
    },
    {
      title: "Financial service directory",
      description: "Explore provider-published service details through compliant partners without sharing account credentials.",
      action: "Request service discovery",
    },
  ],
};

const products: Product[] = [
  {
    id: 1,
    name: "Hyderabadi dum biryani",
    detail: "Chicken · serves 1",
    price: 249,
    category: "Food",
    vendor: "Nawab's Kitchen",
    rating: "4.8",
    time: "25–30 min",
    image:
      "https://images.unsplash.com/photo-1633945274405-b6c8069047b0?auto=format&fit=crop&w=800&q=85",
    tag: "Bestseller",
  },
  {
    id: 2,
    name: "The everyday greens box",
    detail: "8 farm-fresh essentials",
    price: 349,
    category: "Grocery",
    vendor: "Green Basket Market",
    rating: "4.9",
    time: "30–40 min",
    image:
      "https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=800&q=85",
    tag: "Farm fresh",
  },
  {
    id: 3,
    name: "Classic relaxed-fit denim",
    detail: "Indigo · sizes 28–36",
    price: 1299,
    category: "Fashion",
    vendor: "The Local Edit",
    rating: "4.7",
    time: "Same day",
    image:
      "https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=800&q=85",
    tag: "Local favorite",
  },
  {
    id: 4,
    name: "Studio wireless headphones",
    detail: "Noise cancelling · 30 hr",
    price: 2499,
    category: "Electronics",
    vendor: "Circuit House",
    rating: "4.6",
    time: "Today",
    image:
      "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=800&q=85",
    tag: "Great deal",
  },
  {
    id: 5,
    name: "Daily wellness essentials",
    detail: "Personal care · 4 items",
    price: 529,
    category: "Pharmacy",
    vendor: "Wellness Pharmacy",
    rating: "4.8",
    time: "35–45 min",
    image:
      "https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?auto=format&fit=crop&w=800&q=85",
    tag: "Verified store",
  },
  {
    id: 6,
    name: "Weekend ride care kit",
    detail: "Bike care · 5 essentials",
    price: 799,
    category: "Auto",
    vendor: "Moto Supply Co.",
    rating: "4.7",
    time: "Today",
    image:
      "https://images.unsplash.com/photo-1558981806-ec527fa84c39?auto=format&fit=crop&w=800&q=85",
    tag: "Rider pick",
  },
];

type Cart = Record<number, number>;
type Panel =
  | "checkout"
  | "vendor"
  | "support"
  | "privacy"
  | "terms"
  | "favorites"
  | "industry-interest"
  | null;
type DemoOrder = {
  id: string;
  area: string;
  total: number;
  lines: { product: Product; quantity: number }[];
};
function App() {
  const [activeCategory, setActiveCategory] = useState<CategoryId>("All");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<Cart>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [accountError, setAccountError] = useState("");
  const [panel, setPanel] = useState<Panel>(null);
  const [panelSuccess, setPanelSuccess] = useState("");
  const [savedProductIds, setSavedProductIds] = useState<number[]>([]);
  const [interestTopic, setInterestTopic] = useState("");
  const [locationDraft, setLocationDraft] = useState("");
  const [demoOrder, setDemoOrder] = useState<DemoOrder | null>(null);
  const [locationOpen, setLocationOpen] = useState(false);
  const [location, setLocation] = useState("Indiranagar, Bengaluru");
  const [notice, setNotice] = useState("");
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let active = true;
    async function restoreAuthentication() {
      try {
        let current: { user: AuthUser };
        try {
          current = await getCurrentUser();
        } catch (error) {
          if (!(error instanceof Error) || !("status" in error) || error.status !== 401) throw error;
          const renewed = await refreshSession();
          current = { user: renewed.user };
        }
        if (active) setAuthUser(current.user);
      } catch {
        if (active) setAccountError("We couldn’t restore your session. Sign in again to continue.");
      }
    }
    void restoreAuthentication();
    return () => { active = false; };
  }, []);

  const matchingProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return products.filter((product) => {
      const matchesCategory =
        activeCategory === "All" || product.category === activeCategory;
      const matchesSearch =
        !query ||
        `${product.name} ${product.detail} ${product.category} ${product.vendor}`
          .toLowerCase()
          .includes(query);
      return matchesCategory && matchesSearch;
    });
  }, [activeCategory, search]);
  const matchingServices = useMemo(() => {
    if (
      activeCategory !== "Movies & Entertainment" &&
      activeCategory !== "Banking & Financial Services"
    ) {
      return [];
    }
    const query = search.trim().toLowerCase();
    return serviceOptions[activeCategory].filter(
      (service) =>
        !query ||
        `${service.title} ${service.description}`.toLowerCase().includes(query),
    );
  }, [activeCategory, search]);

  const cartItems = products.filter((product) => cart[product.id]);
  const cartCount = Object.values(cart).reduce((total, quantity) => total + quantity, 0);
  const subtotal = cartItems.reduce(
    (total, product) => total + product.price * cart[product.id],
    0,
  );

  function updateCart(productId: number, change: number) {
    setCart((current) => {
      const next = { ...current };
      const quantity = (next[productId] ?? 0) + change;
      if (quantity <= 0) delete next[productId];
      else next[productId] = quantity;
      return next;
    });
  }

  function showNotice(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3200);
  }

  function scrollToCategories() {
    document.getElementById("categories")?.scrollIntoView({ behavior: "smooth" });
  }

  function openPanel(nextPanel: Exclude<Panel, null>) {
    setPanelSuccess("");
    setPanel(nextPanel);
  }

  function handleDemoOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const area = String(formData.get("deliveryArea") ?? "").trim();
    if (!area || cartItems.length === 0) return;

    setDemoOrder({
      id: `OSS-DEMO-${Date.now().toString().slice(-6)}`,
      area,
      total: subtotal,
      lines: cartItems.map((product) => ({ product, quantity: cart[product.id] })),
    });
    setCart({});
  }

  function toggleFavorite(productId: number) {
    const isSaved = savedProductIds.includes(productId);
    setSavedProductIds((current) =>
      isSaved ? current.filter((id) => id !== productId) : [...current, productId],
    );
    const product = products.find((item) => item.id === productId);
    if (product) {
      showNotice(
        isSaved
          ? `${product.name} removed from your saved finds.`
          : `${product.name} saved to your favourites.`,
      );
    }
  }

  function handlePanelForm(event: FormEvent<HTMLFormElement>, message: string) {
    event.preventDefault();
    setPanelSuccess(message);
  }

  async function handleSignOut() {
    try {
      await logout();
      setAuthUser(null);
      setAccountOpen(false);
      showNotice("You’ve signed out.");
    } catch {
      setAccountError("Sign out could not reach the server. Please try again.");
    }
  }

  return (
    <div className="app-shell">
      <div className="announcement">
        <Sparkles size={14} />
        <span>Good things, from good people. Discover your neighbourhood.</span>
        <ArrowRight size={14} />
      </div>

      <header className="site-header">
        <a className="brand" href="#" aria-label="ONE STOP SOLUTIONS home">
          <span className="brand-mark">o</span>
          <span className="brand-copy">
            <strong>one stop</strong>
            <small>solutions</small>
          </span>
        </a>

        <button
          className="delivery-location"
          onClick={() => setLocationOpen(true)}
          aria-label={`Delivery location: ${location}`}
        >
          <span className="location-pin"><MapPin size={17} /></span>
          <span className="location-copy">
            <small>Delivering to</small>
            <strong>{location}</strong>
          </span>
          <ChevronDown size={15} />
        </button>

        <label className="search-box">
          <Search size={18} />
          <input
            aria-label="Search products and stores"
            placeholder="Search for biryani, fresh flowers, headphones..."
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              if (event.target.value) {
                document.getElementById("discover")?.scrollIntoView({ behavior: "smooth" });
              }
            }}
          />
          {search && (
            <button
              className="clear-search"
              onClick={() => setSearch("")}
              aria-label="Clear search"
            >
              <X size={15} />
            </button>
          )}
        </label>

        <button className="account-button" onClick={() => setAccountOpen(true)}>
          {authUser ? "My account" : "Sign in"}
        </button>
        <button
          className="cart-button saved-button"
          onClick={() => openPanel("favorites")}
          aria-label={`Open saved finds, ${savedProductIds.length} items`}
        >
          <Heart size={16} />
          <span>Saved</span>
          {savedProductIds.length > 0 && <b>{savedProductIds.length}</b>}
        </button>
        <button
          className="cart-button"
          onClick={() => setCartOpen(true)}
          aria-label={`Open cart, ${cartCount} items`}
        >
          <ShoppingBag size={18} />
          <span>Cart</span>
          {cartCount > 0 && <b>{cartCount}</b>}
        </button>
      </header>

      <main>
        <section className="hero wrap">
          <div className="hero-copy">
            <div className="eyebrow"><span /> YOUR CITY, A LITTLE CLOSER</div>
            <h1>Everything you need.<br /><em>All in one place.</em></h1>
            <p>
              From tonight&apos;s dinner to your next great find — shop local
              favourites, all in one lovely little place.
            </p>
            <div className="hero-actions">
              <button className="button-primary" onClick={scrollToCategories}>
                Explore the neighbourhood <ArrowRight size={16} />
              </button>
              <a className="button-secondary" href="/register-business">Register your business</a>
              <span className="hero-proof"><ShieldCheck size={16} /> Thoughtful local finds</span>
            </div>
            <div className="hero-people">
              <div className="avatar-stack" aria-hidden="true">
                <span>R</span><span>A</span><span>M</span><span>S</span>
              </div>
              <p><strong>Made for your neighbourhood</strong><br />Powered by the people around you</p>
            </div>
          </div>
          <div className="hero-art">
            <div className="hero-image-main">
              <img
                src="https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=1000&q=88"
                alt="A colourful table of fresh food and local favourites"
              />
            </div>
            <div className="hero-image-small">
              <img
                src="https://images.unsplash.com/photo-1556905055-8f358a7a47b2?auto=format&fit=crop&w=500&q=85"
                alt="Thoughtfully selected everyday essentials"
              />
            </div>
            <div className="floating-note">
              <span className="note-icon"><Bike size={19} /></span>
              <span><strong>Local, lovely, on its way</strong><small>From stores near you</small></span>
              <ArrowUpRight size={15} />
            </div>
            <span className="hero-sparkle sparkle-one">✳</span>
            <span className="hero-sparkle sparkle-two">✦</span>
          </div>
          <div className="hero-index"><strong>01</strong><span /> 04</div>
        </section>

        <section className="category-section wrap" id="categories">
          <div className="section-heading">
            <div>
              <span className="section-kicker">A LITTLE BIT OF EVERYTHING</span>
              <h2>What are you in the mood for?</h2>
            </div>
            <button
              className="text-link"
              onClick={() => {
                setActiveCategory("All");
                setSearch("");
                setShowAll(true);
              }}
            >
              See all categories <ArrowRight size={16} />
            </button>
          </div>
          <div className="category-grid">
            {categories.map((category, index) => (
              <button
                key={category.name}
                className={`category-card ${category.tone} ${activeCategory === category.name ? "selected" : ""}`}
                style={{ animationDelay: `${index * 55}ms` }}
                onClick={() => {
                  setActiveCategory(
                    activeCategory === category.name ? "All" : category.name,
                  );
                  document.getElementById("discover")?.scrollIntoView({ behavior: "smooth" });
                }}
              >
                <span className="category-emoji">{category.icon}</span>
                <span className="category-name">{category.name}</span>
                <span className="category-arrow"><ArrowUpRight size={15} /></span>
              </button>
            ))}
            <button
              className="category-card more-category"
              onClick={() => {
                setActiveCategory("All");
                setSearch("");
                setShowAll(true);
                document.getElementById("discover")?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              <span className="category-emoji"><Sparkles size={24} /></span>
              <span className="category-name">See all 8 industries</span>
              <span className="category-arrow"><ArrowUpRight size={15} /></span>
            </button>
          </div>
        </section>

        <section className="discover-section">
          <div className="wrap" id="discover">
            <div className="section-heading discover-heading">
              <div>
                <span className="section-kicker">{activeCategory === "All" ? "PICKED FOR YOUR DAY" : `EXPLORE ${activeCategory.toUpperCase()}`}</span>
                <h2>{search
                  ? "Here’s what we found"
                  : activeCategory === "Movies & Entertainment"
                    ? "Plan a night out"
                    : activeCategory === "Banking & Financial Services"
                      ? "Explore financial services"
                      : "A few neighbourhood favourites"}</h2>
                <p className="section-subtitle">
                  {activeCategory === "Movies & Entertainment"
                    ? "Explore showtime and ticketing information through authorized providers."
                    : activeCategory === "Banking & Financial Services"
                      ? "Browse general information from verified providers, not financial advice."
                      : "Good finds, from independent stores just around the corner."}
                </p>
              </div>
              {activeCategory === "Movies & Entertainment" ||
              activeCategory === "Banking & Financial Services" ? (
                <button className="text-link" onClick={() => { setActiveCategory("All"); setSearch(""); }}>
                  Back to all finds <ArrowRight size={16} />
                </button>
              ) : (
                <button className="text-link" onClick={() => setShowAll((value) => !value)}>
                  {showAll ? "Show fewer" : "Browse all finds"} <ArrowRight size={16} />
                </button>
              )}
            </div>

            {matchingProducts.length ? (
              <div className="product-grid">
                {(showAll ? matchingProducts : matchingProducts.slice(0, 4)).map((product, index) => (
                  <article className="product-card" key={product.id} style={{ animationDelay: `${index * 70}ms` }}>
                    <div className="product-image">
                      <img src={product.image} alt={product.name} loading="lazy" />
                      {product.tag && <span className="product-tag"><Sparkles size={11} /> {product.tag}</span>}
                      <button
                        className={`wishlist-button ${savedProductIds.includes(product.id) ? "is-saved" : ""}`}
                        aria-label={`${savedProductIds.includes(product.id) ? "Remove" : "Save"} ${product.name} ${savedProductIds.includes(product.id) ? "from" : "for"} favourites`}
                        aria-pressed={savedProductIds.includes(product.id)}
                        onClick={() => toggleFavorite(product.id)}
                      >
                        <Heart size={17} />
                      </button>
                      <div className="product-rating"><span>★</span> {product.rating}</div>
                    </div>
                    <div className="product-info">
                      <div className="product-title-row">
                        <div>
                          <span className="product-vendor"><Store size={12} /> {product.vendor}</span>
                          <h3>{product.name}</h3>
                          <p>{product.detail}</p>
                        </div>
                      </div>
                      <div className="product-bottom">
                        <div>
                          <strong className="product-price">₹{product.price.toLocaleString("en-IN")}</strong>
                          <span className="product-time"><Clock3 size={12} /> {product.time}</span>
                        </div>
                        {cart[product.id] ? (
                          <div className="quantity-control" aria-label={`${cart[product.id]} in cart`}>
                            <button onClick={() => updateCart(product.id, -1)} aria-label="Remove one"><Minus size={14} /></button>
                            <span>{cart[product.id]}</span>
                            <button onClick={() => updateCart(product.id, 1)} aria-label="Add one"><Plus size={14} /></button>
                          </div>
                        ) : (
                          <button
                            className="add-button"
                            onClick={() => {
                              updateCart(product.id, 1);
                              showNotice(`${product.name} added to your bag.`);
                            }}
                          >
                            <Plus size={15} /> Add
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : matchingServices.length ? (
              <div className="service-grid">
                {matchingServices.map((service) => (
                  <article className="service-card" key={service.title}>
                    <span className="service-card-icon">
                      {activeCategory === "Movies & Entertainment" ? "🎬" : "🏦"}
                    </span>
                    <span className="section-kicker">
                      {activeCategory === "Movies & Entertainment"
                        ? "MOVIES & ENTERTAINMENT"
                        : "BANKING & FINANCIAL SERVICES"}
                    </span>
                    <h3>{service.title}</h3>
                    <p>{service.description}</p>
                    <button
                      className="button-primary"
                      onClick={() => {
                        setInterestTopic(service.title);
                        openPanel("industry-interest");
                      }}
                    >
                      {service.action} <ArrowRight size={14} />
                    </button>
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-search">
                <span>🔎</span>
                <h3>{activeCategory === "Movies & Entertainment" || activeCategory === "Banking & Financial Services" ? "No service topics match that search" : "No finds just yet"}</h3>
                <p>Try another search or explore all the lovely things nearby.</p>
                <button className="button-primary" onClick={() => { setSearch(""); setActiveCategory("All"); }}>
                  Show me everything <ArrowRight size={15} />
                </button>
              </div>
            )}
          </div>
        </section>

        <section className="local-banner wrap">
          <div className="local-banner-icon"><Store size={21} /></div>
          <div>
            <span className="section-kicker">FOR THE PEOPLE WHO MAKE YOUR CITY</span>
            <h2>Have a local business?</h2>
            <p>Bring your little corner of the world to a lot more people.</p>
          </div>
          <button className="button-dark" onClick={() => openPanel("vendor")}>
            Tell us about your business <ArrowRight size={15} />
          </button>
          <span className="banner-decoration">✳</span>
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-main wrap">
          <div className="footer-brand-block">
            <a className="brand footer-brand" href="#">
              <span className="brand-mark">o</span>
              <span className="brand-copy"><strong>one stop</strong><small>solutions</small></span>
            </a>
            <p>Your neighbourhood, full of good things.<br />All together, all in one place.</p>
          </div>
          <div className="footer-links">
            <div><strong>Explore</strong><a href="#categories">Our categories</a><a href="#discover">Neighbourhood finds</a><a href="#discover">Local stores</a></div>
            <div><strong>Say hello</strong><a href="mailto:hello@onestopsolutions.in">Contact us</a><a href="#support" onClick={(event) => { event.preventDefault(); openPanel("support"); }}>Help & support</a><a href="#business" onClick={(event) => { event.preventDefault(); openPanel("vendor"); }}>For businesses</a></div>
          </div>
          <div className="footer-note"><span>MADE WITH CARE, IN INDIA</span><span className="india-dot"><i /> Local first. Always.</span></div>
        </div>
        <div className="footer-bottom wrap">
          <span>© {new Date().getFullYear()} ONE STOP SOLUTIONS</span>
          <span>Thoughtfully bringing the neighbourhood together.</span>
          <div><a href="#privacy" onClick={(event) => { event.preventDefault(); openPanel("privacy"); }}>Privacy</a><a href="#terms" onClick={(event) => { event.preventDefault(); openPanel("terms"); }}>Terms</a></div>
        </div>
      </footer>

      {cartOpen && (
        <div className="overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setCartOpen(false); }}>
          <aside className="side-drawer" aria-label="Shopping bag">
            <div className="drawer-heading">
              <div><span className="section-kicker">YOUR NEIGHBOURHOOD FINDS</span><h2>Your bag <span>({cartCount})</span></h2></div>
              <button className="icon-button" onClick={() => setCartOpen(false)} aria-label="Close bag"><X size={20} /></button>
            </div>
            {cartItems.length ? (
              <>
                <div className="cart-item-list">
                  {cartItems.map((product) => (
                    <div className="cart-item" key={product.id}>
                      <img src={product.image} alt="" />
                      <div className="cart-item-copy">
                        <span>{product.vendor}</span><strong>{product.name}</strong>
                        <b>₹{(product.price * cart[product.id]).toLocaleString("en-IN")}</b>
                      </div>
                      <div className="quantity-control">
                        <button onClick={() => updateCart(product.id, -1)} aria-label={`Remove one ${product.name}`}><Minus size={13} /></button>
                        <span>{cart[product.id]}</span>
                        <button onClick={() => updateCart(product.id, 1)} aria-label={`Add one ${product.name}`}><Plus size={13} /></button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="cart-summary">
                  <div><span>Subtotal</span><strong>₹{subtotal.toLocaleString("en-IN")}</strong></div>
                  <p><ShieldCheck size={14} /> Delivery, taxes and availability are confirmed at checkout.</p>
                  <button className="button-primary checkout-button" onClick={() => { setCartOpen(false); setDemoOrder(null); openPanel("checkout"); }}>
                    Review demo order <ArrowRight size={16} />
                  </button>
                  <small className="prototype-note">Prototype preview — no payment will be taken.</small>
                </div>
              </>
            ) : (
              <div className="empty-cart">
                <span className="empty-bag"><ShoppingBag size={25} /></span>
                <h3>Your bag is taking a little breather.</h3>
                <p>Add something lovely from the neighbourhood to get started.</p>
                <button className="button-primary" onClick={() => setCartOpen(false)}>Explore finds <ArrowRight size={15} /></button>
              </div>
            )}
          </aside>
        </div>
      )}

      {accountOpen && (
        <div className="overlay centered-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setAccountOpen(false); }}>
          <div className="dialog">
            <button className="icon-button dialog-close" onClick={() => setAccountOpen(false)} aria-label="Close account"><X size={19} /></button>
            <div className="dialog-mark">o</div>
            {authUser ? (
              <>
                <span className="section-kicker">OSS ACCOUNT</span>
                <h2>Hello, {authUser.fullName}.</h2>
                <p>Your mobile number is verified. Role and business access are enforced by the OSS API.</p>
                <button className="button-primary full-button" onClick={() => { window.location.assign(authUser.roles.some((role) => role.key === "customer") ? "/marketplace" : roleLanding(authUser)); }}>Open your portal <ArrowRight size={16} /></button>
                {accountError && <p className="login-error" role="alert">{accountError}</p>}
                <button className="text-link auth-secondary-action" onClick={() => void handleSignOut()}>Sign out</button>
              </>
            ) : (
              <>
                <span className="section-kicker">SECURE ACCOUNT ACCESS</span>
                <h2>Welcome to OSS.</h2>
                {accountError && <p className="login-error" role="alert">{accountError}</p>}
                <OtpForm onAuthenticated={(user, redirectPath) => {
                  setAuthUser(user);
                  setAccountError("");
                  setAccountOpen(false);
                  showNotice("You’re signed in.");
                  if (redirectPath !== "/marketplace") window.location.assign(redirectPath);
                }} />
              </>
            )}
          </div>
        </div>
      )}

      {locationOpen && (
        <div className="overlay centered-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setLocationOpen(false); }}>
          <div className="dialog location-dialog">
            <button className="icon-button dialog-close" onClick={() => setLocationOpen(false)} aria-label="Close location chooser"><X size={19} /></button>
            <div className="dialog-mark location-mark"><MapPin size={20} /></div>
            <span className="section-kicker">YOUR LITTLE CORNER OF THE WORLD</span>
            <h2>Where should we look?</h2>
            <p>We&apos;ll find the good things close to you.</p>
            <button className="location-option" onClick={() => { setLocation("Indiranagar, Bengaluru"); setLocationOpen(false); showNotice("Delivery area set to Indiranagar, Bengaluru."); }}>
              <MapPin size={17} /><span><strong>Indiranagar, Bengaluru</strong><small>Our current preview neighbourhood</small></span><Check size={16} />
            </button>
            <form className="location-form" onSubmit={(event) => {
              event.preventDefault();
              const nextLocation = locationDraft.trim();
              if (!nextLocation) return;
              setLocation(nextLocation);
              setLocationOpen(false);
              setLocationDraft("");
              showNotice(`Delivery area set to ${nextLocation}.`);
            }}>
              <label htmlFor="location-search">Or enter your area / pin code</label>
              <div><Search size={16} /><input id="location-search" value={locationDraft} onChange={(event) => setLocationDraft(event.target.value)} placeholder="e.g. Koramangala, Bengaluru" required /><button className="button-primary" type="submit">Set area</button></div>
            </form>
          </div>
        </div>
      )}

      {panel && (
        <div className="overlay centered-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setPanel(null); }}>
          <section className="dialog panel-dialog" aria-label={`${panel} panel`}>
            <button className="icon-button dialog-close" onClick={() => setPanel(null)} aria-label="Close panel"><X size={19} /></button>
            <div className="dialog-mark"><Store size={20} /></div>

            {panel === "checkout" && (
              demoOrder ? (
                <div className="panel-content">
                  <span className="section-kicker">LOCAL DEMO CONFIRMATION</span>
                  <h2>Order preview created</h2>
                  <p>This confirmation exists only in this browser preview. No vendor was notified and no payment or delivery was arranged.</p>
                  <div className="demo-order-meta"><span>Preview reference</span><strong>{demoOrder.id}</strong><span>Delivery area</span><strong>{demoOrder.area}</strong></div>
                  <div className="demo-order-lines">
                    {demoOrder.lines.map(({ product, quantity }) => (
                      <div key={product.id}><span>{quantity} × {product.name}<small>{product.vendor}</small></span><strong>₹{(product.price * quantity).toLocaleString("en-IN")}</strong></div>
                    ))}
                  </div>
                  <div className="demo-order-total"><span>Illustrative subtotal</span><strong>₹{demoOrder.total.toLocaleString("en-IN")}</strong></div>
                  <button className="button-primary full-button" onClick={() => { setDemoOrder(null); setPanel(null); }}>Done <Check size={16} /></button>
                </div>
              ) : (
                <div className="panel-content">
                  <span className="section-kicker">REVIEW YOUR BAG</span>
                  <h2>Demo checkout</h2>
                  <p>Review the sample items and area before creating a local order preview.</p>
                  {cartItems.length ? (
                    <>
                      <div className="demo-order-lines">
                        {cartItems.map((product) => (
                          <div key={product.id}><span>{cart[product.id]} × {product.name}<small>{product.vendor}</small></span><strong>₹{(product.price * cart[product.id]).toLocaleString("en-IN")}</strong></div>
                        ))}
                      </div>
                      <div className="demo-order-total"><span>Illustrative subtotal</span><strong>₹{subtotal.toLocaleString("en-IN")}</strong></div>
                      <form className="action-form" onSubmit={handleDemoOrder}>
                        <label>Delivery area for this preview<input name="deliveryArea" defaultValue={location} required /></label>
                        <p className="demo-warning">Preview only: no payment, order transmission, or delivery booking will occur.</p>
                        <button className="button-primary full-button" type="submit">Create local order preview <ArrowRight size={16} /></button>
                      </form>
                    </>
                  ) : (
                    <div className="panel-success"><p>Your bag is empty. Add a product before starting checkout.</p><button className="button-primary full-button" onClick={() => setPanel(null)}>Back to shopping <ArrowRight size={16} /></button></div>
                  )}
                </div>
              )
            )}

            {panel === "favorites" && (
              <div className="panel-content">
                <span className="section-kicker">YOUR SAVED FINDS</span>
                <h2>Favourites ({savedProductIds.length})</h2>
                {savedProductIds.length ? (
                  <div className="saved-list">
                    {products.filter((product) => savedProductIds.includes(product.id)).map((product) => (
                      <div className="saved-item" key={product.id}>
                        <img src={product.image} alt="" />
                        <span><strong>{product.name}</strong><small>{product.vendor}</small><b>₹{product.price.toLocaleString("en-IN")}</b></span>
                        <button className="add-button" onClick={() => { updateCart(product.id, 1); showNotice(`${product.name} added to your bag.`); }}>Add</button>
                        <button className="remove-saved" onClick={() => toggleFavorite(product.id)} aria-label={`Remove ${product.name} from saved finds`}><X size={15} /></button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="panel-success"><p>You haven&apos;t saved anything yet. Tap the heart on a find to keep it here.</p><button className="button-primary full-button" onClick={() => setPanel(null)}>Explore finds <ArrowRight size={16} /></button></div>
                )}
              </div>
            )}

            {panel === "vendor" && (
              <div className="panel-content">
                <span className="section-kicker">OSS FOR LOCAL BUSINESSES</span>
                <h2>Let&apos;s meet your business.</h2>
                {panelSuccess ? (
                  <div className="panel-success"><Check size={22} /><p>{panelSuccess}</p><button className="button-primary full-button" onClick={() => setPanel(null)}>Done</button></div>
                ) : (
                  <>
                    <p>Share a few details to preview the vendor-interest flow.</p>
                    <form className="action-form" onSubmit={(event) => handlePanelForm(event, "Thanks for your interest. This demo does not send or store the form; contact hello@onestopsolutions.in to reach the team.")}>
                      <label>Business name<input name="business" autoComplete="organization" required /></label>
                      <label>Your email<input name="email" type="email" autoComplete="email" required /></label>
                      <label>Industry<select name="industry" defaultValue="" required><option value="" disabled>Choose an industry</option>{categories.map((category) => <option key={category.name}>{category.name}</option>)}</select></label>
                      <button className="button-primary full-button" type="submit">Preview vendor request <ArrowRight size={16} /></button>
                    </form>
                    <p className="demo-warning">This preview will not create a vendor account or transmit your details.</p>
                  </>
                )}
              </div>
            )}

            {panel === "support" && (
              <div className="panel-content">
                <span className="section-kicker">WE&apos;RE HERE TO HELP</span>
                <h2>How can we help?</h2>
                {panelSuccess ? (
                  <div className="panel-success"><Check size={22} /><p>{panelSuccess}</p><button className="button-primary full-button" onClick={() => setPanel(null)}>Done</button></div>
                ) : (
                  <>
                    <div className="faq-list">
                      <details><summary>Are these listings and prices live?</summary><p>No. They are illustrative sample content for the OSS website preview.</p></details>
                      <details><summary>Can I place a real order or make a payment?</summary><p>No. Checkout creates only a local preview; it does not contact a vendor or payment provider.</p></details>
                      <details><summary>How can my business join?</summary><p>Use the business interest form or email hello@onestopsolutions.in.</p></details>
                    </div>
                    <form className="action-form" onSubmit={(event) => handlePanelForm(event, "This demo acknowledged your request, but did not store or send it. For real help, email hello@onestopsolutions.in.")}>
                      <label>Your email<input name="email" type="email" autoComplete="email" required /></label>
                      <label>What do you need help with?<textarea name="message" rows={3} required /></label>
                      <button className="button-primary full-button" type="submit">Preview support request <ArrowRight size={16} /></button>
                    </form>
                  </>
                )}
              </div>
            )}

            {panel === "industry-interest" && (
              <div className="panel-content">
                <span className="section-kicker">CATEGORY REQUEST</span>
                <h2>{interestTopic || activeCategory}</h2>
                {panelSuccess ? (
                  <div className="panel-success"><Check size={22} /><p>{panelSuccess}</p><button className="button-primary full-button" onClick={() => setPanel(null)}>Done</button></div>
                ) : (
                  <>
                    <p>{activeCategory === "Movies & Entertainment"
                      ? "Ticket availability and seat booking require an authorized ticketing provider."
                      : "Financial information must come from verified providers. OSS does not provide banking or investment advice."} Register your interest in this page preview.</p>
                    <form className="action-form" onSubmit={(event) => handlePanelForm(event, `Your interest in ${interestTopic || activeCategory} is confirmed in this page preview only; nothing was sent or saved.`)}>
                      <label>Email address<input name="email" type="email" autoComplete="email" required /></label>
                      <button className="button-primary full-button" type="submit">Register demo interest <ArrowRight size={16} /></button>
                    </form>
                  </>
                )}
              </div>
            )}

            {panel === "privacy" && (
              <div className="panel-content">
                <span className="section-kicker">WE RESPECT YOUR PRIVACY</span>
                <h2>Privacy in this preview</h2>
                <p>This prototype runs in your browser. Demo sign-in, cart, saved finds, location and form interactions are temporary page state and are not sent to an OSS server.</p>
                <ul><li>Use only the published demo credentials.</li><li>Do not enter real passwords, payment details, or sensitive personal information.</li><li>Third-party image and font services may receive standard browser requests when assets load.</li></ul>
                <button className="button-primary full-button" onClick={() => setPanel(null)}>Close <Check size={16} /></button>
              </div>
            )}

            {panel === "terms" && (
              <div className="panel-content">
                <span className="section-kicker">PROTOTYPE TERMS</span>
                <h2>About this demo</h2>
                <p>This is a non-production interface demonstration. Products, vendors, prices, ratings, availability and delivery estimates are illustrative, not offers to sell.</p>
                <ul><li>Checkout creates a local preview only; no order is submitted.</li><li>No payment, refund, delivery, booking, or vendor settlement is processed.</li><li>Regulated services require authorized providers and separate flows.</li></ul>
                <button className="button-primary full-button" onClick={() => setPanel(null)}>Close <Check size={16} /></button>
              </div>
            )}
          </section>
        </div>
      )}

      {notice && <div className="toast"><span className="toast-check"><Check size={13} /></span>{notice}<button onClick={() => setNotice("")} aria-label="Dismiss notification"><X size={14} /></button></div>}

      <button className="back-top" aria-label="Back to top" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
        <ArrowDown size={15} />
      </button>
    </div>
  );
}

function roleLanding(user: AuthUser): string {
  const roles = new Set(user.roles.map((role) => role.key));
  if (roles.has("super_admin")) return "/admin";
  if (roles.has("crm_executive")) return "/crm";
  if (roles.has("business_owner")) return "/business";
  if (roles.has("vendor")) return "/vendor";
  if (roles.has("oss_employee")) return "/employee";
  if (roles.has("affiliate_partner")) return "/affiliate";
  if (roles.has("delivery_boy") || roles.has("fleet_manager")) return "/transport";
  return "/marketplace";
}

export default App;
