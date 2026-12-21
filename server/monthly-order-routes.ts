import type { Express, NextFunction, Request, Response } from "express";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Database, QueryExecutor } from "./database.js";
import type { PublicUser } from "./auth-types.js";
import { AuthError } from "./auth-service.js";
import { BusinessError } from "./business-service.js";
import { assertPinCodeServiceable } from "./delivery-routing.js";
import { deliveryFeeFor } from "./delivery-pricing.js";
import { notifyBusinessOwner, notifyUsers } from "./notifications.js";
import { channelFor, PRODUCT_PLATFORM_FEE_PERCENT } from "./sales-channel.js";
import { businessRoleFor } from "./staff-access.js";
import { todayInIndia } from "./auto-journal.js";

type RouteDependencies = {
  database: Database;
  authenticate: (request: Request) => Promise<PublicUser>;
};

const uuidPattern = /^[0-9a-f-]{36}$/i;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

const createInput = z.object({
  businessId: z.string().uuid(),
  addressId: z.string().uuid(),
  startDate: z.string().regex(datePattern),
  deliveriesCount: z.number().int().min(2).max(60),
  intervalDays: z.number().int().min(1).max(31).default(7),
}).strict();

const moveInput = z.object({ date: z.string().regex(datePattern) }).strict();

const isOwnerOrAdmin = (role: string | null, user: PublicUser) =>
  role === "owner" || user.roles.some((item) => item.key === "super_admin");

