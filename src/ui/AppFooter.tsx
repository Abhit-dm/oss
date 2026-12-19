export function AppFooter() {
  return (
    <footer style={{ background: "#1f4a36", color: "#d6e6dc", padding: "28px 20px" }}>
      <div style={{ maxWidth: 1280, margin: "0 auto", display: "flex", flexWrap: "wrap", gap: 24, justifyContent: "space-between", fontSize: 14 }}>
        <div>
          <strong style={{ color: "#fff" }}>OSS — ONE STOP SOLUTIONS</strong>
          <p style={{ margin: "6px 0 0" }}>Local stores, delivered. Payments are cash on delivery.</p>
        </div>
        <nav aria-label="Footer" style={{ display: "flex", flexWrap: "wrap", gap: 18 }}>
          <a href="/shop">Shop</a>
          <a href="/register-business">Sell on OSS</a>
          <a href="/transport">Deliver with OSS</a>
          <a href="/get-app">Get the app</a>
          <a href="/login">Sign in</a>
        </nav>
      </div>
    </footer>
  );
}
