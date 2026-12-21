import type { Express, NextFunction, Request, Response } from "express";
import { z } from "zod";
import type { Database } from "./database.js";
import type { PublicUser } from "./auth-types.js";
import { AuthError } from "./auth-service.js";
import { BusinessError } from "./business-service.js";
import { assertPinCodeServiceable } from "./delivery-routing.js";
import { deliveryFeeFor } from "./delivery-pricing.js";

type RouteDependencies = {
  database: Database;
  authenticate: (request: Request) => Promise<PublicUser>;
};

const queryInput = z.object({ businessId: z.string().uuid(), addressId: z.string().uuid() }).strict();

/**
 * What the customer will pay for this store's cart at the chosen address, before any coupon.
 * Same prices, tax and delivery charge that checkout uses. The platform fee is never shown.
 */
export function registerCartQuoteRoutes(app: Express, { database, authenticate }: RouteDependencies): void {
  app.get("/api/v1/cart/quote", async (request: Request, response: Response, next: NextFunction) => {
    try {
      const user = await authenticate(request);
      if (!user.roles.some((role) => role.key === "customer")) throw new AuthError("ACCESS_DENIED", 403, "Customer account required.");
      const query = queryInput.parse({ businessId: request.query.businessId, addressId: request.query.addressId });

      const address = await database.query<{ pin_code: string; latitude: string | null; longitude: string | null }>(
        "SELECT pin_code, latitude, longitude FROM customer_addresses WHERE id = $1 AND customer_id = $2",
        [query.addressId, user.id],
      );
      if (!address.rowCount) throw new BusinessError("ACCESS_DENIED", 403, "Delivery address not found.");
      const place = address.rows[0]!;

      const items = await database.query<{ unit_price_minor: string; quantity: number; tax_percent: string }>(
        `SELECT COALESCE(pv.price_minor, p.sale_price_minor, p.regular_price_minor)::text AS unit_price_minor, ci.quantity, p.tax_percent::text
         FROM carts c JOIN cart_items ci ON ci.cart_id = c.id JOIN products p ON p.id = ci.product_id
         LEFT JOIN product_variants pv ON pv.id = ci.variant_id
         WHERE c.customer_id = $1 AND c.business_id = $2`,
        [user.id, query.businessId],
      );
      const subtotalMinor = items.rows.reduce((sum, item) => sum + Number(item.unit_price_minor) * item.quantity, 0);
      const taxMinor = items.rows.reduce((sum, item) => sum + Math.round((Number(item.unit_price_minor) * item.quantity * Number(item.tax_percent)) / 100), 0);

      let serviceable = true;
      let message: string | null = null;
      try {
        await assertPinCodeServiceable(database, query.businessId, place.pin_code);
      } catch (error) {
        if (!(error instanceof BusinessError) || error.code !== "NOT_SERVICEABLE") throw error;
        serviceable = false;
        message = error.message;
      }
      const deliveryFeeMinor = serviceable
        ? await deliveryFeeFor(database, {
          businessId: query.businessId,
          pinCode: place.pin_code,
          customer: place.latitude !== null && place.longitude !== null ? { latitude: Number(place.latitude), longitude: Number(place.longitude) } : null,
        })
        : 0;

      response.json({
        data: {
          businessId: query.businessId,
          subtotalMinor,
          taxMinor,
          deliveryFeeMinor,
          totalMinor: subtotalMinor + taxMinor + deliveryFeeMinor,
          serviceable,
          message,
        },
      });
    } catch (error) {
      next(error);
    }
  });
}