function requireUuid(value: string): string {
  if (!uuidPattern.test(value)) throw new BusinessError("VALIDATION_FAILED", 422, "A valid id is required.");
  return value;
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Monthly orders: one order and one payment at placement, then one delivery per scheduled date. */
export function registerMonthlyOrderRoutes(app: Express, { database, authenticate }: RouteDependencies): void {
  const handle = (run: (request: Request, user: PublicUser) => Promise<unknown>, status = 200) =>
    async (request: Request, response: Response, next: NextFunction) => {
      try {
        const user = await authenticate(request);
        response.status(status).json({ data: await run(request, user) });
      } catch (error) {
        next(error);
      }
    };

  /** Customer places a monthly order using the current cart for this business, repeated on each scheduled date. */
  app.post("/api/v1/monthly-orders", handle(async (request, user) => {
    if (!user.roles.some((role) => role.key === "customer")) throw new AuthError("ACCESS_DENIED", 403, "Customer account required.");
    const body = createInput.parse(request.body);
    const today = todayInIndia();
    if (body.startDate < today) throw new BusinessError("INVALID_DATE", 422, "The first delivery date must be today or later.");

    const address = await database.query<{ pin_code: string; address_line1: string; address_line2: string | null; city: string; state: string; latitude: string | null; longitude: string | null }>(
      "SELECT pin_code, address_line1, address_line2, city, state, latitude, longitude FROM customer_addresses WHERE id = $1 AND customer_id = $2",
      [body.addressId, user.id],
    );
    if (!address.rowCount) throw new BusinessError("ACCESS_DENIED", 403, "Delivery address not found.");
    const place = address.rows[0]!;
    await assertPinCodeServiceable(database, body.businessId, place.pin_code);
    const deliveryAddress = [place.address_line1, place.address_line2, place.city, place.state, place.pin_code].filter(Boolean).join(", ");

    const cart = await database.query<{ id: string }>("SELECT id FROM carts WHERE customer_id = $1 AND business_id = $2", [user.id, body.businessId]);
    if (!cart.rowCount) throw new BusinessError("CART_EMPTY", 409, "Cart is empty.");
    const items = await database.query<{ product_id: string; variant_id: string | null; product_name: string; quantity: number; regular_price_minor: number; sale_price_minor: number | null; tax_percent: number; stock_quantity: number; status: string; variant_price: number | null; variant_stock: number | null; variant_active: boolean | null }>(
      `SELECT ci.product_id, ci.variant_id, p.name AS product_name, ci.quantity, p.regular_price_minor, p.sale_price_minor, p.tax_percent, p.stock_quantity, p.status,
              pv.price_minor AS variant_price, pv.stock_quantity AS variant_stock, pv.active AS variant_active
       FROM cart_items ci JOIN products p ON p.id = ci.product_id LEFT JOIN product_variants pv ON pv.id = ci.variant_id
       WHERE ci.cart_id = $1`,
      [cart.rows[0]!.id],
    );
    if (!items.rowCount) throw new BusinessError("CART_EMPTY", 409, "Cart is empty.");
    for (const item of items.rows) {
      const stock = item.variant_id ? item.variant_stock : item.stock_quantity;
      if (item.status !== "active" || (item.variant_id && !item.variant_active) || stock === null || stock < item.quantity) {
        throw new BusinessError("OUT_OF_STOCK", 409, "Cart contents changed or are out of stock.");
      }
    }

    const unitPriceOf = (item: { variant_price: number | null; sale_price_minor: number | null; regular_price_minor: number }) =>
      Number(item.variant_price ?? item.sale_price_minor ?? item.regular_price_minor);
    const subtotal = items.rows.reduce((sum, item) => sum + unitPriceOf(item) * item.quantity, 0);
    const tax = items.rows.reduce((sum, item) => sum + Math.round(unitPriceOf(item) * item.quantity * Number(item.tax_percent) / 100), 0);
    const fee = await deliveryFeeFor(database, {
      businessId: body.businessId,
      pinCode: place.pin_code,
      customer: place.latitude !== null && place.longitude !== null ? { latitude: Number(place.latitude), longitude: Number(place.longitude) } : null,
    });
    const channel = channelFor(request.hostname);
    const platformFee = channel === "oss" ? Math.round(subtotal * PRODUCT_PLATFORM_FEE_PERCENT / 100) : 0;
    const orderNumber = `MO-${Date.now()}-${randomBytes(3).toString("hex").toUpperCase()}`;
    const orderId = randomUUID();
    const dates = Array.from({ length: body.deliveriesCount }, (_, index) => addDays(body.startDate, index * body.intervalDays));

    await database.transaction(async (executor) => {
      await executor.query(
        `INSERT INTO monthly_orders (id, order_number, business_id, customer_id, delivery_address, pin_code, channel, deliveries_count,
           per_delivery_subtotal_minor, per_delivery_tax_minor, per_delivery_fee_minor, per_delivery_platform_fee_minor, payable_minor)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [orderId, orderNumber, body.businessId, user.id, deliveryAddress, place.pin_code, channel, body.deliveriesCount,
          subtotal, tax, fee, platformFee, (subtotal + tax + fee) * body.deliveriesCount],
      );
      for (const item of items.rows) {
        await executor.query(
          `INSERT INTO monthly_order_items (monthly_order_id, product_id, variant_id, product_name, quantity, unit_price_minor, tax_percent)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [orderId, item.product_id, item.variant_id, item.product_name, item.quantity, unitPriceOf(item), item.tax_percent],
        );
      }
      for (const [index, date] of dates.entries()) {
        await executor.query(
          "INSERT INTO monthly_order_deliveries (monthly_order_id, sequence, scheduled_date) VALUES ($1,$2,$3)",
          [orderId, index + 1, date],
        );
      }
      await executor.query("DELETE FROM cart_items WHERE cart_id = $1", [cart.rows[0]!.id]);
      await notifyBusinessOwner(executor, body.businessId, { kind: "monthly_order.new", title: `New monthly order ${orderNumber}`, link: "/business" });
    });
    return { id: orderId, orderNumber, status: "active", paymentStatus: "pending", payableMinor: (subtotal + tax + fee) * body.deliveriesCount, deliveryDates: dates };
  }, 201));

  /** Customers see their own monthly orders. The owner and staff see their business's orders. */
  app.get("/api/v1/monthly-orders", handle(async (request, user) => {
    const businessId = typeof request.query.businessId === "string" ? requireUuid(request.query.businessId) : null;
    let orders;
    if (businessId) {
      const role = await businessRoleFor(database, user, businessId);
      if (!role && !user.roles.some((item) => item.key === "super_admin")) throw new AuthError("ACCESS_DENIED", 403, "You do not work for this business.");
      orders = await database.query("SELECT o.*, b.name AS business_name FROM monthly_orders o JOIN businesses b ON b.id = o.business_id WHERE o.business_id = $1 ORDER BY o.created_at DESC", [businessId]);
    } else {
      orders = await database.query("SELECT o.*, b.name AS business_name FROM monthly_orders o JOIN businesses b ON b.id = o.business_id WHERE o.customer_id = $1 ORDER BY o.created_at DESC", [user.id]);
    }
    const ids = orders.rows.map((order) => String(order.id));
    const deliveries = ids.length
      ? await database.query(
        `SELECT id, monthly_order_id, sequence, to_char(scheduled_date, 'YYYY-MM-DD') AS scheduled_date, status, moved_count, delivered_at, assigned_delivery_user_id
         FROM monthly_order_deliveries WHERE monthly_order_id = ANY($1::uuid[]) ORDER BY sequence`,
        [ids],
      )
      : { rows: [] as Array<Record<string, unknown>> };
    return {
      items: orders.rows.map((order) => ({
        ...order,
        deliveries: deliveries.rows.filter((delivery) => String(delivery.monthly_order_id) === String(order.id)),
      })),
    };
  }));

  /** OSS office records that the monthly payment was collected. Deliveries cannot be completed before this. */
  app.post("/api/v1/monthly-orders/:orderId/payment", handle(async (request, user) => {
    if (!user.roles.some((role) => role.key === "super_admin" || role.key === "finance_admin")) throw new AuthError("ACCESS_DENIED", 403, "Finance access required.");
    const orderId = requireUuid(String(request.params.orderId));
    const updated = await database.query(
      "UPDATE monthly_orders SET payment_status = 'paid', paid_at = now() WHERE id = $1 AND payment_status = 'pending'",
      [orderId],
    );
    if (!updated.rowCount) throw new BusinessError("INVALID_STATE", 409, "This monthly order is not waiting for payment.");
    return { id: orderId, paymentStatus: "paid" };
  }));

  /** The owner moves a scheduled delivery to another date. The customer is told. */
  app.post("/api/v1/monthly-orders/deliveries/:deliveryId/move", handle(async (request, user) => {
    const deliveryId = requireUuid(String(request.params.deliveryId));
    const body = moveInput.parse(request.body);
    const found = await database.query<{ monthly_order_id: string; business_id: string; customer_id: string; status: string; order_number: string; scheduled_date: string }>(
      `SELECT d.monthly_order_id, o.business_id, o.customer_id, d.status, o.order_number, to_char(d.scheduled_date, 'YYYY-MM-DD') AS scheduled_date
       FROM monthly_order_deliveries d JOIN monthly_orders o ON o.id = d.monthly_order_id WHERE d.id = $1`,
      [deliveryId],
    );
    const row = found.rows[0];
    if (!row) throw new BusinessError("NOT_FOUND", 404, "Delivery not found.");
    const role = await businessRoleFor(database, user, row.business_id);
    if (!isOwnerOrAdmin(role, user)) throw new AuthError("ACCESS_DENIED", 403, "Only the owner can move a delivery date.");
    if (row.status !== "scheduled") throw new BusinessError("INVALID_STATE", 409, "Only a scheduled delivery can be moved.");
    if (body.date < todayInIndia()) throw new BusinessError("INVALID_DATE", 422, "The new date must be today or later.");
    await database.transaction(async (executor) => {
      const clash = await executor.query(
        "SELECT 1 FROM monthly_order_deliveries WHERE monthly_order_id = $1 AND scheduled_date = $2 AND id <> $3",
        [row.monthly_order_id, body.date, deliveryId],
      );
      if (clash.rowCount) throw new BusinessError("DATE_TAKEN", 409, "Another delivery is already on that date.");
      await executor.query(
        "UPDATE monthly_order_deliveries SET scheduled_date = $2, moved_count = moved_count + 1 WHERE id = $1",
        [deliveryId, body.date],
      );
      await notifyUsers(executor, [String(row.customer_id)], {
        kind: "monthly_order.moved",
        title: `Delivery moved to ${body.date}`,
        body: `Order ${row.order_number}: the delivery planned for ${row.scheduled_date} is now on ${body.date}.`,
        link: "/orders",
      });
    });
    return { id: deliveryId, scheduledDate: body.date };
  }));

  /** The owner or staff names the delivery boy for a stop. That delivery boy is paid for it. */
  app.post("/api/v1/monthly-orders/deliveries/:deliveryId/assign", handle(async (request, user) => {
    const deliveryId = requireUuid(String(request.params.deliveryId));
    const body = z.object({ deliveryUserId: z.string().uuid() }).strict().parse(request.body);
    const found = await database.query<{ business_id: string; status: string; order_number: string }>(
      `SELECT o.business_id, d.status, o.order_number FROM monthly_order_deliveries d JOIN monthly_orders o ON o.id = d.monthly_order_id WHERE d.id = $1`,
      [deliveryId],
    );
    const row = found.rows[0];
    if (!row) throw new BusinessError("NOT_FOUND", 404, "Delivery not found.");
    const role = await businessRoleFor(database, user, row.business_id);
    if (!role && !user.roles.some((item) => item.key === "super_admin")) throw new AuthError("ACCESS_DENIED", 403, "You do not work for this business.");
    if (row.status !== "scheduled") throw new BusinessError("INVALID_STATE", 409, "Only a scheduled delivery can be assigned.");
    const driver = await database.query(
      "SELECT 1 FROM delivery_profiles WHERE user_id = $1 AND business_id = $2 AND approval_status = 'approved'",
      [body.deliveryUserId, row.business_id],
    );
    if (!driver.rowCount) throw new BusinessError("NOT_SERVICEABLE", 422, "That delivery boy is not approved for this business.");
    await database.transaction(async (executor) => {
      await executor.query("UPDATE monthly_order_deliveries SET assigned_delivery_user_id = $2 WHERE id = $1", [deliveryId, body.deliveryUserId]);
      await notifyUsers(executor, [body.deliveryUserId], {
        kind: "monthly_delivery.assigned",
        title: `Monthly delivery assigned (${row.order_number})`,
        body: "Open the delivery screen to see your stops.",
        link: "/delivery",
      });
    });
    return { id: deliveryId, assignedDeliveryUserId: body.deliveryUserId };
  }));

  /** Approved delivery boys who work for this business, for the owner's assign list. */
  app.get("/api/v1/businesses/:businessId/delivery-boys", handle(async (request, user) => {
    const businessId = requireUuid(String(request.params.businessId));
    const role = await businessRoleFor(database, user, businessId);
    if (!role && !user.roles.some((item) => item.key === "super_admin")) throw new AuthError("ACCESS_DENIED", 403, "You do not work for this business.");
    const result = await database.query(
      "SELECT user_id, full_name FROM delivery_profiles WHERE business_id = $1 AND approval_status = 'approved' ORDER BY full_name",
      [businessId],
    );
    return { items: result.rows };
  }));

  /** Monthly stops assigned to the signed-in delivery boy that are still to do. */
  app.get("/api/v1/monthly-orders/assigned", handle(async (_request, user) => {
    const result = await database.query(
      `SELECT d.id, o.order_number, o.delivery_address, o.payment_status, to_char(d.scheduled_date, 'YYYY-MM-DD') AS scheduled_date
       FROM monthly_order_deliveries d JOIN monthly_orders o ON o.id = d.monthly_order_id
       WHERE d.assigned_delivery_user_id = $1 AND d.status = 'scheduled' ORDER BY d.scheduled_date, o.order_number`,
      [user.id],
    );
    return { items: result.rows };
  }));

  /** OSS finance view: every monthly order, so the office can record the payment. */
  app.get("/api/v1/monthly-orders/admin", handle(async (_request, user) => {
    if (!user.roles.some((role) => role.key === "super_admin" || role.key === "finance_admin")) throw new AuthError("ACCESS_DENIED", 403, "Finance access required.");
    const orders = await database.query("SELECT o.*, b.name AS business_name FROM monthly_orders o JOIN businesses b ON b.id = o.business_id ORDER BY o.created_at DESC LIMIT 300");
    return { items: orders.rows };
  }));

  /**
   * Marks one scheduled delivery as delivered. Only after the monthly payment is recorded.
   * Creates what OSS owes: the business's sale less the platform fee, and the delivery charge for the delivery boy.
   */
  app.post("/api/v1/monthly-orders/deliveries/:deliveryId/delivered", handle(async (request, user) => {
    const deliveryId = requireUuid(String(request.params.deliveryId));
    const found = await database.query<{
      monthly_order_id: string; business_id: string; status: string; payment_status: string; channel: string;
      per_delivery_subtotal_minor: string; per_delivery_tax_minor: string; per_delivery_fee_minor: string; per_delivery_platform_fee_minor: string;
    }>(
      `SELECT d.monthly_order_id, o.business_id, d.status, o.payment_status, o.channel,
              o.per_delivery_subtotal_minor, o.per_delivery_tax_minor, o.per_delivery_fee_minor, o.per_delivery_platform_fee_minor
       FROM monthly_order_deliveries d JOIN monthly_orders o ON o.id = d.monthly_order_id WHERE d.id = $1`,
      [deliveryId],
    );
    const row = found.rows[0];
    if (!row) throw new BusinessError("NOT_FOUND", 404, "Delivery not found.");
    const role = await businessRoleFor(database, user, row.business_id);
    const assignedTo = (await database.query<{ assigned_delivery_user_id: string | null }>(
      "SELECT assigned_delivery_user_id FROM monthly_order_deliveries WHERE id = $1",
      [deliveryId],
    )).rows[0]?.assigned_delivery_user_id ?? null;
    const isAssignedDriver = assignedTo !== null && String(assignedTo) === String(user.id);
    if (!role && !isAssignedDriver && !user.roles.some((item) => item.key === "super_admin")) throw new AuthError("ACCESS_DENIED", 403, "You do not work for this business.");
    if (row.status !== "scheduled") throw new BusinessError("INVALID_STATE", 409, "This delivery is already done.");
    if (!assignedTo) throw new BusinessError("NOT_ASSIGNED", 409, "Name the delivery boy for this stop before marking it delivered.");
    if (row.payment_status !== "paid") throw new BusinessError("PAYMENT_PENDING", 409, "Record the monthly payment before delivering.");

    const sale = Number(row.per_delivery_subtotal_minor) + Number(row.per_delivery_tax_minor) - Number(row.per_delivery_platform_fee_minor);
    const deliveryCharge = Number(row.per_delivery_fee_minor);
    await database.transaction(async (executor: QueryExecutor) => {
      await executor.query(
        "UPDATE monthly_order_deliveries SET status = 'delivered', delivered_at = now(), delivered_by = $2 WHERE id = $1",
        [deliveryId, user.id],
      );
      await executor.query(
        `INSERT INTO oss_payouts (payee_type, payee_business_id, source_type, source_id, amount_minor)
         VALUES ('business', $1, 'monthly_delivery', $2, $3)`,
        [row.business_id, deliveryId, sale],
      );
      if (deliveryCharge > 0) {
        await executor.query(
          `INSERT INTO oss_payouts (payee_type, payee_business_id, payee_user_id, source_type, source_id, amount_minor)
           VALUES ('delivery', $1, $2, 'monthly_delivery', $3, $4)`,
          [row.business_id, assignedTo, deliveryId, deliveryCharge],
        );
      }
      const remaining = await executor.query(
        "SELECT 1 FROM monthly_order_deliveries WHERE monthly_order_id = $1 AND status = 'scheduled'",
        [row.monthly_order_id],
      );
      if (!remaining.rowCount) await executor.query("UPDATE monthly_orders SET status = 'completed' WHERE id = $1", [row.monthly_order_id]);
    });
    return { id: deliveryId, status: "delivered", businessPayoutMinor: sale, deliveryPayoutMinor: deliveryCharge };
  }));
}
