const apps = [
  {
    name: "Customers",
    audience: "Shop, cart, checkout and track orders",
    link: "/shop",
  },
  {
    name: "Business owners",
    audience: "Products, prices, delivery pincodes and website",
    link: "/business",
  },
  {
    name: "Delivery partners",
    audience: "Register, go online, claim routes and deliver",
    link: "/transport",
  },
];

/**
 * Where to get each app. The Android builds are not produced yet, so the page points
 * people to the working web apps, which run in any phone browser.
 */
export function GetAppPage() {
  return (
    <main className="portal-page">
      <header className="portal-header">
        <div>
          <strong>Get the OSS app</strong>
          <span>One account works across every OSS app.</span>
        </div>
      </header>
      <section className="portal-grid-small">
        {apps.map((app) => (
          <article key={app.name} className="portal-card">
            <h2>{app.name}</h2>
            <p>{app.audience}</p>
            <a className="button-primary" href={app.link}>Open on your phone</a>
          </article>
        ))}
      </section>
      <p className="portal-muted">
        Android app downloads (APK) are not published yet. The Android projects in this repository still need the Android SDK
        and a signed release build before they can be offered for download.
      </p>
    </main>
  );
}
