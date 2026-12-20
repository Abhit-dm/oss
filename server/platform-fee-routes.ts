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

/**
 * Platform fees a business owes OSS for orders placed on the OSS platform. Only the owner (or super admin) can see them,
 * and customers never see the fee.
 */
export function registerPlatformFeeRoutes(app: Express, { database, authenticate }: RouteDependencies): void {
  app.get("/api/v1/billing/platform-fees", async (request: Request, response: Response, next: NextFunction) => {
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
        order_number: string; created_at: string; subtotal_minor: string; platform_fee_minor: string; status: string;
      }>(
        `SELECT order_number, created_at::text, subtotal_minor::text, platform_fee_minor::text, status
         FROM orders
         WHERE business_id = $1 AND channel = 'oss' AND platform_fee_minor > 0
         ORDER BY created_at DESC
         LIMIT 200`,
        [businessId],
      );
      const items = result.rows.map((row) => ({
        orderNumber: row.order_number,
        createdAt: row.created_at,
        subtotalMinor: Number(row.subtotal_minor),
        platformFeeMinor: Number(row.platform_fee_minor),
        status: row.status,
      }));
      const totalFeeMinor = items.reduce((sum, item) => sum + item.platformFeeMinor, 0);
      response.json({ data: { businessId, percent: 3, totalFeeMinor, items } });
    } catch (error) {
      next(error);
    }
  });
}
