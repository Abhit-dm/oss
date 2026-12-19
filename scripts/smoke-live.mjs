// Live smoke test for the seeded development accounts. Run after `npm run db:seed-demo`
// against a running API (npm run api). Exercises each role's main flow over HTTP.
const BASE = process.env.OSS_API_BASE ?? "http://127.0.0.1:3001/api/v1";
const ORIGIN = process.env.OSS_WEB_ORIGIN ?? "http://localhost:5173";
const DEV_CODE = "1234";

const accounts = {
  superAdmin: "+919000000001",
  opsEmployee: "+919000000002",
  support: "+919000000003",
  customer: "+919000000101",
  businessOwner: "+919000000201",
  deliveryAgent: "+919000000301",
  affiliate: "+919000000401",
};

let failures = 0;
const results = [];
function check(label, ok, detail = "") {
  results.push({ label, ok });
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? `  (${detail})` : ""}`);
}

async function api(method, path, { cookie, body } = {}) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      origin: ORIGIN,
      ...(cookie ? { cookie } : {}),
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  return { status: response.status, json, setCookie: response.headers.getSetCookie?.() ?? [] };
}

async function login(phone) {
  const started = await api("POST", "/auth/otp/start", { body: { phone, purpose: "login" } });
  if (started.status !== 202) throw new Error(`OTP start failed for ${phone}: ${started.status}`);
  const verified = await api("POST", "/auth/otp/verify", {
    body: { challengeId: started.json.data.challengeId, code: DEV_CODE },
  });
  if (verified.status !== 200) throw new Error(`OTP verify failed for ${phone}: ${verified.status}`);
  const access = verified.setCookie.find((value) => value.startsWith("oss_access="));
  if (!access) throw new Error(`No session cookie for ${phone}`);
  return access.split(";")[0];
}

async function main() {
  // Every role must sign in through OTP and report the expected role.
  const roleExpectations = [
    ["superAdmin", "super_admin"],
    ["opsEmployee", "oss_employee"],
    ["support", "crm_executive"],
    ["customer", "customer"],
    ["businessOwner", "business_owner"],
    ["deliveryAgent", "delivery_boy"],
    ["affiliate", "affiliate_partner"],
  ];
  const cookies = {};
  for (const [name, roleKey] of roleExpectations) {
    try {
      cookies[name] = await login(accounts[name]);
      const me = await api("GET", "/auth/me", { cookie: cookies[name] });
      const roles = (me.json?.data?.user?.roles ?? []).map((role) => role.key);
      check(`${name} signs in and holds role ${roleKey}`, me.status === 200 && roles.includes(roleKey), roles.join(", ") || `status ${me.status}`);
    } catch (error) {
      check(`${name} signs in`, false, error.message);
    }
  }

  // Customer: browse, add to cart, check out cash on delivery, and see the order.
  if (cookies.customer) {
    const products = await api("GET", "/marketplace/products");
    const product = products.json?.data?.items?.[0];
    check("customer can browse marketplace products", products.status === 200 && Boolean(product));
    if (product) {
      const added = await api("POST", "/cart/items", {
        cookie: cookies.customer,
        body: { businessId: product.business_id, productId: product.id, quantity: 2 },
      });
      check("customer adds a product to cart", added.status >= 200 && added.status < 300, `status ${added.status}`);
      const cart = await api("GET", `/cart?businessId=${product.business_id}`, { cookie: cookies.customer });
      check("customer sees cart totals", cart.status === 200 && cart.json?.data?.items?.length === 1, `total ${cart.json?.data?.totalMinor}`);
      const addresses = await api("GET", "/customer/addresses", { cookie: cookies.customer });
      const address = addresses.json?.data?.[0];
      check("customer has a saved delivery address", addresses.status === 200 && Boolean(address));
      if (address) {
        const order = await api("POST", "/orders/checkout", {
          cookie: cookies.customer,
          body: { businessId: product.business_id, addressId: address.id, paymentMethod: "cod" },
        });
        check("customer checks out cash on delivery", order.status === 201, `status ${order.status}`);
      }
      const orders = await api("GET", "/orders", { cookie: cookies.customer });
      check("customer sees order history", orders.status === 200);
    }
  }

  // Business owner: products, prices and delivery pincodes.
  if (cookies.businessOwner) {
    const dashboard = await api("GET", "/business/registrations", { cookie: cookies.businessOwner });
    check("business owner can open registrations", dashboard.status === 200, `status ${dashboard.status}`);
    const businessRows = dashboard.json?.data ?? [];
    const businessId = businessRows[0]?.id;
    check("business owner sees their own business", Boolean(businessId), `count ${businessRows.length}`);
    if (businessId) {
      const products = await api("GET", `/businesses/${businessId}/products`, { cookie: cookies.businessOwner });
      check("business owner lists products", products.status === 200);
      const pincodes = await api("GET", `/businesses/${businessId}/delivery-pincodes`, { cookie: cookies.businessOwner });
      check("business owner reads delivery pincodes", pincodes.status === 200 && pincodes.json?.data?.length >= 1, `count ${pincodes.json?.data?.length}`);
    }
  }

  // Delivery agent: approved and online, then sees and claims open routes.
  if (cookies.deliveryAgent) {
    const online = await api("PATCH", "/delivery/availability", { cookie: cookies.deliveryAgent, body: { availability: "online" } });
    check("delivery agent goes online", online.status === 204, `status ${online.status}`);
    const routes = await api("GET", "/delivery/routes/available", { cookie: cookies.deliveryAgent });
    check("delivery agent sees open routes", routes.status === 200, `count ${routes.json?.data?.length ?? "?"}`);
  }

  // Super admin: approvals and platform dashboard.
  if (cookies.superAdmin) {
    const pending = await api("GET", "/admin/delivery-profiles?status=pending", { cookie: cookies.superAdmin });
    check("super admin lists pending delivery profiles", pending.status === 200, `status ${pending.status}`);
    const businesses = await api("GET", "/admin/businesses", { cookie: cookies.superAdmin });
    check("super admin lists businesses", businesses.status === 200, `status ${businesses.status}`);
    const dashboard = await api("GET", "/admin/mobile/dashboard", { cookie: cookies.superAdmin });
    check("super admin sees the platform dashboard", dashboard.status === 200, `status ${dashboard.status}`);
  }

  // OSS employees must not reach super-admin-only approvals.
  if (cookies.opsEmployee) {
    const pending = await api("GET", "/admin/delivery-profiles?status=pending", { cookie: cookies.opsEmployee });
    check("oss employee can review pending delivery profiles", pending.status === 200, `status ${pending.status}`);
    const adminOnly = await api("POST", "/admin/affiliate-commissions", { cookie: cookies.opsEmployee, body: {} });
    check("oss employee is refused super-admin-only affiliate commissions", adminOnly.status === 403, `status ${adminOnly.status}`);
  }

  // Affiliate: referral dashboard.
  if (cookies.affiliate) {
    const dashboard = await api("GET", "/affiliates/dashboard", { cookie: cookies.affiliate });
    check("affiliate sees referral dashboard", dashboard.status === 200, `status ${dashboard.status}`);
  }

  // Customers must not reach business or admin areas.
  if (cookies.customer) {
    const admin = await api("GET", "/admin/businesses", { cookie: cookies.customer });
    check("customer is refused the admin area", admin.status === 403, `status ${admin.status}`);
  }

  const passed = results.filter((result) => result.ok).length;
  console.log(`\n${passed}/${results.length} checks passed.`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch((error) => {
  console.error("Smoke run aborted:", error);
  process.exitCode = 1;
});
