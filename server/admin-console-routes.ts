import type { Express, Request } from "express";
import { z } from "zod";
import type { Database } from "./database.js";
import type { PublicUser } from "./auth-types.js";
import { AuthError, normalizeEmail, normalizeFullName, normalizePhone } from "./auth-service.js";
import { BusinessError } from "./business-service.js";
import { hashPassword, passwordPolicy } from "./password.js";

// Roles that count as staff accounts in the operations console.
const STAFF_ROLE_KEYS = ["super_admin", "oss_employee", "crm_executive", "finance_admin"] as const;

type RouteDependencies = {
  database: Database;
  authenticate: (request: Request) => Promise<PublicUser>;
};

const passwordField = z.string().min(passwordPolicy.minLength).max(passwordPolicy.maxLength);

const createStaffSchema = z.object({
  fullName: z.string().min(1).max(160),
  phone: z.string().min(1).max(40),
  email: z.string().email().max(254).nullable().optional(),
  roleKey: z.enum(STAFF_ROLE_KEYS),
  password: passwordField,
}).strict();

const resetPasswordSchema = z.object({ password: passwordField }).strict();

const accountSchema = z.object({
  fullName: z.string().min(1).max(160).optional(),
  phone: z.string().min(1).max(40).optional(),
  email: z.string().email().max(254).nullable().optional(),
  vehicleType: z.string().trim().min(1).max(60).nullable().optional(),
}).strict();

function requireRole(user: PublicUser, roleKeys: readonly string[]): void {
  if (!user.roles.some((role) => roleKeys.includes(role.key))) {
    throw new AuthError("ACCESS_DENIED", 403, "You do not have access to this resource.");
  }
}

