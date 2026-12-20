import assert from "node:assert/strict";
import test from "node:test";
import { AuthError } from "../auth-service.js";
import { AppError, ConflictError } from "../errors.js";
import { loadConfig } from "../config.js";
import { createHarness } from "./harness.js";

test("customer registration verifies a one-time development OTP before creating an account", async () => {
  const harness = await createHarness();
  try {
    const challenge = await harness.auth.startOtp({
      phone: " +1 (415) 555-0101 ",
      purpose: "register",
      registration: { fullName: "  Ada   Lovelace ", email: " ADA@EXAMPLE.COM " },
      remoteAddress: "127.0.0.1",
    });
    assert.equal(challenge.testCode, "1234");
    await assert.rejects(
      harness.auth.verifyOtp({
        challengeId: challenge.challengeId,
        code: "0000",
        remoteAddress: "127.0.0.1",
      }),
      (error: unknown) => error instanceof AuthError && error.code === "INVALID_OTP",
    );

    const session = await harness.auth.verifyOtp({
      challengeId: challenge.challengeId,
      code: "1234",
      remoteAddress: "127.0.0.1",
    });
    assert.equal(session.user.fullName, "Ada Lovelace");
    assert.equal(session.user.phone, "+14155550101");
    assert.equal(session.user.email, "ada@example.com");
    assert.deepEqual(session.user.roles.map((role) => role.key), ["customer"]);
    assert.ok(session.tokens.accessToken);

    await assert.rejects(
      harness.auth.verifyOtp({
        challengeId: challenge.challengeId,
        code: "1234",
        remoteAddress: "127.0.0.1",
      }),
      (error: unknown) => error instanceof AuthError && error.code === "OTP_ALREADY_USED",
    );
  } finally {
    await harness.database.close();
  }
});

test("OTP challenges enforce expiry, attempt limits and resend cooldown", async () => {
  const harness = await createHarness();
  try {
    const expiredChallenge = await harness.auth.startOtp({
      phone: "+14155550102",
      purpose: "register",
      registration: { fullName: "Expired User", email: null },
      remoteAddress: "127.0.0.2",
    });
    await harness.database.query(
      "UPDATE otp_challenges SET expires_at = now() - interval '1 second' WHERE id = $1",
      [expiredChallenge.challengeId],
    );
    await assert.rejects(
      harness.auth.verifyOtp({
        challengeId: expiredChallenge.challengeId,
        code: "1234",
        remoteAddress: "127.0.0.2",
      }),
      (error: unknown) => error instanceof AuthError && error.code === "OTP_EXPIRED",
    );

    const limitedChallenge = await harness.auth.startOtp({
      phone: "+14155550103",
      purpose: "register",
      registration: { fullName: "Limited User", email: null },
      remoteAddress: "127.0.0.3",
    });
    await assert.rejects(
      harness.auth.startOtp({
        phone: "+14155550103",
        purpose: "register",
        registration: { fullName: "Limited User", email: null },
        remoteAddress: "127.0.0.3",
      }),
      (error: unknown) => error instanceof AppError && error.code === "RATE_LIMITED",
    );
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        await harness.auth.verifyOtp({
          challengeId: limitedChallenge.challengeId,
          code: "9999",
          remoteAddress: "127.0.0.3",
        });
      } catch (error) {
        if (attempt === 4) {
          assert.ok(error instanceof AuthError);
          assert.equal(error.code, "OTP_ATTEMPTS_EXCEEDED");
        }
      }
    }
    await assert.rejects(
      harness.auth.verifyOtp({
        challengeId: limitedChallenge.challengeId,
        code: "1234",
        remoteAddress: "127.0.0.3",
      }),
      (error: unknown) => error instanceof AuthError && error.code === "OTP_ALREADY_USED",
    );

    for (let request = 0; request < 5; request += 1) {
      await harness.auth.startOtp({
        phone: `+1415555020${request}`,
        purpose: "register",
        registration: { fullName: `Rate User ${request}`, email: null },
        remoteAddress: "198.51.100.200",
      });
    }
    await assert.rejects(
      harness.auth.startOtp({
        phone: "+14155550205",
        purpose: "register",
        registration: { fullName: "Rate User 5", email: null },
        remoteAddress: "198.51.100.200",
      }),
      (error: unknown) => error instanceof AppError && error.code === "RATE_LIMITED",
    );
  } finally {
    await harness.database.close();
  }
});

test("suspended and unverified accounts cannot create sessions", async () => {
  const harness = await createHarness();
  try {
    const pending = await harness.database.query<{ id: string }>(
      `INSERT INTO users (full_name, phone_e164, status)
       VALUES ('Pending User', '+14155550120', 'pending') RETURNING id`,
    );
    await harness.database.query(
      `INSERT INTO user_role_assignments (user_id, role_id)
       SELECT $1, id FROM roles WHERE role_key = 'customer'`,
      [pending.rows[0]!.id],
    );
    const pendingChallenge = await harness.auth.startOtp({
      phone: "+14155550120",
      purpose: "login",
      remoteAddress: "127.0.0.20",
    });
    await assert.rejects(
      harness.auth.verifyOtp({
        challengeId: pendingChallenge.challengeId,
        code: "1234",
        remoteAddress: "127.0.0.20",
      }),
      (error: unknown) => error instanceof AuthError && error.code === "AUTHENTICATION_FAILED",
    );
    const reused = await harness.database.query<{ consumed_at: Date | null }>(
      "SELECT consumed_at FROM otp_challenges WHERE id = $1",
      [pendingChallenge.challengeId],
    );
    assert.ok(reused.rows[0]?.consumed_at);

    const suspended = await harness.database.query<{ id: string }>(
      `INSERT INTO users (full_name, phone_e164, status, phone_verified_at)
       VALUES ('Suspended User', '+14155550121', 'suspended', now()) RETURNING id`,
    );
    await harness.database.query(
      `INSERT INTO user_role_assignments (user_id, role_id)
       SELECT $1, id FROM roles WHERE role_key = 'customer'`,
      [suspended.rows[0]!.id],
    );
    const suspendedChallenge = await harness.auth.startOtp({
      phone: "+14155550121",
      purpose: "login",
      remoteAddress: "127.0.0.21",
    });
    await assert.rejects(
      harness.auth.verifyOtp({
        challengeId: suspendedChallenge.challengeId,
        code: "1234",
        remoteAddress: "127.0.0.21",
      }),
      (error: unknown) => error instanceof AuthError && error.code === "AUTHENTICATION_FAILED",
    );
  } finally {
    await harness.database.close();
  }
});

