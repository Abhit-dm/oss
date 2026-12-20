import type { Express, NextFunction, Request, Response } from "express";
import { z } from "zod";
import type { Database } from "./database.js";
import type { PublicUser } from "./auth-types.js";
import { AuthError } from "./auth-service.js";
import { BusinessError } from "./business-service.js";

type RouteDependencies = {
  database: Database;
  authenticate: (request: Request) => Promise<PublicUser>;
};

const uuidPattern = /^[0-9a-f-]{36}$/i;
const addSchema = z.object({ businessId: z.string().uuid(), productId: z.string().uuid() }).strict();

function requireCustomer(user: PublicUser): void {
  if (!user.roles.some((role) => role.key === "customer")) {
    throw new AuthError("ACCESS_DENIED", 403, "Customer account required.");
  }
}

function queryString(request: Request, name: string): string {
  const value = request.query[name];
  return typeof value === "string" ? value : "";
}

/** A customer's wishlist for one business storefront. */
export function registerWishlistRoutes(app: Express, { database, authenticate }: RouteDependencies): void {
  const handle = (run: (request: Request, response: Response, user: PublicUser) => Promise<void>) =>
    async (request: Request, response: Response, next: NextFunction) => {
      try {
        const user = await authenticate(request);
        requireCustomer(user);
        await run(request, response, user);
      } catch (error) {
        next(error);
      }
    };

  app.get("/api/v1/wishlist", handle(async (request, response, user) => {
    const businessId = queryString(request, "businessId");
    if (!uuidPattern.test(businessId)) throw new BusinessError("VALIDATION_FAILED", 422, "businessId is required.");
    const result = await database.query<{
      product_id: string; name: string; regular_price_minor: string; sale_price_minor: string | null; stock_quantity: number; status: string;
    }>(
      `SELECT w.product_id, p.name, p.regular_price_minor::text, p.sale_price_minor::text, p.stock_quantity, p.status
       FROM wishlist_items w JOIN products p ON p.id = w.product_id
       WHERE w.customer_id = $1 AND w.business_id = $2
       ORDER BY w.created_at DESC`,
      [user.id, businessId],
    );
    const items = result.rows.map((row) => ({
      productId: row.product_id,
      name: row.name,
      priceMinor: Number(row.sale_price_minor ?? row.regular_price_minor),
      inStock: row.status === "active" && row.stock_quantity > 0,
    }));
    response.json({ data: { businessId, items } });
  }));

  app.post("/api/v1/wishlist", handle(async (request, response, user) => {
    const body = addSchema.parse(request.body);
    const product = await database.query(
      "SELECT 1 FROM products WHERE id = $1 AND business_id = $2 AND status = 'active'",
      [body.productId, body.businessId],
    );
    if (!product.rowCount) throw new BusinessError("NOT_FOUND", 404, "This product is not available in this shop.");
    await database.query(
      `INSERT INTO wishlist_items (customer_id, business_id, product_id) VALUES ($1, $2, $3)
       ON CONFLICT (customer_id, business_id, product_id) DO NOTHING`,
      [user.id, body.businessId, body.productId],
    );
    response.status(204).end();
  }));

  app.delete("/api/v1/wishlist/items", handle(async (request, response, user) => {
    const businessId = queryString(request, "businessId");
    const productId = queryString(request, "productId");
    if (!uuidPattern.test(businessId) || !uuidPattern.test(productId)) {
      throw new BusinessError("VALIDATION_FAILED", 422, "businessId and productId are required.");
    }
    await database.query(
      "DELETE FROM wishlist_items WHERE customer_id = $1 AND business_id = $2 AND product_id = $3",
      [user.id, businessId, productId],
    );
    response.status(204).end();
  }));
}
