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

test("demo-allowlist issues the fixed code only for the demo customer-type accounts", () => {
  assert.equal(issuesFixedCodeFor("demo-allowlist", "+919000000101"), true);
  assert.equal(issuesFixedCodeFor("demo-allowlist", "+919000000201"), true);
  assert.equal(issuesFixedCodeFor("demo-allowlist", "+919000000301"), true);
  assert.equal(issuesFixedCodeFor("demo-allowlist", "+919000000401"), true);
  assert.equal(issuesFixedCodeFor("demo-allowlist", "+919000000002"), false, "staff numbers never get a fixed code");
  assert.equal(issuesFixedCodeFor("demo-allowlist", "+919000000001"), false, "super admin never gets a fixed code");
  assert.equal(issuesFixedCodeFor("demo-allowlist", "+14155550101"), false);
});

test("disabled never issues a fixed code, and development issues one for every number", () => {
  assert.equal(issuesFixedCodeFor("disabled", "+919000000101"), false);
  assert.equal(issuesFixedCodeFor("development", "+14155550101"), true);
});

test("the demo allowlist provider returns a test code only for allowlisted numbers", async () => {
  const provider = new DemoAllowlistOtpProvider();
  assert.equal((await provider.send("+919000000101", "123456")).testCode, "1234");
  assert.equal((await provider.send("+919000000002", "123456")).testCode, undefined);
});

test("production accepts demo-allowlist but still refuses the development provider", () => {
  const config = loadConfig({ ...productionEnv, OTP_PROVIDER: "demo-allowlist" });
  assert.equal(config.otpProvider, "demo-allowlist");
  assert.throws(() => loadConfig({ ...productionEnv, OTP_PROVIDER: "development" }), /Production requires OTP_PROVIDER/);
  assert.equal(DEMO_ALLOWLIST_PHONES.size, 4);
});
