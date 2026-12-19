import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { hashPassword } from "../password.js";
import { createHarness, createOwnerSession } from "./harness.js";

test("password sign-in issues a session only for the right password", async () => {
  const harness = await createHarness();
  await createOwnerSession(harness.database);
  await harness.database.query(
    "UPDATE users SET password_hash = $2 WHERE phone_e164 = $1",
    ["+14155550123", await hashPassword("correct-horse-42")],
  );
  const app = createApp(harness.config, harness.auth, harness.repository, harness.database);
  const server = app.listen(0);
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind.");
    const base = `http://127.0.0.1:${address.port}`;
    const login = (password: string, phone = "+14155550123") => fetch(`${base}/api/v1/auth/password/login`, {
      method: "POST",
      headers: { origin: "http://localhost:5173", "content-type": "application/json" },
      body: JSON.stringify({ phone, password }),
    });

    const good = await login("correct-horse-42");
    assert.equal(good.status, 200);
    assert.ok(good.headers.getSetCookie().some((value) => value.startsWith("oss_access=")));
    const body = await good.json() as { data: { user: { phone: string }; redirectPath: string } };
    assert.equal(body.data.user.phone, "+14155550123");
    assert.equal(body.data.redirectPath, "/business");

    const wrong = await login("not-the-password");
    assert.equal(wrong.status, 401);
    assert.equal(((await wrong.json()) as { code: string }).code, "INVALID_CREDENTIALS");

    const unknown = await login("correct-horse-42", "+14155550199");
    assert.equal(unknown.status, 401);
    assert.equal(((await unknown.json()) as { code: string }).code, "INVALID_CREDENTIALS");

    const methods = await fetch(`${base}/api/v1/auth/methods`, { headers: { origin: "http://localhost:5173" } });
    assert.deepEqual(await methods.json(), { data: { password: true, codeSignIn: true } });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await harness.client.close();
  }
});
