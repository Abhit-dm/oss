import { randomBytes } from "node:crypto";
import type { Express, NextFunction, Request, Response } from "express";
import { z } from "zod";
import { releaseExpiredHotelHolds } from "./hotel-holds.js";
import { postAutoEntry, todayInIndia } from "./auto-journal.js";
import type { Database } from "./database.js";
import type { PublicUser } from "./auth-types.js";
import { AuthError } from "./auth-service.js";
import { BusinessError } from "./business-service.js";

type RouteDependencies = {
  database: Database;
  authenticate: (request: Request) => Promise<PublicUser>;
};

/** Lists for the module screens. Owner lists check that the signed-in user owns the business. */
export function registerModuleRoutes(app: Express, { database, authenticate }: RouteDependencies): void {
  const handle = (run: (request: Request, response: Response, user: PublicUser) => Promise<void>) =>
    async (request: Request, response: Response, next: NextFunction) => {
      try {
        await run(request, response, await authenticate(request));
      } catch (error) {
        next(error);
      }
    };

  const requireOwnedBusiness = async (userId: string, businessId: string | undefined): Promise<string> => {
    if (!businessId) throw new BusinessError("VALIDATION_FAILED", 422, "businessId is required.");
    const owned = await database.query<{ owner_user_id: string }>("SELECT owner_user_id FROM businesses WHERE id = $1", [businessId]);
    if (!owned.rowCount || String(owned.rows[0]!.owner_user_id) !== userId) {
      throw new AuthError("ACCESS_DENIED", 403, "You do not own this business.");
    }
    return businessId;
  };

  const queryString = (request: Request, name: string): string | undefined =>
    typeof request.query[name] === "string" ? (request.query[name] as string) : undefined;

  app.get("/api/v1/fleet/drivers", handle(async (request, response, user) => {
    const businessId = await requireOwnedBusiness(user.id, queryString(request, "businessId"));
    const result = await database.query("SELECT id, full_name, phone, licence_number, licence_expiry, employment_status, availability_status FROM fleet_drivers WHERE business_id = $1 ORDER BY full_name", [businessId]);
    response.json({ data: { items: result.rows } });
  }));

  app.get("/api/v1/fleet/trips", handle(async (request, response, user) => {
    const businessId = await requireOwnedBusiness(user.id, queryString(request, "businessId"));
    const result = await database.query(
      `SELECT t.id, t.trip_category, t.pickup_location, t.destination_location, t.scheduled_start, t.status,
              v.name AS vehicle_name, d.full_name AS driver_name
       FROM fleet_trips t JOIN fleet_vehicles v ON v.id = t.vehicle_id JOIN fleet_drivers d ON d.id = t.driver_id
       WHERE t.business_id = $1 ORDER BY t.scheduled_start DESC LIMIT 100`,
      [businessId],
    );
    response.json({ data: { items: result.rows } });
  }));

  app.get("/api/v1/bus-operators", handle(async (request, response, user) => {
    const businessId = await requireOwnedBusiness(user.id, queryString(request, "businessId"));
    const result = await database.query("SELECT id, operator_name, contact_phone, contact_email, status FROM bus_operators WHERE business_id = $1", [businessId]);
    response.json({ data: { items: result.rows } });
  }));

  app.get("/api/v1/bus-operators/:operatorId/inventory", handle(async (request, response, user) => {
    const operator = await database.query<{ business_id: string; owner_user_id: string }>(
      "SELECT o.business_id, b.owner_user_id FROM bus_operators o JOIN businesses b ON b.id = o.business_id WHERE o.id = $1",
      [request.params.operatorId],
    );
    if (!operator.rowCount || String(operator.rows[0]!.owner_user_id) !== user.id) throw new AuthError("ACCESS_DENIED", 403, "You do not own this operator.");
    const operatorId = request.params.operatorId;
    const [buses, routes, schedules] = await Promise.all([
      database.query("SELECT id, registration_number, display_name, bus_type, capacity FROM buses WHERE operator_id = $1 ORDER BY display_name", [operatorId]),
      database.query("SELECT id, name, origin, destination FROM bus_routes WHERE operator_id = $1 ORDER BY name", [operatorId]),
      database.query(
        `SELECT s.id, s.status, s.departure_at, r.origin, r.destination, b.display_name
         FROM bus_schedules s JOIN bus_routes r ON r.id = s.route_id JOIN buses b ON b.id = s.bus_id
         WHERE s.operator_id = $1 ORDER BY s.departure_at DESC LIMIT 100`,
        [operatorId],
      ),
    ]);
    response.json({ data: { buses: buses.rows, routes: routes.rows, schedules: schedules.rows } });
  }));

  app.get("/api/v1/hotels/owned", handle(async (request, response, user) => {
    const businessId = await requireOwnedBusiness(user.id, queryString(request, "businessId"));
    const result = await database.query("SELECT id, name, city, status FROM hotels WHERE business_id = $1 ORDER BY name", [businessId]);
    response.json({ data: { items: result.rows } });
  }));

  app.get("/api/v1/hotels/:hotelId/room-types", handle(async (request, response, user) => {
    const hotel = await database.query<{ owner_user_id: string }>(
      "SELECT b.owner_user_id FROM hotels h JOIN businesses b ON b.id = h.business_id WHERE h.id = $1",
      [request.params.hotelId],
    );
    if (!hotel.rowCount) throw new BusinessError("NOT_FOUND", 404, "Hotel not found.");
    if (String(hotel.rows[0]!.owner_user_id) !== user.id) throw new AuthError("ACCESS_DENIED", 403, "You do not own this hotel.");
    const result = await database.query("SELECT id, name, total_rooms, capacity_adults, capacity_children FROM hotel_room_types WHERE hotel_id = $1 ORDER BY name", [request.params.hotelId]);
    response.json({ data: { items: result.rows } });
  }));

  // Shoppers choose a room type before holding rooms. Only active types of approved hotels are shown.
  app.get("/api/v1/hotels/:hotelId/rooms", async (request, response, next) => {
    try {
      const result = await database.query(
        `SELECT t.id, t.name, t.description, t.capacity_adults, t.capacity_children, t.bed_type, t.amenities, t.total_rooms
         FROM hotel_room_types t JOIN hotels h ON h.id = t.hotel_id
         WHERE t.hotel_id = $1 AND t.active = true AND h.status IN ('approved','active') ORDER BY t.name`,
        [request.params.hotelId],
      );
      response.json({ data: { items: result.rows } });
    } catch (error) {
      next(error);
    }
  });

  // Services start as drafts and only appear to customers once the owner activates them.
  app.patch("/api/v1/services/:serviceId/status", handle(async (request, response, user) => {
    const body = z.object({ status: z.enum(["draft", "active", "inactive"]) }).strict().parse(request.body);
    const service = await database.query<{ owner_user_id: string }>(
      "SELECT b.owner_user_id FROM services s JOIN businesses b ON b.id = s.business_id WHERE s.id = $1",
      [request.params.serviceId],
    );
    if (!service.rowCount) throw new BusinessError("NOT_FOUND", 404, "Service not found.");
    if (String(service.rows[0]!.owner_user_id) !== user.id) throw new AuthError("ACCESS_DENIED", 403, "You do not own this service.");
    const current = await database.query<{ approval_status: string }>("SELECT approval_status FROM services WHERE id = $1", [request.params.serviceId]);
    if (body.status === "active" && current.rows[0]!.approval_status !== "approved") {
      // A new service waits for OSS approval before it goes live. Once approved, pausing and resuming needs no review.
      await database.query("UPDATE services SET approval_status = 'pending', updated_at = now() WHERE id = $1", [request.params.serviceId]);
    } else {
      await database.query("UPDATE services SET status = $2, updated_at = now() WHERE id = $1", [request.params.serviceId, body.status]);
    }
    response.status(204).end();
  }));

  // Tenant coupons: the owner's own tenant, or any tenant for super admin.
  // Owner stops a coupon. It stays usable until the end of today (IST), then closes.
  app.patch("/api/v1/crm/coupons/:couponId/stop", handle(async (request, response, user) => {
    const coupon = await database.query<{ tenant_id: string | null }>("SELECT tenant_id FROM crm_coupons WHERE id = $1", [request.params.couponId]);
    if (!coupon.rowCount) throw new BusinessError("NOT_FOUND", 404, "Coupon not found.");
    const tenantId = coupon.rows[0]!.tenant_id;
    if (!user.roles.some((role) => role.key === "super_admin") && !(tenantId && user.roles.some((role) => role.tenantId === tenantId))) {
      throw new AuthError("ACCESS_DENIED", 403, "You do not manage this coupon.");
    }
    await database.query(
      `UPDATE crm_coupons
       SET expires_at = LEAST(COALESCE(expires_at, 'infinity'::timestamptz),
             (date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') + interval '1 day') AT TIME ZONE 'Asia/Kolkata' - interval '1 second')
       WHERE id = $1`,
      [request.params.couponId],
    );
    response.status(204).end();
  }));

  app.get("/api/v1/crm/coupons", handle(async (request, response, user) => {
    const tenantId = queryString(request, "tenantId") ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(tenantId)) throw new BusinessError("VALIDATION_FAILED", 422, "tenantId is required.");
    if (!user.roles.some((role) => role.tenantId === tenantId) && !user.roles.some((role) => role.key === "super_admin")) {
      throw new AuthError("ACCESS_DENIED", 403, "You do not manage this tenant.");
    }
    const result = await database.query(
      `SELECT c.id, c.code, c.name, c.discount_type, c.discount_value, c.max_discount_minor, c.minimum_order_minor,
              c.starts_at, c.expires_at, c.usage_limit, c.per_customer_limit, c.status,
              (SELECT COUNT(*)::int FROM crm_coupon_redemptions r WHERE r.coupon_id = c.id) AS redemptions,
              (SELECT COALESCE(SUM(r.discount_minor), 0)::bigint FROM crm_coupon_redemptions r WHERE r.coupon_id = c.id) AS discount_total_minor,
              (SELECT COUNT(DISTINCT r.customer_id)::int FROM crm_coupon_redemptions r WHERE r.coupon_id = c.id) AS customers
       FROM crm_coupons c WHERE c.tenant_id = $1 ORDER BY c.created_at DESC`,
      [tenantId],
    );
    response.json({ data: { items: result.rows } });
  }));

  // Turns a customer's hold into a reservation: held rooms become confirmed rooms, night by night.
  // Payment is not taken here; the reservation stays unpaid until payment is wired in.
  app.post("/api/v1/hotel-holds/:holdToken/confirm", handle(async (request, response, user) => {
    if (!user.roles.some((role) => role.key === "customer")) throw new AuthError("ACCESS_DENIED", 403, "Customer account required.");
    const body = z.object({
      primaryGuestName: z.string().trim().min(2).max(160),
      specialRequests: z.string().max(1000).nullable().optional(),
    }).strict().parse(request.body);

    const reservation = await database.transaction(async (executor) => {
      await releaseExpiredHotelHolds(executor);
      const held = await executor.query<{
        id: string; room_type_id: string; hotel_id: string; capacity_adults: number; capacity_children: number;
        check_in: string; check_out: string; rooms: number; adults: number; children: number; meal_plan: string;
      }>(
        `SELECT h.id, h.room_type_id, t.hotel_id, t.capacity_adults, t.capacity_children,
                h.check_in::text AS check_in, h.check_out::text AS check_out, h.rooms, h.adults, h.children, h.meal_plan
         FROM hotel_room_holds h JOIN hotel_room_types t ON t.id = h.room_type_id
         WHERE h.hold_token = $1 AND h.customer_id = $2 AND h.status = 'held' AND h.expires_at > now()
         FOR UPDATE OF h`,
        [request.params.holdToken, user.id],
      );
      if (!held.rowCount) throw new BusinessError("HOLD_EXPIRED", 409, "This hold has expired. Please hold the rooms again.");
      const hold = held.rows[0]!;

      const nights: { stayDate: string; roomPrice: number; mealPrice: number }[] = [];
      for (let cursor = new Date(`${hold.check_in}T00:00:00Z`); cursor < new Date(`${hold.check_out}T00:00:00Z`); cursor = new Date(cursor.getTime() + 86400000)) {
        const stayDate = cursor.toISOString().slice(0, 10);
        const rate = await executor.query<{ base_price_minor: string; extra_adult_minor: string; extra_child_minor: string; meal_price_minor: string }>(
          "SELECT base_price_minor, extra_adult_minor, extra_child_minor, meal_price_minor FROM hotel_room_rates WHERE room_type_id = $1 AND stay_date = $2 AND meal_plan = $3",
          [hold.room_type_id, stayDate, hold.meal_plan],
        );
        if (!rate.rowCount) throw new BusinessError("RATE_MISSING", 409, "A rate is no longer set for these dates.");
        const price = rate.rows[0]!;
        const extraAdults = Math.max(0, hold.adults - hold.capacity_adults);
        const extraChildren = Math.max(0, hold.children - hold.capacity_children);
        nights.push({
          stayDate,
          roomPrice: Number(price.base_price_minor) + extraAdults * Number(price.extra_adult_minor) + extraChildren * Number(price.extra_child_minor),
          mealPrice: Number(price.meal_price_minor),
        });
        const moved = await executor.query(
          `UPDATE hotel_room_inventory SET held_rooms = held_rooms - $3, confirmed_rooms = confirmed_rooms + $3
           WHERE room_type_id = $1 AND stay_date = $2 AND held_rooms >= $3 RETURNING id`,
          [hold.room_type_id, stayDate, hold.rooms],
        );
        if (!moved.rowCount) throw new BusinessError("ROOM_UNAVAILABLE", 409, "These rooms are no longer held for every night.");
      }

      const total = nights.reduce((sum, night) => sum + (night.roomPrice + night.mealPrice) * hold.rooms, 0);
      const reservationNumber = `HR-${randomBytes(4).toString("hex").toUpperCase()}`;
      const inserted = await executor.query<{ id: string }>(
        `INSERT INTO hotel_reservations (hotel_id, room_type_id, customer_id, reservation_number, check_in, check_out, adults, children, rooms,
           meal_plan, subtotal_minor, tax_minor, payable_minor, payment_status, status, primary_guest_name, special_requests)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,0,$11,'pending','confirmed',$12,$13) RETURNING id`,
        [hold.hotel_id, hold.room_type_id, user.id, reservationNumber, hold.check_in, hold.check_out, hold.adults, hold.children,
          hold.rooms, hold.meal_plan, total, body.primaryGuestName, body.specialRequests ?? null],
      );
      for (const night of nights) {
        await executor.query(
          "INSERT INTO hotel_reservation_nights (reservation_id, stay_date, room_count, base_price_minor, meal_price_minor) VALUES ($1,$2,$3,$4,$5)",
          [inserted.rows[0]!.id, night.stayDate, hold.rooms, night.roomPrice, night.mealPrice * hold.rooms],
        );
      }
      const hotelOwner = await executor.query<{ business_id: string }>("SELECT business_id FROM hotels WHERE id = $1", [hold.hotel_id]);
      await postAutoEntry(executor, {
        businessId: hotelOwner.rows[0]!.business_id,
        key: `hotel:${reservationNumber}`,
        description: `Hotel reservation ${reservationNumber}`,
        entryDate: todayInIndia(),
        lines: [
          { account: "receivable", debitMinor: total },
          { account: "hotelIncome", creditMinor: total },
        ],
      });
      await executor.query("UPDATE hotel_room_holds SET status = 'converted' WHERE id = $1", [hold.id]);
      return { reservationId: inserted.rows[0]!.id, reservationNumber, payableMinor: total, status: "confirmed" };
    });
    response.status(201).json({ data: reservation });
  }));

  app.get("/api/v1/hotel-reservations", handle(async (_request, response, user) => {
    const result = await database.query(
      `SELECT r.id, r.reservation_number, r.check_in::text AS check_in, r.check_out::text AS check_out, r.rooms, r.adults, r.children,
              r.payable_minor, r.status, r.payment_status, h.name AS hotel_name, t.name AS room_name
       FROM hotel_reservations r JOIN hotels h ON h.id = r.hotel_id JOIN hotel_room_types t ON t.id = r.room_type_id
       WHERE r.customer_id = $1 ORDER BY r.created_at DESC`,
      [user.id],
    );
    response.json({ data: { items: result.rows } });
  }));

  app.get("/api/v1/hotels/reservations", handle(async (request, response, user) => {
    const businessId = await requireOwnedBusiness(user.id, queryString(request, "businessId"));
    const result = await database.query(
      `SELECT r.id, r.reservation_number, r.check_in::text AS check_in, r.check_out::text AS check_out, r.rooms, r.adults, r.children,
              r.payable_minor, r.status, r.primary_guest_name, h.name AS hotel_name, t.name AS room_name
       FROM hotel_reservations r JOIN hotels h ON h.id = r.hotel_id JOIN hotel_room_types t ON t.id = r.room_type_id
       WHERE h.business_id = $1 ORDER BY r.check_in DESC LIMIT 100`,
      [businessId],
    );
    response.json({ data: { items: result.rows } });
  }));

  app.get("/api/v1/service-providers", handle(async (request, response, user) => {
    const businessId = await requireOwnedBusiness(user.id, queryString(request, "businessId"));
    const result = await database.query("SELECT id, name, skills, experience, phone FROM service_providers WHERE business_id = $1 ORDER BY name", [businessId]);
    response.json({ data: { items: result.rows } });
  }));

  app.get("/api/v1/services/:serviceId/providers", handle(async (request, response) => {
    const result = await database.query(
      `SELECT p.id, p.name, p.skills, p.experience FROM service_provider_assignments a
       JOIN service_providers p ON p.id = a.provider_id WHERE a.service_id = $1 ORDER BY p.name`,
      [request.params.serviceId],
    );
    response.json({ data: { items: result.rows } });
  }));

  app.get("/api/v1/accounting/journal-entries", handle(async (request, response, user) => {
    const businessId = await requireOwnedBusiness(user.id, queryString(request, "businessId"));
    const result = await database.query(
      `SELECT e.id, e.entry_number, e.entry_date, e.description, e.status,
              COALESCE((SELECT SUM(l.debit_minor) FROM accounting_journal_lines l WHERE l.entry_id = e.id), 0) AS total_minor
       FROM accounting_journal_entries e WHERE e.business_id = $1 ORDER BY e.entry_date DESC, e.created_at DESC LIMIT 100`,
      [businessId],
    );
    response.json({ data: { items: result.rows } });
  }));
}
