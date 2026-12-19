import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness } from "./harness.js";

test("web registration and session endpoints use HttpOnly cookies and stable error responses", async () => {
  const harness = await createHarness();
  const app = createApp(harness.config, harness.auth, harness.repository, harness.database);
  const server = app.listen(0);
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind a TCP port.");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const started = await fetch(`${baseUrl}/api/v1/auth/otp/start`, {
      method: "POST",
      headers: { origin: "http://localhost:5173", "content-type": "application/json" },
      body: JSON.stringify({
        phone: "+14155550130",
        purpose: "register",
        registration: { fullName: "Cookie Test", email: "cookie@example.test" },
      }),
    });
    assert.equal(started.status, 202);
    const challenge = await started.json() as { data: { challengeId: string; testCode: string } };
    assert.equal(challenge.data.testCode, "1234");

    const unknownLogin = await fetch(`${baseUrl}/api/v1/auth/otp/start`, {
      method: "POST",
      headers: { origin: "http://localhost:5173", "content-type": "application/json" },
      body: JSON.stringify({ phone: "+14155550131", purpose: "login" }),
    });
    assert.equal(unknownLogin.status, 202);
    const unknownLoginData = await unknownLogin.json() as { data: { testCode?: string } };
    assert.equal(unknownLoginData.data.testCode, undefined);

    const invalid = await fetch(`${baseUrl}/api/v1/auth/otp/verify`, {
      method: "POST",
      headers: { origin: "http://localhost:5173", "content-type": "application/json" },
      body: JSON.stringify({ challengeId: challenge.data.challengeId, code: "0000" }),
    });
    assert.equal(invalid.status, 401);
    assert.equal((await invalid.json() as { code: string }).code, "INVALID_OTP");
    assert.ok(invalid.headers.get("x-trace-id"));

    const verified = await fetch(`${baseUrl}/api/v1/auth/otp/verify`, {
      method: "POST",
      headers: { origin: "http://localhost:5173", "content-type": "application/json" },
      body: JSON.stringify({ challengeId: challenge.data.challengeId, code: challenge.data.testCode }),
    });
    assert.equal(verified.status, 200);
    const cookies = verified.headers.getSetCookie();
    assert.equal(cookies.length, 2);
    assert.ok(cookies.every((cookie) => /HttpOnly/i.test(cookie) && /SameSite=Strict/i.test(cookie)));
    const session = await verified.json() as { data: { redirectPath: string; user: { fullName: string } } };
    assert.equal(session.data.redirectPath, "/marketplace");
    assert.equal(session.data.user.fullName, "Cookie Test");
    assert.equal(JSON.stringify(session).includes("accessToken"), false);
    const cookieHeader = cookies.map((cookie) => cookie.split(";")[0]).join("; ");

    const current = await fetch(`${baseUrl}/api/v1/auth/me`, { headers: { cookie: cookieHeader } });
    assert.equal(current.status, 200);
    const refreshed = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: "POST",
      headers: { origin: "http://localhost:5173", cookie: cookieHeader },
    });
    assert.equal(refreshed.status, 200);
    assert.equal(JSON.stringify(await refreshed.json()).includes("refreshToken"), false);

    const logout = await fetch(`${baseUrl}/api/v1/auth/logout`, {
      method: "POST",
      headers: { origin: "http://localhost:5173", cookie: refreshed.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ") },
    });
    assert.equal(logout.status, 204);
    const invalidated = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { cookie: refreshed.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ") },
    });
    assert.equal(invalidated.status, 401);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await harness.database.close();
  }
});

test("API rejects foreign origins, malformed JSON, and unknown routes explicitly", async () => {
  const harness = await createHarness();
  const app = createApp(harness.config, harness.auth, harness.repository, harness.database);
  const server = app.listen(0);
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind a TCP port.");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const foreignOrigin = await fetch(`${baseUrl}/api/v1/auth/logout`, {
      method: "POST",
      headers: { origin: "https://attacker.example" },
    });
    assert.equal(foreignOrigin.status, 403);

    const malformed = await fetch(`${baseUrl}/api/v1/auth/otp/verify`, {
      method: "POST",
      headers: { origin: "http://localhost:5173", "content-type": "application/json" },
      body: "{",
    });
    assert.equal(malformed.status, 400);
    assert.equal((await malformed.json() as { code: string }).code, "INVALID_JSON");

    const missing = await fetch(`${baseUrl}/api/v1/unknown`);
    assert.equal(missing.status, 404);
    assert.equal((await missing.json() as { code: string }).code, "NOT_FOUND");
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await harness.database.close();
  }
});
