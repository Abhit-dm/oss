import { randomBytes } from "node:crypto";
import type { Express, NextFunction, Request, Response } from "express";
import type { Database } from "./database.js";
import type { PublicUser } from "./auth-types.js";
import { AuthError } from "./auth-service.js";
import { BusinessError } from "./business-service.js";
import { businessRoleFor } from "./staff-access.js";
import { postAutoEntry, todayInIndia } from "./auto-journal.js";

type RouteDependencies = {
  database: Database;
  authenticate: (request: Request) => Promise<PublicUser>;
};

/** Services and hotels pay OSS 1% on each confirmed booking, invoiced to the business. */
const HOTEL_COMMISSION_PERCENT = 1;
const uuidPattern = /^[0-9a-f-]{36}$/i;

/**
 * The hotel owner confirms or rejects a customer's reservation in the panel. Confirming books the revenue and raises the
 * 1% commission invoice. Rejecting returns the rooms to stock for every night.
 */
export function registerHotelOwnerRoutes(app: Express, { database, authenticate }: RouteDependencies): void {
  const handle = (run: (request: Request, response: Response, user: PublicUser) => Promise<void>) =>
    async (request: Request, response: Response, next: NextFunction) => {
      try {
        await run(request, response, await authenticate(request));
      } catch (error) {
        next(error);
      }
    };

  async function reservationForOwner(user: PublicUser, reservationId: string) {
    if (!uuidPattern.test(reservationId)) throw new BusinessError("VALIDATION_FAILED", 422, "A valid reservation id is required.");
    const found = await database.query<{
      id: string; status: string; reservation_number: string; payable_minor: string; business_id: string; owner_user_id: string;
      room_type_id: string; channel: string;
    }>(
      `SELECT r.id, r.status, r.reservation_number, r.payable_minor, h.business_id, b.owner_user_id, r.room_type_id, r.channel
       FROM hotel_reservations r JOIN hotels h ON h.id = r.hotel_id JOIN businesses b ON b.id = h.business_id
       WHERE r.id = $1`,
      [reservationId],
    );
    const row = found.rows[0];
    const isSuperAdmin = user.roles.some((role) => role.key === "super_admin");
    const role = row ? await businessRoleFor(database, user, row.business_id) : null;
    if (!row || (!role && !isSuperAdmin)) {
      throw new AuthError("ACCESS_DENIED", 403, "You do not work for this hotel.");
    }
    if (row.status !== "pending_confirmation") throw new BusinessError("INVALID_STATE", 409, "Only a pending reservation can be confirmed or rejected.");
    return row;
  }

  app.post("/api/v1/hotel-reservations/:reservationId/confirm", handle(async (request, response, user) => {
    const reservationId = String(request.params.reservationId);
    const row = await reservationForOwner(user, reservationId);
    const total = Number(row.payable_minor);
    const commission = Math.round((total * HOTEL_COMMISSION_PERCENT) / 100);
    await database.transaction(async (executor) => {
      await executor.query("UPDATE hotel_reservations SET status = 'confirmed' WHERE id = $1", [reservationId]);
      await executor.query(
        "INSERT INTO hotel_reservation_status_history (reservation_id, from_status, to_status, changed_by) VALUES ($1, 'pending_confirmation', 'confirmed', $2)",
        [reservationId, user.id],
      );
      await postAutoEntry(executor, {
        businessId: row.business_id,
        key: `hotel:${row.reservation_number}`,
        description: `Hotel reservation ${row.reservation_number}`,
        entryDate: todayInIndia(),
        lines: [
          { account: "receivable", debitMinor: total },
          { account: "hotelIncome", creditMinor: total },
        ],
      });
      // Reservations made on the hotel's own subdomain carry no 1% commission.
      if (row.channel === "oss") {
        await executor.query(
          `INSERT INTO commission_invoices (business_id, source_type, source_id, invoice_number, base_minor, rate_percent, commission_minor)
           VALUES ($1, 'hotel_reservation', $2, $3, $4, $5, $6)
           ON CONFLICT (source_type, source_id) DO NOTHING`,
          [row.business_id, reservationId, `COM-${Date.now()}-${randomBytes(3).toString("hex").toUpperCase()}`, total, HOTEL_COMMISSION_PERCENT, commission],
        );
      }
    });
    response.json({ data: { id: reservationId, status: "confirmed", commissionMinor: row.channel === "oss" ? commission : 0 } });
  }));

  app.post("/api/v1/hotel-reservations/:reservationId/reject", handle(async (request, response, user) => {
    const reservationId = String(request.params.reservationId);
    const row = await reservationForOwner(user, reservationId);
    await database.transaction(async (executor) => {
      const nights = await executor.query<{ stay_date: string; room_count: number }>(
        "SELECT stay_date::text, room_count FROM hotel_reservation_nights WHERE reservation_id = $1",
        [reservationId],
      );
      for (const night of nights.rows) {
        await executor.query(
          "UPDATE hotel_room_inventory SET confirmed_rooms = GREATEST(confirmed_rooms - $3, 0) WHERE room_type_id = $1 AND stay_date = $2",
          [row.room_type_id, night.stay_date, night.room_count],
        );
      }
      await executor.query("UPDATE hotel_reservations SET status = 'cancelled' WHERE id = $1", [reservationId]);
    });
    response.json({ data: { id: reservationId, status: "cancelled" } });
  }));
}
