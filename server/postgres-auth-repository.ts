import { timingSafeEqual } from "node:crypto";
import type { AuthRepository, ChallengeStart, PasswordAccount, PublicUser, PrivilegedUserCreateInput, SessionResult, VerifyChallengeInput, VerifyChallengeResult } from "./auth-types.js";
import { EMPLOYEE_GRANTABLE_PERMISSIONS } from "./auth-types.js";
import type { Database, QueryExecutor } from "./database.js";
import { ConflictError, RateLimitError } from "./errors.js";

type UserRow = {
  id: string;
  full_name: string;
  phone_e164: string;
  email: string | null;
  status: PublicUser["status"];
  phone_verified_at?: Date | null;
};

// Test numbers that skip the hourly sign-in code limit. The resend cooldown still applies to them.
const HOURLY_LIMIT_EXEMPT_PHONES = new Set(["+918985109011"]);

function equalHash(a: string, b: string): boolean {
  if (!/^[\da-f]{64}$/i.test(a) || !/^[\da-f]{64}$/i.test(b)) return false;
  return timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

function publicUser(row: UserRow, roles: PublicUser["roles"], permissions: PublicUser["permissions"]): PublicUser {
  return {
    id: row.id,
    fullName: row.full_name,
    phone: row.phone_e164,
    email: row.email,
    status: row.status,
    roles,
    permissions,
  };
}

export class PostgresAuthRepository implements AuthRepository {
  constructor(private readonly database: Database) {}

  async findRoleKeysByPhone(phone: string): Promise<string[]> {
    const result = await this.database.query<{ role_key: string }>(
      `SELECT r.role_key FROM users u
       JOIN user_role_assignments ura ON ura.user_id = u.id AND ura.revoked_at IS NULL
       JOIN roles r ON r.id = ura.role_id
       WHERE u.phone_e164 = $1`,
      [phone],
    );
    return result.rows.map((row) => row.role_key);
  }

  async findPasswordAccount(phone: string): Promise<PasswordAccount | null> {
    const result = await this.database.query<{ id: string; status: PublicUser["status"]; password_hash: string | null }>(
      "SELECT id, status, password_hash FROM users WHERE phone_e164 = $1",
      [phone],
    );
    const row = result.rows[0];
    if (!row) return null;
    return { userId: row.id, status: row.status, passwordHash: row.password_hash };
  }

  async createPasswordSession(input: Parameters<AuthRepository["createPasswordSession"]>[0]): Promise<SessionResult | null> {
    return this.database.transaction(async (connection) => {
      const found = await connection.query<UserRow>(
        "SELECT id, full_name, phone_e164, email, status FROM users WHERE id = $1 AND status = 'active'",
        [input.userId],
      );
      const row = found.rows[0];
      if (!row) return null;
      const roles = await connection.query<{ role_key: string }>(
        `SELECT r.role_key FROM user_role_assignments ura JOIN roles r ON r.id = ura.role_id
         LEFT JOIN tenants t ON t.id = ura.tenant_id
         WHERE ura.user_id = $1 AND ura.revoked_at IS NULL AND (ura.tenant_id IS NULL OR t.status = 'active')`,
        [row.id],
      );
      if (roles.rows.length === 0) return null;
      await connection.query(
        `INSERT INTO user_sessions
          (user_id, access_token_hash, refresh_token_hash, access_expires_at, refresh_expires_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [row.id, input.accessTokenHash, input.refreshTokenHash, input.accessExpiresAt, input.refreshExpiresAt],
      );
      await connection.query("UPDATE users SET updated_at = $2 WHERE id = $1", [row.id, input.now]);
      return {
        user: await this.loadPublicUser(connection, row),
        tokens: { accessToken: "", refreshToken: "" },
        accessExpiresAt: input.accessExpiresAt,
        refreshExpiresAt: input.refreshExpiresAt,
      };
    });
  }

  async createChallenge(input: ChallengeStart): Promise<boolean> {
    return this.database.transaction(async (connection) => {
      await this.enforceLimits(connection, input);
      const eligibility = input.purpose === "login"
        ? await connection.query<{ eligible: boolean }>(
            `SELECT EXISTS (
               SELECT 1 FROM users
               WHERE phone_e164 = $1 AND status = 'active' AND phone_verified_at IS NOT NULL
             ) AS eligible`,
            [input.phone],
          )
        : await connection.query<{ eligible: boolean }>(
            `SELECT NOT EXISTS (
               SELECT 1 FROM users
               WHERE phone_e164 = $1 OR ($2::text IS NOT NULL AND lower(email) = $2)
             ) AS eligible`,
            [input.phone, input.registration?.email ?? null],
          );
      const shouldDeliver = eligibility.rows[0]?.eligible ?? false;
      await connection.query(
        `UPDATE otp_challenges
         SET consumed_at = now()
         WHERE phone_e164 = $1 AND purpose = $2 AND consumed_at IS NULL`,
        [input.phone, input.purpose],
      );
      await connection.query(
        `INSERT INTO otp_challenges
          (id, phone_e164, purpose, registration_payload, code_hash, request_ip_hash,
           max_attempts, expires_at, resend_after)
         VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9)`,
        [
          input.id,
          input.phone,
          input.purpose,
          input.registration ? JSON.stringify(input.registration) : null,
          input.codeHash,
          input.requestIpHash,
          input.maxAttempts,
          input.expiresAt,
          input.resendAfter,
        ],
      );
      return shouldDeliver;
    });
  }

  async getChallenge(id: string) {
    const result = await this.database.query<{ id: string; phone_e164: string; purpose: ChallengeStart["purpose"] }>(
      "SELECT id, phone_e164, purpose FROM otp_challenges WHERE id = $1",
      [id],
    );
    const row = result.rows[0];
    return row ? { id: row.id, phone: row.phone_e164, purpose: row.purpose } : null;
  }

  async verifyChallenge(input: VerifyChallengeInput): Promise<VerifyChallengeResult> {
    return this.database.transaction(async (connection) => {
      const challengeResult = await connection.query<{
        id: string;
        phone_e164: string;
        purpose: ChallengeStart["purpose"];
        registration_payload: { fullName: string; email: string | null; accountType?: string } | null;
        code_hash: string;
        attempts: number;
        max_attempts: number;
        expires_at: Date;
        consumed_at: Date | null;
      }>(
        `        SELECT id, phone_e164, purpose, registration_payload, code_hash, attempts,
                max_attempts, expires_at, consumed_at
         FROM otp_challenges WHERE id = $1 FOR UPDATE`,
        [input.challengeId],
      );
      const challenge = challengeResult.rows[0];
      if (!challenge) return { kind: "not_found" };
      if (challenge.consumed_at) return { kind: "consumed" };
      if (new Date(challenge.expires_at).getTime() <= input.now.getTime()) {
        await connection.query("UPDATE otp_challenges SET consumed_at = $2 WHERE id = $1", [challenge.id, input.now]);
        return { kind: "expired" };
      }
      if (challenge.attempts >= challenge.max_attempts) {
        await connection.query("UPDATE otp_challenges SET consumed_at = $2 WHERE id = $1", [challenge.id, input.now]);
        return { kind: "locked" };
      }
      if (!equalHash(challenge.code_hash, input.codeHash)) {
        const attempts = challenge.attempts + 1;
        await connection.query(
          "UPDATE otp_challenges SET attempts = $2, consumed_at = CASE WHEN $2 >= max_attempts THEN $3 ELSE consumed_at END WHERE id = $1",
          [challenge.id, attempts, input.now],
        );
        return attempts >= challenge.max_attempts ? { kind: "locked" } : { kind: "invalid" };
      }

      let user: UserRow | undefined;
      if (challenge.purpose === "register") {
        if (!challenge.registration_payload) return { kind: "account_conflict" };
        const inserted = await connection.query<UserRow>(
          `INSERT INTO users (full_name, phone_e164, email, status, phone_verified_at)
           VALUES ($1, $2, $3, 'active', $4)
           ON CONFLICT DO NOTHING
           RETURNING id, full_name, phone_e164, email, status`,
          [
            challenge.registration_payload.fullName,
            challenge.phone_e164,
            challenge.registration_payload.email,
            input.now,
          ],
        );
        user = inserted.rows[0];
        if (!user) {
          await connection.query("UPDATE otp_challenges SET consumed_at = $2 WHERE id = $1", [challenge.id, input.now]);
          return { kind: "account_conflict" };
        }
        // Self-signup grants one global role. Business and delivery roles start
        // unapproved; their routes gate on approval, not on the role alone.
        const accountRole = challenge.registration_payload.accountType ?? "customer";
        const roleKey = ["customer", "business_owner", "delivery_boy"].includes(accountRole)
          ? accountRole
          : "customer";
        await connection.query(
          `INSERT INTO user_role_assignments (user_id, role_id)
           SELECT $1, id FROM roles WHERE role_key = $2`,
          [user.id, roleKey],
        );
        await connection.query(
          "INSERT INTO audit_events (actor_user_id, subject_user_id, action) VALUES ($1, $1, 'user.registered')",
          [user.id],
        );
      } else {
        const found = await connection.query<UserRow>(
          "SELECT id, full_name, phone_e164, email, status, phone_verified_at FROM users WHERE phone_e164 = $1 FOR UPDATE",
          [challenge.phone_e164],
        );
        user = found.rows[0];
        if (!user) {
          await connection.query("UPDATE otp_challenges SET consumed_at = $2 WHERE id = $1", [challenge.id, input.now]);
          return { kind: "account_unavailable" };
        }
        if (challenge.purpose === "employee_invite" || challenge.purpose === "admin_invite") {
          if (user.status !== "pending") {
            await connection.query("UPDATE otp_challenges SET consumed_at = $2 WHERE id = $1", [challenge.id, input.now]);
            return { kind: "account_unavailable" };
          }
          const activated = await connection.query<UserRow>(
            `UPDATE users SET status = 'active', phone_verified_at = $2, updated_at = $2
             WHERE id = $1 AND status = 'pending'
             RETURNING id, full_name, phone_e164, email, status`,
            [user.id, input.now],
          );
          user = activated.rows[0];
        } else if (user.status !== "active" || !user.phone_verified_at) {
          await connection.query("UPDATE otp_challenges SET consumed_at = $2 WHERE id = $1", [challenge.id, input.now]);
          return { kind: "account_unavailable" };
        }
      }
      if (!user) {
        await connection.query("UPDATE otp_challenges SET consumed_at = $2 WHERE id = $1", [challenge.id, input.now]);
        return { kind: "account_unavailable" };
      }

      const roles = await connection.query<{ role_key: string; tenant_id: string | null }>(
        `SELECT r.role_key, ura.tenant_id
         FROM user_role_assignments ura JOIN roles r ON r.id = ura.role_id
         LEFT JOIN tenants t ON t.id = ura.tenant_id
         WHERE ura.user_id = $1 AND ura.revoked_at IS NULL
           AND (ura.tenant_id IS NULL OR t.status = 'active')`,
        [user.id],
      );
      const permissions = await this.loadPermissions(connection, user.id);
      if (roles.rows.length === 0) {
        await connection.query("UPDATE otp_challenges SET consumed_at = $2 WHERE id = $1", [challenge.id, input.now]);
        return { kind: "account_unavailable" };
      }
      await connection.query("UPDATE otp_challenges SET consumed_at = $2 WHERE id = $1", [challenge.id, input.now]);
      await connection.query(
        `INSERT INTO user_sessions
          (user_id, access_token_hash, refresh_token_hash, access_expires_at, refresh_expires_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [user.id, input.accessTokenHash, input.refreshTokenHash, input.accessExpiresAt, input.refreshExpiresAt],
      );
      return {
        kind: "success",
        session: {
          user: publicUser(
            user,
            roles.rows.map((row) => ({ key: row.role_key, tenantId: row.tenant_id })),
            permissions,
          ),
          tokens: { accessToken: "", refreshToken: "" },
          accessExpiresAt: input.accessExpiresAt,
          refreshExpiresAt: input.refreshExpiresAt,
        },
      };
    });
  }

  async readSession(accessTokenHash: string, now: Date): Promise<PublicUser | null> {
    const result = await this.database.query<UserRow>(
      `SELECT u.id, u.full_name, u.phone_e164, u.email, u.status
       FROM user_sessions s JOIN users u ON u.id = s.user_id
       WHERE s.access_token_hash = $1 AND s.revoked_at IS NULL
         AND s.access_expires_at > $2 AND u.status = 'active'`,
      [accessTokenHash, now],
    );
    const row = result.rows[0];
    return row ? this.loadPublicUser(this.database, row) : null;
  }

  async rotateSession(
    refreshTokenHash: string,
    nextAccessTokenHash: string,
    nextRefreshTokenHash: string,
    accessExpiresAt: Date,
    refreshExpiresAt: Date,
    now: Date,
  ): Promise<SessionResult | null> {
    return this.database.transaction(async (connection) => {
      const rotated = await connection.query<UserRow>(
        `UPDATE user_sessions s
         SET access_token_hash = $2, refresh_token_hash = $3,
             access_expires_at = $4, refresh_expires_at = $5, last_seen_at = $6
         FROM users u
         WHERE s.user_id = u.id AND s.refresh_token_hash = $1
           AND s.revoked_at IS NULL AND s.refresh_expires_at > $6 AND u.status = 'active'
         RETURNING u.id, u.full_name, u.phone_e164, u.email, u.status`,
        [refreshTokenHash, nextAccessTokenHash, nextRefreshTokenHash, accessExpiresAt, refreshExpiresAt, now],
      );
      const row = rotated.rows[0];
      if (!row) return null;
      const user = await this.loadPublicUser(connection, row);
      return {
        user,
        tokens: { accessToken: "", refreshToken: "" },
        accessExpiresAt,
        refreshExpiresAt,
      };
    });
  }

  async revokeSession(tokenHash: string, now: Date): Promise<void> {
    await this.database.query(
      `UPDATE user_sessions SET revoked_at = $2
       WHERE revoked_at IS NULL AND (access_token_hash = $1 OR refresh_token_hash = $1)`,
      [tokenHash, now],
    );
  }

  async createEmployee(input: Parameters<AuthRepository["createEmployee"]>[0]): Promise<void> {
    await this.database.transaction(async (connection) => {
      await this.enforceLimits(connection, input.otpChallenge);
      const allowed = new Set<string>(EMPLOYEE_GRANTABLE_PERMISSIONS);
      if (input.permissionKeys.some((key) => !allowed.has(key))) {
        throw new ConflictError("One or more requested permissions cannot be delegated.");
      }

      const employee = await connection.query<UserRow>(
        `INSERT INTO users (full_name, phone_e164, email, status)
         VALUES ($1, $2, $3, 'pending')
         ON CONFLICT DO NOTHING
         RETURNING id, full_name, phone_e164, email, status`,
        [input.fullName, input.phone, input.email],
      );
      const user = employee.rows[0];
      if (!user) throw new ConflictError("An account already uses this phone number or email address.");
      await connection.query(
        `INSERT INTO employee_profiles (user_id, tenant_id, job_title, created_by)
         VALUES ($1, $2, $3, $4)`,
        [user.id, input.tenantId, input.jobTitle, input.actorId],
      );
      await connection.query(
        `INSERT INTO user_role_assignments (user_id, role_id, tenant_id, granted_by)
         SELECT $1, id, $2, $3 FROM roles WHERE role_key = 'vendor'`,
        [user.id, input.tenantId, input.actorId],
      );
      await connection.query(
        `INSERT INTO user_permission_grants (user_id, permission_id, tenant_id, granted_by)
         SELECT $1, p.id, $2, $3 FROM permissions p
         WHERE p.permission_key = ANY($4::text[])`,
        [user.id, input.tenantId, input.actorId, input.permissionKeys],
      );
      await connection.query(
        `INSERT INTO otp_challenges
          (id, phone_e164, purpose, user_id, code_hash, request_ip_hash, max_attempts, expires_at, resend_after)
         VALUES ($1, $2, 'employee_invite', $3, $4, $5, $6, $7, $8)`,
        [
          input.otpChallenge.id,
          input.phone,
          user.id,
          input.otpChallenge.codeHash,
          input.otpChallenge.requestIpHash,
          input.otpChallenge.maxAttempts,
          input.otpChallenge.expiresAt,
          input.otpChallenge.resendAfter,
        ],
      );
      await connection.query(
        `INSERT INTO audit_events (actor_user_id, tenant_id, subject_user_id, action)
         VALUES ($1, $2, $3, 'employee.invited')`,
        [input.actorId, input.tenantId, user.id],
      );
    });
  }

  async createPrivilegedUser(input: PrivilegedUserCreateInput): Promise<string> {
    return this.insertInvitedUser(input, false);
  }

  async createBootstrapAdmin(input: PrivilegedUserCreateInput): Promise<string> {
    if (input.roleKey !== "super_admin" || input.actorId !== null || input.tenantId !== null) {
      throw new ConflictError("Bootstrap can only create the initial platform administrator.");
    }
    return this.insertInvitedUser(input, true);
  }

  async updateGlobalPermissions(input: {
    userId: string;
    actorId: string;
    permissionKeys: string[];
  }): Promise<boolean> {
    return this.database.transaction(async (connection) => {
      const target = await connection.query<{ id: string }>(
        "SELECT id FROM users WHERE id = $1 FOR UPDATE",
        [input.userId],
      );
      if (!target.rows[0]) return false;
      const permissionRows = await connection.query<{ id: string; permission_key: string }>(
        "SELECT id, permission_key FROM permissions WHERE permission_key = ANY($1::text[])",
        [input.permissionKeys],
      );
      if (permissionRows.rows.length !== new Set(input.permissionKeys).size) {
        throw new ConflictError("One or more permissions are not configured.");
      }
      await connection.query(
        `UPDATE user_permission_grants SET revoked_at = now()
         WHERE user_id = $1 AND tenant_id IS NULL AND revoked_at IS NULL`,
        [input.userId],
      );
      for (const permission of permissionRows.rows) {
        await connection.query(
          `INSERT INTO user_permission_grants (user_id, permission_id, granted_by)
           VALUES ($1, $2, $3)`,
          [input.userId, permission.id, input.actorId],
        );
      }
      await connection.query(
        `INSERT INTO audit_events (actor_user_id, subject_user_id, action, metadata)
         VALUES ($1, $2, 'user.global_permissions_updated', jsonb_build_object('permissions', $3::text[]))`,
        [input.actorId, input.userId, input.permissionKeys],
      );
      return true;
    });
  }

  async updateAccountStatus(input: {
    userId: string;
    actorId: string;
    status: "active" | "suspended" | "disabled";
  }): Promise<boolean> {
    return this.database.transaction(async (connection) => {
      const updated = await connection.query<{ id: string }>(
        `UPDATE users SET status = $2, updated_at = now()
         WHERE id = $1 AND ($2 <> 'active' OR phone_verified_at IS NOT NULL)
         RETURNING id`,
        [input.userId, input.status],
      );
      if (!updated.rows[0]) return false;
      if (input.status !== "active") {
        await connection.query(
          "UPDATE user_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL",
          [input.userId],
        );
      }
      await connection.query(
        `INSERT INTO audit_events (actor_user_id, subject_user_id, action, metadata)
         VALUES ($1, $2, 'user.status_updated', jsonb_build_object('status', $3::text))`,
        [input.actorId, input.userId, input.status],
      );
      return true;
    });
  }

  async updateEmployeeProfile(input: Parameters<AuthRepository["updateEmployeeProfile"]>[0]): Promise<boolean> {
    return this.database.transaction(async (connection) => {
      const membership = await connection.query<{ user_id: string }>(
        `SELECT ep.user_id FROM employee_profiles ep
         JOIN user_role_assignments ura ON ura.user_id = ep.user_id AND ura.tenant_id = ep.tenant_id
         WHERE ep.tenant_id = $1 AND ep.user_id = $2 AND ura.revoked_at IS NULL
         FOR UPDATE`,
        [input.tenantId, input.userId],
      );
      if (!membership.rows[0]) return false;
      await connection.query(
        `UPDATE users SET
           full_name = CASE WHEN $2::boolean THEN $3::text ELSE full_name END,
           email = CASE WHEN $4::boolean THEN $5::text ELSE email END,
           updated_at = now()
         WHERE id = $1`,
        [
          input.userId,
          input.fullName !== undefined,
          input.fullName ?? null,
          input.email !== undefined,
          input.email ?? null,
        ],
      );
      await connection.query(
        `UPDATE employee_profiles SET job_title = CASE WHEN $3::boolean THEN $4::text ELSE job_title END
         WHERE user_id = $1 AND tenant_id = $2`,
        [input.userId, input.tenantId, input.jobTitle !== undefined, input.jobTitle ?? null],
      );
      await connection.query(
        `INSERT INTO audit_events (actor_user_id, tenant_id, subject_user_id, action)
         VALUES ($1, $2, $3, 'employee.profile_updated')`,
        [input.actorId, input.tenantId, input.userId],
      );
      return true;
    });
  }

  async updateEmployeePermissions(input: Parameters<AuthRepository["updateEmployeePermissions"]>[0]): Promise<boolean> {
    return this.database.transaction(async (connection) => {
      const allowed = new Set<string>(EMPLOYEE_GRANTABLE_PERMISSIONS);
      if (input.permissionKeys.some((key) => !allowed.has(key))) {
        throw new ConflictError("One or more requested permissions cannot be delegated.");
      }
      const employee = await connection.query<{ id: string }>(
        `SELECT ep.user_id AS id FROM employee_profiles ep
         JOIN user_role_assignments ura ON ura.user_id = ep.user_id AND ura.tenant_id = ep.tenant_id
         WHERE ep.tenant_id = $1 AND ep.user_id = $2 AND ura.revoked_at IS NULL
         FOR UPDATE`,
        [input.tenantId, input.userId],
      );
      if (!employee.rows[0]) return false;
      const ownerGrants = await connection.query<{ permission_key: string }>(
        `SELECT DISTINCT p.permission_key
         FROM user_role_assignments ura
         JOIN role_permissions rp ON rp.role_id = ura.role_id
         JOIN permissions p ON p.id = rp.permission_id
         WHERE ura.user_id = $1 AND ura.tenant_id = $2 AND ura.revoked_at IS NULL
         UNION
         SELECT DISTINCT p.permission_key
         FROM user_permission_grants upg
         JOIN permissions p ON p.id = upg.permission_id
         WHERE upg.user_id = $1 AND upg.tenant_id = $2 AND upg.revoked_at IS NULL`,
        [input.actorId, input.tenantId],
      );
      const ownerPermissionSet = new Set(ownerGrants.rows.map((row) => row.permission_key));
      if (input.permissionKeys.some((key) => !ownerPermissionSet.has(key))) {
        throw new ConflictError("Owners may only delegate permissions they hold.");
      }
      await connection.query(
        `UPDATE user_permission_grants upg SET revoked_at = now()
         FROM permissions p
         WHERE upg.permission_id = p.id AND upg.user_id = $1 AND upg.tenant_id = $2
           AND upg.revoked_at IS NULL AND p.permission_key = ANY($3::text[])`,
        [input.userId, input.tenantId, EMPLOYEE_GRANTABLE_PERMISSIONS],
      );
      await connection.query(
        `INSERT INTO user_permission_grants (user_id, permission_id, tenant_id, granted_by)
         SELECT $1, p.id, $2, $3 FROM permissions p
         WHERE p.permission_key = ANY($4::text[])`,
        [input.userId, input.tenantId, input.actorId, input.permissionKeys],
      );
      await connection.query(
        `INSERT INTO audit_events (actor_user_id, tenant_id, subject_user_id, action, metadata)
         VALUES ($1, $2, $3, 'employee.permissions_updated', jsonb_build_object('permissions', $4::text[]))`,
        [input.actorId, input.tenantId, input.userId, input.permissionKeys],
      );
      return true;
    });
  }

  async updateEmployeeStatus(input: Parameters<AuthRepository["updateEmployeeStatus"]>[0]): Promise<boolean> {
    return this.database.transaction(async (connection) => {
      const updated = await connection.query<{ user_id: string }>(
        `UPDATE user_role_assignments ura
         SET revoked_at = CASE WHEN $3 = 'active' THEN NULL ELSE now() END
         FROM employee_profiles ep, users u
         WHERE ura.user_id = ep.user_id AND ura.tenant_id = ep.tenant_id
           AND ep.user_id = u.id AND ep.tenant_id = $1 AND ep.user_id = $2
           AND ura.revoked_at IS NULL
           AND u.phone_verified_at IS NOT NULL
         RETURNING ura.user_id`,
        [input.tenantId, input.userId, input.status],
      );
      if (!updated.rows[0] && input.status === "active") {
        const exists = await connection.query<{ user_id: string }>(
          `UPDATE user_role_assignments ura
           SET revoked_at = NULL
           FROM employee_profiles ep, users u
           WHERE ura.user_id = ep.user_id AND ura.tenant_id = ep.tenant_id
             AND ep.user_id = u.id AND ep.tenant_id = $1 AND ep.user_id = $2
             AND u.phone_verified_at IS NOT NULL
           RETURNING ura.user_id`,
          [input.tenantId, input.userId],
        );
        if (!exists.rows[0]) return false;
      } else if (!updated.rows[0]) {
        const revoked = await connection.query<{ user_id: string }>(
          `UPDATE user_role_assignments ura
           SET revoked_at = now()
           FROM employee_profiles ep
           WHERE ura.user_id = ep.user_id AND ura.tenant_id = ep.tenant_id
             AND ep.tenant_id = $1 AND ep.user_id = $2 AND ura.revoked_at IS NULL
           RETURNING ura.user_id`,
          [input.tenantId, input.userId],
        );
        if (!revoked.rows[0]) return false;
      }
      await connection.query(
        `INSERT INTO audit_events (actor_user_id, tenant_id, subject_user_id, action, metadata)
         VALUES ($1, $2, $3, 'employee.status_updated', jsonb_build_object('status', $4::text))`,
        [input.actorId, input.tenantId, input.userId, input.status],
      );
      return true;
    });
  }

  async listEmployees(tenantId: string): Promise<unknown[]> {
    const result = await this.database.query(
      `SELECT u.id, u.full_name AS "fullName", u.phone_e164 AS phone, u.email,
              u.status, u.phone_verified_at AS "phoneVerifiedAt", ep.job_title AS "jobTitle",
              (ura.revoked_at IS NULL) AS active,
              COALESCE(array_agg(DISTINCT p.permission_key) FILTER (WHERE p.permission_key IS NOT NULL), '{}') AS permissions
       FROM employee_profiles ep
       JOIN users u ON u.id = ep.user_id
       JOIN user_role_assignments ura ON ura.user_id = ep.user_id AND ura.tenant_id = ep.tenant_id
       LEFT JOIN user_permission_grants upg
         ON upg.user_id = ep.user_id AND upg.tenant_id = ep.tenant_id AND upg.revoked_at IS NULL
       LEFT JOIN permissions p ON p.id = upg.permission_id
       WHERE ep.tenant_id = $1
       GROUP BY u.id, ep.job_title, ura.revoked_at
       ORDER BY min(ep.created_at)
       LIMIT 100`,
      [tenantId],
    );
    return result.rows;
  }

  private async insertInvitedUser(input: PrivilegedUserCreateInput, bootstrap: boolean): Promise<string> {
    const globalRoles = new Set(["super_admin", "oss_employee", "crm_executive", "affiliate_partner"]);
    const tenantRoles = new Set(["business_owner", "vendor", "delivery_boy", "fleet_manager"]);
    if (!globalRoles.has(input.roleKey) && !tenantRoles.has(input.roleKey)) {
      throw new ConflictError("This account type cannot be assigned through an invitation.");
    }
    if (input.roleKey === "business_owner") {
      if (!input.tenantName?.trim() || input.tenantId) {
        throw new ConflictError("A new business owner invitation requires a business name.");
      }
    } else if (input.roleKey !== "business_owner" && tenantRoles.has(input.roleKey) !== Boolean(input.tenantId)) {
      throw new ConflictError("This role requires an existing business association.");
    }

    return this.database.transaction(async (connection) => {
      await this.enforceLimits(connection, input.challenge);
      if (bootstrap) {
        await connection.query("SELECT pg_advisory_xact_lock(hashtext('oss-bootstrap-admin'))");
        const existingAdmin = await connection.query<{ exists: boolean }>(
          `SELECT EXISTS (
             SELECT 1 FROM user_role_assignments ura
             JOIN roles r ON r.id = ura.role_id
             WHERE r.role_key = 'super_admin'
           ) AS exists`,
        );
        if (existingAdmin.rows[0]?.exists) {
          throw new ConflictError("A platform administrator is already provisioned.");
        }
      }
      let tenantId = input.tenantId;
      if (input.roleKey === "business_owner") {
        const tenant = await connection.query<{ id: string }>(
          "INSERT INTO tenants (name) VALUES ($1) RETURNING id",
          [input.tenantName!.trim()],
        );
        tenantId = tenant.rows[0]!.id;
      }
      if (tenantId) {
        const tenant = await connection.query<{ status: string }>(
          "SELECT status FROM tenants WHERE id = $1 FOR UPDATE",
          [tenantId],
        );
        if (tenant.rows[0]?.status !== "active") {
          throw new ConflictError("The selected business does not exist or is inactive.");
        }
      }
      const inserted = await connection.query<UserRow>(
        `INSERT INTO users (full_name, phone_e164, email, status)
         VALUES ($1, $2, $3, 'pending')
         ON CONFLICT DO NOTHING
         RETURNING id, full_name, phone_e164, email, status`,
        [input.fullName, input.phone, input.email],
      );
      const user = inserted.rows[0];
      if (!user) throw new ConflictError("An account already uses this phone number or email address.");
      const assignment = await connection.query(
        `INSERT INTO user_role_assignments (user_id, role_id, tenant_id, granted_by)
         SELECT $1, id, $2, $3 FROM roles WHERE role_key = $4`,
        [user.id, tenantId, input.actorId, input.roleKey],
      );
      if (!assignment.rowCount) throw new ConflictError("The requested account role is not configured.");
      await connection.query(
        `INSERT INTO otp_challenges
          (id, phone_e164, purpose, user_id, code_hash, request_ip_hash, max_attempts, expires_at, resend_after)
         VALUES ($1, $2, 'admin_invite', $3, $4, $5, $6, $7, $8)`,
        [
          input.challenge.id,
          input.phone,
          user.id,
          input.challenge.codeHash,
          input.challenge.requestIpHash,
          input.challenge.maxAttempts,
          input.challenge.expiresAt,
          input.challenge.resendAfter,
        ],
      );
      await connection.query(
        `INSERT INTO audit_events (actor_user_id, tenant_id, subject_user_id, action)
         VALUES ($1, $2, $3, $4)`,
        [input.actorId, tenantId, user.id, bootstrap ? "platform.admin_bootstrapped" : "user.invited"],
      );
      return user.id;
    });
  }

  private async enforceLimits(connection: QueryExecutor, input: ChallengeStart): Promise<void> {
    await connection.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      `${input.phoneRateKeyHash}:${input.purpose}`,
    ]);
    await connection.query(
      `DELETE FROM otp_challenges
       WHERE expires_at < now() - interval '1 day'
          OR consumed_at < now() - interval '1 day'`,
    );
    await connection.query(
      "DELETE FROM auth_rate_limits WHERE window_started_at < now() - interval '2 hours'",
    );
    const cooldown = await connection.query<{ seconds: number }>(
      `SELECT GREATEST(0, CEIL(EXTRACT(EPOCH FROM (resend_after - now()))))::integer AS seconds
       FROM otp_challenges
       WHERE phone_e164 = $1 AND purpose = $2 AND consumed_at IS NULL AND resend_after > now()
       ORDER BY created_at DESC LIMIT 1`,
      [input.phone, input.purpose],
    );
    if (cooldown.rows[0]) {
      throw new RateLimitError(
        Number(cooldown.rows[0].seconds),
        "Please wait before requesting another verification code.",
      );
    }

    if (HOURLY_LIMIT_EXEMPT_PHONES.has(input.phone)) return;

    for (const key of [`phone:${input.phoneRateKeyHash}:${input.purpose}`, `ip:${input.requestIpHash}`]) {
      const bucket = await connection.query<{ request_count: number }>(
        `INSERT INTO auth_rate_limits (bucket_key, window_started_at, request_count)
         VALUES ($1, now(), 1)
         ON CONFLICT (bucket_key) DO UPDATE SET
           request_count = CASE
             WHEN auth_rate_limits.window_started_at <= now() - interval '1 hour' THEN 1
             ELSE auth_rate_limits.request_count + 1
           END,
           window_started_at = CASE
             WHEN auth_rate_limits.window_started_at <= now() - interval '1 hour' THEN now()
             ELSE auth_rate_limits.window_started_at
           END
         RETURNING request_count`,
        [key],
      );
      if (Number(bucket.rows[0]?.request_count ?? 0) > input.hourlyLimit) {
        throw new RateLimitError(3600);
      }
    }
  }

  private async loadPublicUser(executor: QueryExecutor, row: UserRow): Promise<PublicUser> {
    const roles = await executor.query<{ role_key: string; tenant_id: string | null }>(
      `SELECT r.role_key, ura.tenant_id
       FROM user_role_assignments ura JOIN roles r ON r.id = ura.role_id
       LEFT JOIN tenants t ON t.id = ura.tenant_id
       WHERE ura.user_id = $1 AND ura.revoked_at IS NULL
         AND (ura.tenant_id IS NULL OR t.status = 'active')`,
      [row.id],
    );
    const permissions = await this.loadPermissions(executor, row.id);
    return publicUser(
      row,
      roles.rows.map((role) => ({ key: role.role_key, tenantId: role.tenant_id })),
      permissions,
    );
  }

  private async loadPermissions(executor: QueryExecutor, userId: string): Promise<PublicUser["permissions"]> {
    const result = await executor.query<{ permission_key: string; tenant_id: string | null }>(
      `SELECT DISTINCT p.permission_key, ura.tenant_id
       FROM user_role_assignments ura
       JOIN role_permissions rp ON rp.role_id = ura.role_id
       JOIN permissions p ON p.id = rp.permission_id
       JOIN tenants t ON t.id = ura.tenant_id AND t.status = 'active'
       WHERE ura.user_id = $1 AND ura.tenant_id IS NOT NULL AND ura.revoked_at IS NULL
       UNION
       SELECT DISTINCT p.permission_key, NULL::uuid AS tenant_id
       FROM user_role_assignments ura
       JOIN role_permissions rp ON rp.role_id = ura.role_id
       JOIN permissions p ON p.id = rp.permission_id
       WHERE ura.user_id = $1 AND ura.tenant_id IS NULL AND ura.revoked_at IS NULL
       UNION
       SELECT DISTINCT p.permission_key, upg.tenant_id
       FROM user_permission_grants upg
       JOIN permissions p ON p.id = upg.permission_id
       LEFT JOIN tenants t ON t.id = upg.tenant_id
       WHERE upg.user_id = $1 AND upg.revoked_at IS NULL
         AND (upg.tenant_id IS NULL OR t.status = 'active')`,
      [userId],
    );
    return result.rows.map((row) => ({ key: row.permission_key, tenantId: row.tenant_id }));
  }
}
