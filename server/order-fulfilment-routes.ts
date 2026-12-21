import type { Express, NextFunction, Request, Response } from "express";
import type { Database } from "./database.js";
import type { PublicUser } from "./auth-types.js";
import { AuthError } from "./auth-service.js";
import { BusinessError } from "./business-service.js";
import { notifyUsers } from "./notifications.js";
import { businessRoleFor } from "./staff-access.js";

type RouteDependencies = {
  database: Database;
  authenticate: (request: Request) => Promise<PublicUser>;
};

const uuidPattern = /^[0-9a-f-]{36}$/i;

/** The owner marks an order packed. The business's delivery boys are told, so they can collect it. */
export function registerOrderFulfilmentRoutes(app: Express, { database, authenticate }: RouteDependencies): void {
  app.post("/api/v1/orders/:orderId/pack", async (request: Request, response: Response, next: NextFunction) => {
    try {
      const user = await authenticate(request);
      const orderId = String(request.params.orderId);
      if (!uuidPattern.test(orderId)) throw new BusinessError("VALIDATION_FAILED", 422, "A valid order id is required.");
      const found = await database.query<{ business_id: string; order_number: string; status: string; owner_user_id: string }>(
        `SELECT o.business_id, o.order_number, o.status, b.owner_user_id
         FROM orders o JOIN businesses b ON b.id = o.business_id WHERE o.id = $1`,
        [orderId],
      );
      const row = found.rows[0];
      const isSuperAdmin = user.roles.some((role) => role.key === "super_admin");
      const role = row ? await businessRoleFor(database, user, String(row.business_id)) : null;
      if (!row || (!role && !isSuperAdmin)) throw new AuthError("ACCESS_DENIED", 403, "You do not work for this business.");
      if (row.status !== "pending") throw new BusinessError("INVALID_STATE", 409, "Only a new order can be marked packed.");
      await database.transaction(async (executor) => {
        await executor.query("UPDATE orders SET status = 'packed' WHERE id = $1", [orderId]);
        // Delivery boys who work for this business, plus anyone already assigned to this order.
        const drivers = await executor.query<{ user_id: string }>(
          `SELECT dp.user_id FROM delivery_profiles dp WHERE dp.business_id = $1
           UNION
           SELECT dp.user_id FROM delivery_assignments da JOIN delivery_profiles dp ON dp.id = da.delivery_profile_id WHERE da.order_id = $2`,
          [row.business_id, orderId],
        );
        await notifyUsers(executor, drivers.rows.map((driver) => String(driver.user_id)), {
          kind: "order.packed",
          title: `Order ${row.order_number} is packed`,
          body: "Ready for pickup.",
          link: "/delivery",
          businessId: row.business_id,
        });
      });
      response.json({ data: { id: orderId, status: "packed" } });
    } catch (error) {
      next(error);
    }
  });
}