// Staff accounts are managed by the super admin only. Passwords are never returned or logged.
export function registerAdminConsoleRoutes(app: Express, { database, authenticate }: RouteDependencies): void {
  app.get("/api/v1/admin/staff", async (request, response, next) => {
    try {
      requireRole(await authenticate(request), ["super_admin"]);
      const result = await database.query(
        `SELECT u.id, u.full_name, u.phone_e164 AS phone, u.email, u.status, u.password_set_at, u.created_at,
           array_agg(DISTINCT r.role_key ORDER BY r.role_key) AS roles
         FROM users u
         JOIN user_role_assignments a ON a.user_id = u.id AND a.revoked_at IS NULL AND a.tenant_id IS NULL
         JOIN roles r ON r.id = a.role_id
         WHERE r.role_key = ANY($1::text[])
         GROUP BY u.id
         ORDER BY u.created_at DESC
         LIMIT 300`,
        [STAFF_ROLE_KEYS],
      );
      response.json({ data: { items: result.rows } });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/v1/admin/staff", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      requireRole(user, ["super_admin"]);
      const body = createStaffSchema.parse(request.body);
      const fullName = normalizeFullName(body.fullName);
      const phone = normalizePhone(body.phone);
      const email = normalizeEmail(body.email ?? null);
      const passwordHash = await hashPassword(body.password);
      const userId = await database.transaction(async (tx) => {
        const phoneTaken = await tx.query("SELECT 1 FROM users WHERE phone_e164 = $1", [phone]);
        if (phoneTaken.rowCount) throw new BusinessError("CONFLICT", 409, "An account already uses this mobile number.");
        if (email) {
          const emailTaken = await tx.query("SELECT 1 FROM users WHERE lower(email) = lower($1)", [email]);
          if (emailTaken.rowCount) throw new BusinessError("CONFLICT", 409, "An account already uses this email address.");
        }
        const inserted = await tx.query<{ id: string }>(
          `INSERT INTO users (full_name, phone_e164, email, status, phone_verified_at, password_hash, password_set_at)
           VALUES ($1, $2, $3, 'active', now(), $4, now()) RETURNING id`,
          [fullName, phone, email, passwordHash],
        );
        const newUserId = inserted.rows[0]!.id;
        const role = await tx.query(
          `INSERT INTO user_role_assignments (user_id, role_id, tenant_id, granted_by)
           SELECT $1, r.id, NULL, $2 FROM roles r WHERE r.role_key = $3`,
          [newUserId, user.id, body.roleKey],
        );
        if (!role.rowCount) throw new BusinessError("VALIDATION_FAILED", 422, "That staff role is not configured.");
        await tx.query(
          "INSERT INTO platform_audit_logs (actor_id, action, target_type, target_id, new_value, reason) VALUES ($1, 'staff.created', 'user', $2, $3::jsonb, NULL)",
          [user.id, newUserId, JSON.stringify({ roleKey: body.roleKey })],
        );
        return newUserId;
      });
      response.status(201).json({ data: { id: userId } });
    } catch (error) {
      next(error);
    }
  });

  app.patch("/api/v1/admin/staff/:userId/password", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      requireRole(user, ["super_admin"]);
      const body = resetPasswordSchema.parse(request.body);
      const passwordHash = await hashPassword(body.password);
      const result = await database.query(
        `UPDATE users SET password_hash = $2, password_set_at = now(), updated_at = now()
         WHERE id = $1 AND EXISTS (
           SELECT 1 FROM user_role_assignments a JOIN roles r ON r.id = a.role_id
           WHERE a.user_id = users.id AND a.revoked_at IS NULL AND r.role_key = ANY($3::text[])
         )
         RETURNING id`,
        [request.params.userId, passwordHash, STAFF_ROLE_KEYS],
      );
      if (!result.rowCount) throw new BusinessError("NOT_FOUND", 404, "Staff account not found.");
      await database.query(
        "INSERT INTO platform_audit_logs (actor_id, action, target_type, target_id, reason) VALUES ($1, 'staff.password_reset', 'user', $2, NULL)",
        [user.id, request.params.userId],
      );
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  // Super admin fixes wrong details on a business owner or delivery partner account. The mobile number is the login,
  // so it must stay unique. Only the field names go into the audit log, not the values.
  app.patch("/api/v1/admin/accounts/:userId", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      requireRole(user, ["super_admin"]);
      const body = accountSchema.parse(request.body);
      const userId = request.params.userId;
      const fullName = body.fullName === undefined ? undefined : normalizeFullName(body.fullName);
      const phone = body.phone === undefined ? undefined : normalizePhone(body.phone);
      const email = normalizeEmail(body.email ?? null);
      const changed = [
        ...(fullName !== undefined ? ["fullName"] : []),
        ...(phone !== undefined ? ["phone"] : []),
        ...(body.email !== undefined ? ["email"] : []),
        ...(body.vehicleType !== undefined ? ["vehicleType"] : []),
      ];
      if (!changed.length) throw new BusinessError("VALIDATION_FAILED", 422, "Nothing to change.");
      await database.transaction(async (tx) => {
        const target = await tx.query("SELECT id FROM users WHERE id = $1", [userId]);
        if (!target.rowCount) throw new BusinessError("NOT_FOUND", 404, "Account not found.");
        if (phone !== undefined) {
          const taken = await tx.query("SELECT id FROM users WHERE phone_e164 = $1 AND id <> $2", [phone, userId]);
          if (taken.rowCount) throw new BusinessError("CONFLICT", 409, "That mobile number already belongs to another account.");
        }
        if (email) {
          const taken = await tx.query("SELECT id FROM users WHERE lower(email) = $1 AND id <> $2", [email, userId]);
          if (taken.rowCount) throw new BusinessError("CONFLICT", 409, "That email already belongs to another account.");
        }
        await tx.query(
          `UPDATE users SET full_name = COALESCE($2, full_name), phone_e164 = COALESCE($3, phone_e164),
                 email = CASE WHEN $4::boolean THEN $5 ELSE email END, updated_at = now()
           WHERE id = $1`,
          [userId, fullName ?? null, phone ?? null, body.email !== undefined, email],
        );
        await tx.query(
          `UPDATE delivery_profiles SET full_name = COALESCE($2, full_name), phone = COALESCE($3, phone),
                 email = CASE WHEN $4::boolean THEN $5 ELSE email END,
                 vehicle_type = CASE WHEN $6::boolean THEN $7 ELSE vehicle_type END, updated_at = now()
           WHERE user_id = $1`,
          [userId, fullName ?? null, phone ?? null, body.email !== undefined, email, body.vehicleType !== undefined, body.vehicleType ?? null],
        );
        await tx.query(
          "INSERT INTO platform_audit_logs (actor_id, action, target_type, target_id, new_value, reason) VALUES ($1, 'account.updated', 'user', $2, $3::jsonb, NULL)",
          [user.id, userId, JSON.stringify({ fields: changed })],
        );
      });
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  // Changing a role keeps the account; the old staff role is revoked and the new one granted.
  app.patch("/api/v1/admin/staff/:userId/role", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      requireRole(user, ["super_admin"]);
      const body = z.object({ roleKey: z.enum(STAFF_ROLE_KEYS) }).strict().parse(request.body);
      const targetId = request.params.userId!;
      if (targetId === user.id) throw new BusinessError("VALIDATION_FAILED", 422, "You cannot change your own role.");
      await database.transaction(async (tx) => {
        const target = await tx.query(
          `SELECT 1 FROM users u WHERE u.id = $1 AND EXISTS (
             SELECT 1 FROM user_role_assignments a JOIN roles r ON r.id = a.role_id
             WHERE a.user_id = u.id AND a.revoked_at IS NULL AND r.role_key = ANY($2::text[]))`,
          [targetId, STAFF_ROLE_KEYS],
        );
        if (!target.rowCount) throw new BusinessError("NOT_FOUND", 404, "Staff account not found.");
        await tx.query(
          `UPDATE user_role_assignments SET revoked_at = now()
           WHERE user_id = $1 AND tenant_id IS NULL AND revoked_at IS NULL
             AND role_id IN (SELECT id FROM roles WHERE role_key = ANY($2::text[]))`,
          [targetId, STAFF_ROLE_KEYS],
        );
        const granted = await tx.query(
          `INSERT INTO user_role_assignments (user_id, role_id, tenant_id, granted_by)
           SELECT $1, r.id, NULL, $2 FROM roles r WHERE r.role_key = $3`,
          [targetId, user.id, body.roleKey],
        );
        if (!granted.rowCount) throw new BusinessError("VALIDATION_FAILED", 422, "That staff role is not configured.");
        await tx.query(
          "INSERT INTO platform_audit_logs (actor_id, action, target_type, target_id, new_value, reason) VALUES ($1, 'staff.role_changed', 'user', $2, $3::jsonb, NULL)",
          [user.id, targetId, JSON.stringify({ roleKey: body.roleKey })],
        );
      });
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  // Removing access disables the account and revokes its staff roles. The record is kept, because
  // audit entries and approvals point at it, so nothing is hard-deleted.
  app.post("/api/v1/admin/staff/:userId/remove-access", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      requireRole(user, ["super_admin"]);
      const targetId = request.params.userId!;
      if (targetId === user.id) throw new BusinessError("VALIDATION_FAILED", 422, "You cannot remove your own access.");
      await database.transaction(async (tx) => {
        const updated = await tx.query(
          "UPDATE users SET status = 'disabled', updated_at = now() WHERE id = $1 AND EXISTS (SELECT 1 FROM user_role_assignments a JOIN roles r ON r.id = a.role_id WHERE a.user_id = users.id AND a.revoked_at IS NULL AND r.role_key = ANY($2::text[])) RETURNING id",
          [targetId, STAFF_ROLE_KEYS],
        );
        if (!updated.rowCount) throw new BusinessError("NOT_FOUND", 404, "Staff account not found.");
        await tx.query(
          `UPDATE user_role_assignments SET revoked_at = now()
           WHERE user_id = $1 AND tenant_id IS NULL AND revoked_at IS NULL
             AND role_id IN (SELECT id FROM roles WHERE role_key = ANY($2::text[]))`,
          [targetId, STAFF_ROLE_KEYS],
        );
        await tx.query(
          "INSERT INTO platform_audit_logs (actor_id, action, target_type, target_id, reason) VALUES ($1, 'staff.access_removed', 'user', $2, NULL)",
          [user.id, targetId],
        );
      });
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/v1/admin/customers", async (request, response, next) => {
    try {
      requireRole(await authenticate(request), ["super_admin", "oss_employee"]);
      const term = typeof request.query.q === "string" && request.query.q.trim() ? `%${request.query.q.trim()}%` : null;
      const result = await database.query(
        `SELECT u.id, u.full_name, u.phone_e164 AS phone, u.email, u.status, u.created_at,
           COUNT(o.id)::int AS orders, MAX(o.created_at) AS last_order_at
         FROM users u
         JOIN user_role_assignments a ON a.user_id = u.id AND a.revoked_at IS NULL AND a.tenant_id IS NULL
         JOIN roles r ON r.id = a.role_id AND r.role_key = 'customer'
         LEFT JOIN orders o ON o.customer_id = u.id
         WHERE ($1::text IS NULL OR u.full_name ILIKE $1 OR u.phone_e164 ILIKE $1)
         GROUP BY u.id
         ORDER BY u.created_at DESC
         LIMIT 200`,
        [term],
      );
      response.json({ data: { items: result.rows } });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/v1/admin/orders", async (request, response, next) => {
    try {
      requireRole(await authenticate(request), ["super_admin", "oss_employee"]);
      const status = typeof request.query.status === "string" && request.query.status ? request.query.status : null;
      const result = await database.query(
        `SELECT o.id, o.order_number, o.status, o.payment_status, o.payable_minor, o.created_at,
           b.name AS business_name, u.full_name AS customer_name, u.phone_e164 AS customer_phone
         FROM orders o
         JOIN businesses b ON b.id = o.business_id
         JOIN users u ON u.id = o.customer_id
         WHERE ($1::text IS NULL OR o.status = $1)
         ORDER BY o.created_at DESC
         LIMIT 200`,
        [status],
      );
      response.json({ data: { items: result.rows } });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/v1/admin/affiliates", async (request, response, next) => {
    try {
      requireRole(await authenticate(request), ["super_admin", "oss_employee"]);
      const result = await database.query(
        `SELECT a.id, a.affiliate_code, a.status, a.referral_source, a.created_at, u.full_name, u.phone_e164 AS phone,
           (SELECT COUNT(*)::int FROM affiliate_referrals r WHERE r.affiliate_id = a.id) AS referrals,
           COALESCE((SELECT SUM(c.amount_minor) FROM affiliate_commissions c WHERE c.affiliate_id = a.id), 0) AS commission_minor
         FROM affiliates a
         JOIN users u ON u.id = a.user_id
         ORDER BY a.created_at DESC
         LIMIT 200`,
      );
      response.json({ data: { items: result.rows } });
    } catch (error) {
      next(error);
    }
  });
}
