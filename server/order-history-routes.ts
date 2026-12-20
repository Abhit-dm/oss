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

function requireCustomer(user: PublicUser): void {
  if (!user.roles.some((role) => role.key === "customer")) throw new AuthError("ACCESS_DENIED", 403, "Customer account required.");
}

/** Customer order history, order detail, buy-again, and the list of stores the customer has items in. */
export function registerOrderHistoryRoutes(app: Express, { database, authenticate }: RouteDependencies): void {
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

  app.get("/api/v1/customer/order-history", handle(async (_request, response, user) => {
    const result = await database.query(
      `SELECT o.id, o.order_number, o.status, o.payment_status, o.payable_minor, o.created_at, o.business_id,
              b.name AS business_name,
              (SELECT COUNT(*)::int FROM order_items oi WHERE oi.order_id = o.id) AS item_count
       FROM orders o JOIN businesses b ON b.id = o.business_id
       WHERE o.customer_id = $1 ORDER BY o.created_at DESC LIMIT 200`,
      [user.id],
    );
    response.json({ data: { items: result.rows } });
  }));

  app.get("/api/v1/customer/orders/:orderId", handle(async (request, response, user) => {
    const orderId = String(request.params.orderId);
    if (!uuidPattern.test(orderId)) throw new BusinessError("VALIDATION_FAILED", 422, "A valid order id is required.");
    const order = await database.query(
      `SELECT o.id, o.order_number, o.status, o.payment_status, o.subtotal_minor, o.tax_minor, o.discount_minor, o.payable_minor,
              o.created_at, o.business_id, b.name AS business_name
       FROM orders o JOIN businesses b ON b.id = o.business_id WHERE o.id = $1 AND o.customer_id = $2`,
      [orderId, user.id],
    );
    if (!order.rowCount) throw new BusinessError("NOT_FOUND", 404, "Order not found.");
    const items = await database.query(
      `SELECT product_id, variant_id, product_name, unit_price_minor, quantity, line_total_minor
       FROM order_items WHERE order_id = $1 ORDER BY product_name`,
      [orderId],
    );
    response.json({ data: { order: order.rows[0], items: items.rows } });
  }));

  // Adds an earlier order's items back to the cart of the same store. Items that are no longer available, or
  // do not have enough stock, are skipped and listed so the customer knows.
  app.post("/api/v1/customer/orders/:orderId/reorder", handle(async (request, response, user) => {
    const orderId = String(request.params.orderId);
    if (!uuidPattern.test(orderId)) throw new BusinessError("VALIDATION_FAILED", 422, "A valid order id is required.");
    const order = await database.query<{ business_id: string }>("SELECT business_id FROM orders WHERE id = $1 AND customer_id = $2", [orderId, user.id]);
    if (!order.rowCount) throw new BusinessError("NOT_FOUND", 404, "Order not found.");
    const businessId = order.rows[0]!.business_id;
    const lines = await database.query<{ product_id: string; variant_id: string | null; product_name: string; quantity: number }>(
      "SELECT product_id, variant_id, product_name, quantity FROM order_items WHERE order_id = $1", [orderId],
    );
    const added: string[] = [];
    const skipped: { name: string; reason: string }[] = [];
    await database.transaction(async (executor) => {
      const cart = await executor.query<{ id: string }>(
        "INSERT INTO carts (customer_id, business_id) VALUES ($1, $2) ON CONFLICT (customer_id, business_id) DO UPDATE SET updated_at = now() RETURNING id",
        [user.id, businessId],
      );
      for (const line of lines.rows) {
        const product = await executor.query<{ status: string; stock_quantity: number; business_id: string }>(
          "SELECT status, stock_quantity, business_id FROM products WHERE id = $1", [line.product_id],
        );
        if (!product.rowCount || product.rows[0]!.business_id !== businessId || product.rows[0]!.status !== "active") {
          skipped.push({ name: line.product_name, reason: "No longer sold" });
          continue;
        }
        let stock = product.rows[0]!.stock_quantity;
        if (line.variant_id) {
          const variant = await executor.query<{ stock_quantity: number; active: boolean }>(
            "SELECT stock_quantity, active FROM product_variants WHERE id = $1 AND product_id = $2", [line.variant_id, line.product_id],
          );
          if (!variant.rowCount || !variant.rows[0]!.active) {
            skipped.push({ name: line.product_name, reason: "This option is no longer available" });
            continue;
          }
          stock = variant.rows[0]!.stock_quantity;
        }
        const quantity = Math.min(line.quantity, stock);
        if (quantity < 1) {
          skipped.push({ name: line.product_name, reason: "Out of stock" });
          continue;
        }
        const existing = await executor.query<{ id: string; quantity: number }>(
          "SELECT id, quantity FROM cart_items WHERE cart_id = $1 AND product_id = $2 AND variant_id IS NOT DISTINCT FROM $3",
          [cart.rows[0]!.id, line.product_id, line.variant_id],
        );
        if (existing.rowCount) {
          await executor.query("UPDATE cart_items SET quantity = $2 WHERE id = $1", [existing.rows[0]!.id, Math.min(existing.rows[0]!.quantity + quantity, 99)]);
        } else {
          await executor.query(
            "INSERT INTO cart_items (cart_id, product_id, variant_id, quantity) VALUES ($1, $2, $3, $4)",
            [cart.rows[0]!.id, line.product_id, line.variant_id, quantity],
          );
        }
        added.push(line.product_name);
      }
    });
    response.json({ data: { businessId, added, skipped } });
  }));

  // Stores the customer currently has items in, so the cart can show every store together.
  app.get("/api/v1/carts", handle(async (_request, response, user) => {
    const result = await database.query(
      `SELECT c.business_id, b.name AS business_name, COUNT(ci.id)::int AS item_count
       FROM carts c
       JOIN businesses b ON b.id = c.business_id
       JOIN cart_items ci ON ci.cart_id = c.id
       WHERE c.customer_id = $1
       GROUP BY c.business_id, b.name
       ORDER BY b.name`,
      [user.id],
    );
    response.json({ data: { items: result.rows } });
  }));
}
