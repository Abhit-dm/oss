import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness } from "./harness.js";

test("affiliate registration grants the affiliate role, and owners only see their own businesses", async () => {
  const harness = await createHarness();
  const app = createApp(harness.config, harness.auth, harness.repository, harness.database);
  const server = app.listen(0);
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind.");
    const base = `http://127.0.0.1:${address.port}`;
    const signup = async (phone: string, fullName: string, accountType?: "customer" | "business_owner" | "delivery_boy") => {
      const challenge = await harness.auth.startOtp({
        phone, purpose: "register", registration: { fullName, email: null, accountType }, remoteAddress: "127.0.0.1",
      });
      const session = await harness.auth.verifyOtp({ challengeId: challenge.challengeId, code: "1234", remoteAddress: "127.0.0.1" });
      return { userId: session.user.id, cookie: `oss_access=${session.tokens.accessToken}` };
    };
    const call = (method: string, path: string, cookie: string | null, body?: unknown) =>
      fetch(`${base}${path}`, {
        method,
        headers: { origin: "http://localhost:5173", ...(cookie ? { cookie } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });

    const affiliate = await signup("+14155550961", "Referral Partner", "customer");
    const affiliateRegistration = await call("POST", "/api/v1/affiliates/register", affiliate.cookie, { termsAccepted: true, referralSource: "newsletter" });
    assert.equal(affiliateRegistration.status, 201);
    const roles = await harness.database.query<{ role_key: string }>(
      `SELECT r.role_key FROM user_role_assignments ura JOIN roles r ON r.id = ura.role_id
       WHERE ura.user_id = $1 AND ura.revoked_at IS NULL ORDER BY r.role_key`,
      [affiliate.userId],
    );
    assert.deepEqual(roles.rows.map((row) => row.role_key), ["affiliate_partner", "customer"]);

    const ownerOne = await signup("+14155550962", "Owner One", "business_owner");
    const ownerTwo = await signup("+14155550963", "Owner Two", "business_owner");
    const category = await harness.database.query<{ id: string }>("SELECT id FROM business_categories WHERE business_kind = 'product' LIMIT 1");
    await harness.database.query(
      "INSERT INTO businesses (owner_user_id, category_id, business_kind, name, status) VALUES ($1, $2, 'product', 'Owner One Store', 'draft')",
      [ownerOne.userId, category.rows[0]!.id],
    );
    await harness.database.query(
      "INSERT INTO businesses (owner_user_id, category_id, business_kind, name, status) VALUES ($1, $2, 'product', 'Owner Two Store', 'draft')",
      [ownerTwo.userId, category.rows[0]!.id],
    );
    const mine = await (await call("GET", "/api/v1/business/registrations", ownerOne.cookie)).json() as { data: Array<{ name: string }> };
    assert.deepEqual(mine.data.map((business) => business.name), ["Owner One Store"]);
    assert.equal((await call("GET", "/api/v1/business/registrations", affiliate.cookie)).status, 403);

    const agent = await signup("+14155550964", "New Agent", "delivery_boy");
    assert.equal((await call("GET", "/api/v1/delivery/profile", agent.cookie)).status, 404);
    await call("POST", "/api/v1/delivery/profile", agent.cookie, { fullName: "New Agent", vehicleType: "bike" });
    const profile = await (await call("GET", "/api/v1/delivery/profile", agent.cookie)).json() as { data: { approvalStatus: string; availability: string } };
    assert.equal(profile.data.approvalStatus, "pending");
    assert.equal(profile.data.availability, "offline");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await harness.client.close();
  }
});
