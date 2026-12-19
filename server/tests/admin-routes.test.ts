import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness } from "./harness.js";

test("only platform administrators can invite privileged users", async () => {
  const harness = await createHarness();
  const app = createApp(harness.config, harness.auth, harness.repository, harness.database);
  const server = app.listen(0);
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind a TCP port.");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const denied = await fetch(`${baseUrl}/api/v1/admin/users`, {
      method: "POST",
      headers: { origin: "http://localhost:5173", "content-type": "application/json" },
      body: JSON.stringify({
        fullName: "Forged Admin",
        phone: "+14155550107",
        roleKey: "super_admin",
      }),
    });
    assert.equal(denied.status, 401);

    const customerRegistration = await harness.auth.startOtp({
      phone: "+14155550110",
      purpose: "register",
      registration: { fullName: "Customer Account", email: null },
      remoteAddress: "127.0.0.1",
    });
    const customerSession = await harness.auth.verifyOtp({
      challengeId: customerRegistration.challengeId,
      code: "1234",
      remoteAddress: "127.0.0.1",
    });
    const customerDenied = await fetch(`${baseUrl}/api/v1/admin/users`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${customerSession.tokens.accessToken}`,
        origin: "http://localhost:5173",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        fullName: "Forged Admin",
        phone: "+14155550111",
        roleKey: "super_admin",
      }),
    });
    assert.equal(customerDenied.status, 403);

    const bootstrap = await harness.auth.createBootstrapAdmin({
      fullName: "Initial Admin",
      phone: "+14155550108",
      remoteAddress: "bootstrap-cli",
    });
    const adminSession = await harness.auth.verifyOtp({
      challengeId: bootstrap.challengeId,
      code: "1234",
      remoteAddress: "bootstrap-cli",
    });
    const invited = await fetch(`${baseUrl}/api/v1/admin/users`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${adminSession.tokens.accessToken}`,
        origin: "http://localhost:5173",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        fullName: "Business Owner",
        phone: "+14155550109",
        roleKey: "business_owner",
        tenantName: "Northwind Store",
      }),
    });
    assert.equal(invited.status, 201);
    const invitation = await invited.json() as { data: { challengeId: string; testCode: string } };
    const verification = await harness.auth.verifyOtp({
      challengeId: invitation.data.challengeId,
      code: invitation.data.testCode,
      remoteAddress: "127.0.0.1",
    });
    assert.deepEqual(verification.user.roles.map((role) => role.key), ["business_owner"]);
    assert.ok(verification.user.roles[0]?.tenantId);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await harness.database.close();
  }
});
