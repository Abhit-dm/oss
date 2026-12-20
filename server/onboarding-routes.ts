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

/** The steps an owner completes after registering, so a business that stops halfway can see what is left. */
export function registerOnboardingRoutes(app: Express, { database, authenticate }: RouteDependencies): void {
  app.get("/api/v1/business/onboarding", async (request: Request, response: Response, next: NextFunction) => {
    try {
      const user = await authenticate(request);
      const businessId = typeof request.query.businessId === "string" ? request.query.businessId : "";
      if (!uuidPattern.test(businessId)) throw new BusinessError("VALIDATION_FAILED", 422, "businessId is required.");
      const result = await database.query<{
        owner_user_id: string; has_details: boolean; has_subdomain: boolean; has_catalogue: boolean; has_plan: boolean; has_delivery: boolean;
      }>(
        `SELECT b.owner_user_id,
                (b.description IS NOT NULL AND btrim(b.description) <> '') AS has_details,
                (b.requested_subdomain IS NOT NULL AND btrim(b.requested_subdomain) <> '') AS has_subdomain,
                (EXISTS (SELECT 1 FROM products p WHERE p.business_id = b.id)
                 OR EXISTS (SELECT 1 FROM services s WHERE s.business_id = b.id)) AS has_catalogue,
                EXISTS (SELECT 1 FROM subscriptions s WHERE s.business_id = b.id AND s.status IN ('active','grace')) AS has_plan,
                EXISTS (SELECT 1 FROM orders o WHERE o.business_id = b.id AND o.status = 'delivered') AS has_delivery
         FROM businesses b WHERE b.id = $1`,
        [businessId],
      );
      const row = result.rows[0];
      const isSuperAdmin = user.roles.some((role) => role.key === "super_admin");
      if (!row || (String(row.owner_user_id) !== String(user.id) && !isSuperAdmin)) {
        throw new AuthError("ACCESS_DENIED", 403, "You do not own this business.");
      }
      const steps = [
        { key: "details", label: "Add your business details", done: row.has_details },
        { key: "catalogue", label: "Add your first product or service", done: row.has_catalogue },
        { key: "subdomain", label: "Choose your subdomain name", done: row.has_subdomain },
        { key: "plan", label: "Activate your ₹999 monthly plan", done: row.has_plan },
        { key: "delivery", label: "Complete your first delivery", done: row.has_delivery },
      ];
      const doneCount = steps.filter((step) => step.done).length;
      response.json({ data: { businessId, steps, doneCount, totalCount: steps.length, percent: Math.round((doneCount / steps.length) * 100) } });
    } catch (error) {
      next(error);
    }
  });
}
