import type { Express, Request } from "express";
import { z } from "zod";
import type { Database } from "./database.js";
import type { PublicUser } from "./auth-types.js";
import { AuthError } from "./auth-service.js";
import { BusinessError } from "./business-service.js";

type CustomerDependencies = {
  database: Database;
  authenticate: (request: Request) => Promise<PublicUser>;
};

const addressSchema = z.object({
  label: z.string().max(60).nullable().optional(),
  fullName: z.string().min(1).max(160),
  phone: z.string().min(6).max(20),
  addressLine1: z.string().min(3).max(200),
  addressLine2: z.string().max(200).nullable().optional(),
  city: z.string().min(2).max(100),
  state: z.string().min(2).max(100),
  pinCode: z.string().regex(/^[0-9]{6}$/, "Pincode must be 6 digits."),
  isDefault: z.boolean().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
}).strict();

function requireCustomer(user: PublicUser): void {
  if (!user.roles.some((role) => role.key === "customer")) {
    throw new AuthError("ACCESS_DENIED", 403, "Customer account required.");
  }
}

export function registerCustomerRoutes(app: Express, { database, authenticate }: CustomerDependencies): void {
  app.get("/api/v1/customer/addresses", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      requireCustomer(user);
      const result = await database.query<{
        id: string; label: string | null; full_name: string; phone: string; address_line1: string;
        address_line2: string | null; city: string; state: string; pin_code: string; is_default: boolean;
        latitude: string | null; longitude: string | null;
      }>(
        `SELECT id, label, full_name, phone, address_line1, address_line2, city, state, pin_code, is_default, latitude, longitude
         FROM customer_addresses WHERE customer_id = $1 ORDER BY is_default DESC, created_at`,
        [user.id],
      );
      response.json({
        data: result.rows.map((row) => ({
          id: row.id,
          label: row.label,
          fullName: row.full_name,
          phone: row.phone,
          addressLine1: row.address_line1,
          addressLine2: row.address_line2,
          city: row.city,
          state: row.state,
          pinCode: row.pin_code,
          isDefault: row.is_default,
          latitude: row.latitude === null ? null : Number(row.latitude),
          longitude: row.longitude === null ? null : Number(row.longitude),
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/v1/customer/addresses", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      requireCustomer(user);
      const body = addressSchema.parse(request.body);
      const created = await database.transaction(async (executor) => {
        if (body.isDefault) {
          await executor.query("UPDATE customer_addresses SET is_default = false WHERE customer_id = $1", [user.id]);
        }
        return executor.query<{ id: string }>(
          `INSERT INTO customer_addresses
             (customer_id, label, full_name, phone, address_line1, address_line2, city, state, pin_code, is_default, latitude, longitude)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
          [
            user.id, body.label ?? null, body.fullName, body.phone, body.addressLine1,
            body.addressLine2 ?? null, body.city, body.state, body.pinCode, body.isDefault ?? false,
            body.latitude ?? null, body.longitude ?? null,
          ],
        );
      });
      response.status(201).json({ data: { id: created.rows[0]!.id } });
    } catch (error) {
      next(error);
    }
  });

  app.delete("/api/v1/customer/addresses/:addressId", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      requireCustomer(user);
      const deleted = await database.query(
        "DELETE FROM customer_addresses WHERE id = $1 AND customer_id = $2",
        [request.params.addressId, user.id],
      );
      if (!deleted.rowCount) throw new BusinessError("NOT_FOUND", 404, "Address not found.");
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/v1/cart", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      requireCustomer(user);
      const businessId = typeof request.query.businessId === "string" ? request.query.businessId : "";
      if (!/^[0-9a-f-]{36}$/i.test(businessId)) {
        throw new BusinessError("VALIDATION_FAILED", 422, "businessId is required.");
      }
      const result = await database.query<{
        product_id: string; variant_id: string | null; variant_name: string | null; name: string; quantity: number; unit_price_minor: string; tax_percent: string; stock_quantity: number;
      }>(
        `SELECT ci.product_id, ci.variant_id, pv.name AS variant_name, p.name, ci.quantity,
                COALESCE(pv.price_minor, p.sale_price_minor, p.regular_price_minor)::text AS unit_price_minor,
                p.tax_percent::text, p.stock_quantity
         FROM carts c
         JOIN cart_items ci ON ci.cart_id = c.id
         JOIN products p ON p.id = ci.product_id
         LEFT JOIN product_variants pv ON pv.id = ci.variant_id
         WHERE c.customer_id = $1 AND c.business_id = $2
         ORDER BY p.name, pv.name`,
        [user.id, businessId],
      );
      const items = result.rows.map((row) => {
        const unit = Number(row.unit_price_minor);
        const lineSubtotal = unit * row.quantity;
        const lineTax = Math.round((lineSubtotal * Number(row.tax_percent)) / 100);
        return {
          productId: row.product_id,
          variantId: row.variant_id,
          name: row.variant_name ? `${row.name} (${row.variant_name})` : row.name,
          quantity: row.quantity,
          unitPriceMinor: unit,
          taxMinor: lineTax,
          lineTotalMinor: lineSubtotal + lineTax,
          inStock: row.stock_quantity >= row.quantity,
        };
      });
      const subtotalMinor = items.reduce((sum, item) => sum + item.unitPriceMinor * item.quantity, 0);
      const taxMinor = items.reduce((sum, item) => sum + item.taxMinor, 0);
      response.json({ data: { businessId, items, subtotalMinor, taxMinor, totalMinor: subtotalMinor + taxMinor } });
    } catch (error) {
      next(error);
    }
  });

  app.delete("/api/v1/cart/items", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      requireCustomer(user);
      const businessId = typeof request.query.businessId === "string" ? request.query.businessId : "";
      const productId = typeof request.query.productId === "string" ? request.query.productId : "";
      const variantId = typeof request.query.variantId === "string" ? request.query.variantId : "";
      if (!/^[0-9a-f-]{36}$/i.test(businessId) || !/^[0-9a-f-]{36}$/i.test(productId)) {
        throw new BusinessError("VALIDATION_FAILED", 422, "businessId and productId are required.");
      }
      // With a variant id only that option is removed; without one, every line for the product goes.
      await database.query(
        `DELETE FROM cart_items WHERE product_id = $2 AND ($4::uuid IS NULL OR variant_id = $4::uuid) AND cart_id IN (
           SELECT id FROM carts WHERE customer_id = $1 AND business_id = $3)`,
        [user.id, productId, businessId, /^[0-9a-f-]{36}$/i.test(variantId) ? variantId : null],
      );
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });
}