test("login issues rotating sessions and logout revokes the active session", async () => {
  const harness = await createHarness();
  try {
    const registration = await harness.auth.startOtp({
      phone: "+14155550104",
      purpose: "register",
      registration: { fullName: "Session User", email: null },
      remoteAddress: "127.0.0.4",
    });
    await harness.auth.verifyOtp({
      challengeId: registration.challengeId,
      code: "1234",
      remoteAddress: "127.0.0.4",
    });

    const login = await harness.auth.startOtp({
      phone: "+14155550104",
      purpose: "login",
      remoteAddress: "127.0.0.4",
    });
    const session = await harness.auth.verifyOtp({
      challengeId: login.challengeId,
      code: "1234",
      remoteAddress: "127.0.0.4",
    });
    assert.equal((await harness.auth.currentUser(session.tokens.accessToken)).id, session.user.id);

    const renewed = await harness.auth.refresh(session.tokens.refreshToken);
    await assert.rejects(
      harness.auth.refresh(session.tokens.refreshToken),
      (error: unknown) => error instanceof AuthError && error.code === "UNAUTHENTICATED",
    );
    await assert.rejects(
      harness.auth.currentUser(session.tokens.accessToken),
      (error: unknown) => error instanceof AuthError && error.code === "UNAUTHENTICATED",
    );
    await harness.auth.logout(renewed.tokens.accessToken);
    await assert.rejects(
      harness.auth.currentUser(renewed.tokens.accessToken),
      (error: unknown) => error instanceof AuthError && error.code === "UNAUTHENTICATED",
    );
  } finally {
    await harness.database.close();
  }
});

test("the controlled bootstrap creates one verified Super Admin and production rejects the development provider", async () => {
  const harness = await createHarness();
  try {
    const invitation = await harness.auth.createBootstrapAdmin({
      fullName: "Platform Admin",
      phone: "+14155550105",
      remoteAddress: "bootstrap-cli",
    });
    assert.equal(invitation.testCode, "1234");
    const session = await harness.auth.verifyOtp({
      challengeId: invitation.challengeId,
      code: "1234",
      remoteAddress: "bootstrap-cli",
    });
    assert.deepEqual(session.user.roles.map((role) => role.key), ["super_admin"]);
    assert.ok(session.user.permissions.some((permission) => permission.key === "users.create_privileged"));

    await assert.rejects(
      harness.auth.createBootstrapAdmin({
        fullName: "Second Admin",
        phone: "+14155550106",
        remoteAddress: "bootstrap-cli",
      }),
      (error: unknown) => error instanceof ConflictError,
    );
    assert.throws(
      () => loadConfig({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://test:test@localhost/test",
        OTP_PROVIDER: "development",
        OTP_HASH_SECRET: "production-test-secret-must-never-be-used",
        BANK_ENCRYPTION_KEY: "production-bank-key-must-be-set-explicitly-0001",
      }),
      /Production requires OTP_PROVIDER=disabled or demo-allowlist/,
    );
    assert.throws(
      () => loadConfig({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://test:test@localhost/test",
        OTP_PROVIDER: "disabled",
        OTP_HASH_SECRET: "production-test-secret-must-never-be-used",
      }),
      /Production requires an explicit BANK_ENCRYPTION_KEY/,
    );
    const production = loadConfig({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://test:test@localhost/test",
      OTP_PROVIDER: "disabled",
      OTP_HASH_SECRET: "production-test-secret-must-never-be-used",
      BANK_ENCRYPTION_KEY: "production-bank-key-must-be-set-explicitly-0001",
    });
    assert.equal(production.otpProvider, "disabled");
  } finally {
    await harness.database.close();
  }
});

test("self-signup grants the requested account role and defaults to customer", async () => {
  const harness = await createHarness();
  try {
    const cases = [
      { phone: "+14155550201", accountType: "business_owner" as const, role: "business_owner" },
      { phone: "+14155550202", accountType: "delivery_boy" as const, role: "delivery_boy" },
      { phone: "+14155550203", accountType: undefined, role: "customer" },
    ];
    for (const item of cases) {
      const challenge = await harness.auth.startOtp({
        phone: item.phone,
        purpose: "register",
        registration: { fullName: "Self Signup", email: null, accountType: item.accountType },
        remoteAddress: "127.0.0.3",
      });
      const session = await harness.auth.verifyOtp({
        challengeId: challenge.challengeId,
        code: "1234",
        remoteAddress: "127.0.0.3",
      });
      assert.deepEqual(session.user.roles.map((role) => role.key), [item.role]);
    }
  } finally {
    await harness.database.close();
  }
});
