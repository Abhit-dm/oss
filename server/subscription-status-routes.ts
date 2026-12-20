import type { Express, NextFunction, Request, Response } from "express";
import type { Database } from "./database.js";
import type { PublicUser } from "./auth-types.js";
import { AuthError } from "./auth-service.js";
import { BusinessError } from "./business-service.js";

type RouteDependencies = {
  database: Database;
  authenticate: (request: Request) => Promise<PublicUser>;
};

const uuidPattern = /^[0-9a-f-]{36}$/i;
const reminderDays = 7;

/**
 * The owner's ₹999 monthly plan: when it ends, whether it is in its grace period or suspended, and what to do.
 * The subdomain is shown only while the plan is active or in grace (see site-routes).
 */
export function registerSubscriptionStatusRoutes(app: Express, { database, authenticate }: RouteDependencies): void {
  app.get("/api/v1/business/subscription", async (request: Request, response: Response, next: NextFunction) => {
    try {
      const user = await authenticate(request);
      const businessId = typeof request.query.businessId === "string" ? request.query.businessId : "";
      if (!uuidPattern.test(businessId)) throw new BusinessError("VALIDATION_FAILED", 422, "businessId is required.");
      const owner = await database.query<{ owner_user_id: string }>("SELECT owner_user_id FROM businesses WHERE id = $1", [businessId]);
      const isSuperAdmin = user.roles.some((role) => role.key === "super_admin");
      if (!owner.rowCount || (String(owner.rows[0]!.owner_user_id) !== String(user.id) && !isSuperAdmin)) {
        throw new AuthError("ACCESS_DENIED", 403, "You do not own this business.");
      }
      const result = await database.query<{
        status: string; expires_at: string | null; grace_days: number; amount_minor: string; now_at: string; grace_until: string | null;
      }>(
        `SELECT s.status, s.expires_at::text, COALESCE(p.grace_period_days, 0) AS grace_days, p.amount_minor::text,
                now()::text AS now_at,
                (COALESCE(s.expires_at, now()) + make_interval(days => COALESCE(p.grace_period_days, 0)))::text AS grace_until
         FROM subscriptions s JOIN subscription_plans p ON p.id = s.plan_id
         WHERE s.business_id = $1 ORDER BY s.created_at DESC LIMIT 1`,
        [businessId],
      );
      if (!result.rowCount) {
        response.json({ data: { businessId, state: "none", amountMinor: null, expiresAt: null, daysLeft: null, graceUntil: null, reminder: false } });
        return;
      }
      const row = result.rows[0]!;
      const now = new Date(row.now_at).getTime();
      const expires = row.expires_at ? new Date(row.expires_at).getTime() : null;
      const graceEnd = row.grace_until ? new Date(row.grace_until).getTime() : null;
      const daysLeft = expires === null ? null : Math.ceil((expires - now) / 86_400_000);
      let state: "pending" | "active" | "expiring" | "grace" | "suspended";
      if (row.status === "pending") state = "pending";
      else if (expires !== null && expires > now) state = daysLeft !== null && daysLeft <= reminderDays ? "expiring" : "active";
      else if (graceEnd !== null && graceEnd > now) state = "grace";
      else state = "suspended";
      response.json({
        data: {
          businessId,
          state,
          amountMinor: Number(row.amount_minor),
          expiresAt: row.expires_at,
          daysLeft,
          graceUntil: row.grace_until,
          reminder: state === "expiring" || state === "grace" || state === "suspended" || state === "pending",
        },
      });
    } catch (error) {
      next(error);
    }
  });
}
