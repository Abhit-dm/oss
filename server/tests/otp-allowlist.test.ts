import assert from "node:assert/strict";
import test from "node:test";
import { loadConfig } from "../config.js";
import { DEMO_ALLOWLIST_PHONES, DemoAllowlistOtpProvider, issuesFixedCodeFor } from "../otp-provider.js";

const productionEnv = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://test:test@localhost/test",
  OTP_HASH_SECRET: "production-test-secret-must-never-be-used",
  BANK_ENCRYPTION_KEY: "production-bank-key-must-be-set-explicitly-0001",
};

test("demo-allowlist issues the fixed code to demo accounts for sign-in", () => {
  assert.equal(issuesFixedCodeFor("demo-allowlist", "+919000000101", "login", true), true);
  assert.equal(issuesFixedCodeFor("demo-allowlist", "+919000000201", "login", true), true);
  assert.equal(issuesFixedCodeFor("demo-allowlist", "+919000000301", "login", true), true);
  assert.equal(issuesFixedCodeFor("demo-allowlist", "+919000000401", "login", true), true);
});

test("demo-allowlist never issues the fixed code to staff or to unknown numbers signing in", () => {
  assert.equal(issuesFixedCodeFor("demo-allowlist", "+919000000002", "login", true), false, "staff numbers never get a fixed code");
  assert.equal(issuesFixedCodeFor("demo-allowlist", "+919000000001", "login", true), false, "super admin never gets a fixed code");
  assert.equal(issuesFixedCodeFor("demo-allowlist", "+14155550101", "login", false), false);
});

test("demo-allowlist allows the fixed code for new sign-ups only, never for an existing account", () => {
  assert.equal(issuesFixedCodeFor("demo-allowlist", "+919492581828", "register", false), true);
  assert.equal(issuesFixedCodeFor("demo-allowlist", "+919492581828", "register", true), false, "existing accounts are never taken over");
});

test("disabled never issues a fixed code, and development issues one for every number", () => {
  assert.equal(issuesFixedCodeFor("disabled", "+919000000101", "login", true), false);
  assert.equal(issuesFixedCodeFor("development", "+14155550101", "login", false), true);
});

test("the demo allowlist provider shows a test code only for the fixed code", async () => {
  const provider = new DemoAllowlistOtpProvider();
  assert.equal((await provider.send("+919492581828", "1234")).testCode, "1234");
  assert.equal((await provider.send("+919000000002", "123456")).testCode, undefined, "random codes are never shown");
});

test("production accepts demo-allowlist but still refuses the development provider", () => {
  const config = loadConfig({ ...productionEnv, OTP_PROVIDER: "demo-allowlist" });
  assert.equal(config.otpProvider, "demo-allowlist");
  assert.throws(() => loadConfig({ ...productionEnv, OTP_PROVIDER: "development" }), /Production requires OTP_PROVIDER/);
  assert.equal(DEMO_ALLOWLIST_PHONES.size, 4);
});
