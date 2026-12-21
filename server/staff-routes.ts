import type { Express, NextFunction, Request, Response } from "express";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import type { Database } from "./database.js";
import type { PublicUser } from "./auth-types.js";
import { AuthError, normalizePhone } from "./auth-service.js";
import { BusinessError } from "./business-service.js";
import { notifyUsers } from "./notifications.js";

type RouteDependencies = {
  database: Database;
  authenticate: (request: Request) => Promise<PublicUser>;
};

const uuidPattern = /^[0-9a-f-]{36}$/i;

const staffInput = z.object({
  phone: z.string().trim().min(10).max(16),
  fullName: z.string().trim().min(2).max(120),
}).strict();

function requireUuid(value: string): string {
  if (!uuidPattern.test(value)) throw new BusinessError("VALIDATION_FAILED", 422, "A valid id is required.");
  return value;
}

/** The owner adds, lists and removes staff. Staff can only see their business's orders (see orders routes). */
export function registerStaffRoutes(app: Express, { database, authenticate }: RouteDependencies): void {
  async function ownedBusiness(user: PublicUser, businessId: string): Promise<void> {
    const owner = await database.query<{ owner_user_id: string }>("SELECT owner_user_id FROM businesses WHERE id = $1", [businessId]);
    const isOwner = owner.rowCount && String(owner.rows[0]!.owner_user_id) === String(user.id);
    const isSuperAdmin = user.roles.some((role) => role.key === "super_admin");
    if (!isOwner && !isSuperAdmin) throw new AuthError("ACCESS_DENIED", 403, "You do not own this business.");
  }

  app.get("/api/v1/businesses/:businessId/staff", async (request: Request, response: Response, next: NextFunction) => {
    try {
      const user = await authenticate(request);
      const businessId = requireUuid(String(request.params.businessId));
      await ownedBusiness(user, businessId);
      const result = await database.query(
        `SELECT id, phone_e164 AS phone, full_name, user_id IS NOT NULL AS has_account, created_at
         FROM business_staff WHERE business_id = $1 AND status = 'active' ORDER BY created_at`,
        [businessId],
      );
      response.json({ data: { items: result.rows } });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/v1/businesses/:businessId/staff", async (request: Request, response: Response, next: NextFunction) => {
    try {
      const user = await authenticate(request);
      const businessId = requireUuid(String(request.params.businessId));
      await ownedBusiness(user, businessId);
      const body = staffInput.parse(request.body);
      const phone = normalizePhone(body.phone);
      const account = await database.query<{ id: string }>("SELECT id FROM users WHERE phone_e164 = $1", [phone]);
      const staffId = randomUUID();
      await database.transaction(async (executor) => {
        const existing = await executor.query("SELECT 1 FROM business_staff WHERE business_id = $1 AND phone_e164 = $2 AND status = 'active'", [businessId, phone]);
        if (existing.rowCount) throw new BusinessError("ALREADY_EXISTS", 409, "This phone number is already on your staff list.");
        await executor.query(
          `INSERT INTO business_staff (id, business_id, user_id, phone_e164, full_name, invited_by) VALUES ($1, $2, $3, $4, $5, $6)`,
          [staffId, businessId, account.rows[0]?.id ?? null, phone, body.fullName, user.id],
        );
        if (account.rows[0]) {
          const business = await executor.query<{ name: string }>("SELECT name FROM businesses WHERE id = $1", [businessId]);
          await notifyUsers(executor, [account.rows[0].id], {
            businessId,
            kind: "staff.added",
            title: `You can now work for ${business.rows[0]?.name ?? "a business"}`,
            body: "Open the delivery or orders screen to see this business's orders.",
            link: "/business",
          });
        }
      });
      response.status(201).json({ data: { id: staffId, phone, fullName: body.fullName, hasAccount: Boolean(account.rowCount) } });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/v1/businesses/:businessId/staff/:staffId/remove", async (request: Request, response: Response, next: NextFunction) => {
    try {
      const user = await authenticate(request);
      const businessId = requireUuid(String(request.params.businessId));
      await ownedBusiness(user, businessId);
      const staffId = requireUuid(String(request.params.staffId));
      const updated = await database.query(
        "UPDATE business_staff SET status = 'removed', removed_at = now() WHERE id = $1 AND business_id = $2 AND status = 'active'",
        [staffId, businessId],
      );
      if (!updated.rowCount) throw new BusinessError("NOT_FOUND", 404, "Staff member not found.");
      response.json({ data: { id: staffId, status: "removed" } });
    } catch (error) {
      next(error);
    }
  });

  /** The businesses the signed-in user works for as staff, so the app can open their orders. */
  app.get("/api/v1/staff/memberships", async (request: Request, response: Response, next: NextFunction) => {
    try {
      const user = await authenticate(request);
      const result = await database.query(
        `SELECT b.id AS business_id, b.name AS business_name
         FROM business_staff s JOIN businesses b ON b.id = s.business_id
         WHERE s.status = 'active' AND (s.user_id = $1 OR s.phone_e164 = $2)`,
        [user.id, user.phone],
      );
      response.json({ data: { items: result.rows } });
    } catch (error) {
      next(error);
    }
  });
}
