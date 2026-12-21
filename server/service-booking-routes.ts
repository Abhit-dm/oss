import { randomBytes } from "node:crypto";
import type { Express, NextFunction, Request, Response } from "express";
import type { Database } from "./database.js";
import type { PublicUser } from "./auth-types.js";
import { AuthError } from "./auth-service.js";
import { BusinessError } from "./business-service.js";
import { businessRoleFor } from "./staff-access.js";

type RouteDependencies = {
  database: Database;
  authenticate: (request: Request) => Promise<PublicUser>;
};

/** Services and hotels pay OSS 1% on each confirmed booking, invoiced to the business. */
const SERVICE_COMMISSION_PERCENT = 1;
const IST_OFFSET = "+05:30";
const dateOnly = /^\d{4}-\d{2}-\d{2}$/;
const uuidPattern = /^[0-9a-f-]{36}$/i;

function minutesOf(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours! * 60 + minutes!;
}

/** The instant for a local (India) date and minute of day. Schedules are entered in India time. */
function istInstant(date: string, minute: number): Date {
  const hh = String(Math.floor(minute / 60)).padStart(2, "0");
  const mm = String(minute % 60).padStart(2, "0");
  return new Date(`${date}T${hh}:${mm}:00${IST_OFFSET}`);
}

function ownerOrAdmin(user: PublicUser, ownerId: string): boolean {
  return String(ownerId) === String(user.id) || user.roles.some((role) => role.key === "super_admin");
}

function requireCustomer(user: PublicUser): void {
  if (!user.roles.some((role) => role.key === "customer")) throw new AuthError("ACCESS_DENIED", 403, "Customer account required.");
}

export function registerServiceBookingRoutes(app: Express, { database, authenticate }: RouteDependencies): void {
  // The owner and their staff can see and work bookings. Commission invoices stay with the owner.
  const canWork = async (user: PublicUser, businessId: string) =>
    user.roles.some((role) => role.key === "super_admin") || (await businessRoleFor(database, user, businessId)) !== null;
  const handle = (run: (request: Request, response: Response, user: PublicUser) => Promise<void>) =>
    async (request: Request, response: Response, next: NextFunction) => {
      try {
        await run(request, response, await authenticate(request));
      } catch (error) {
        next(error);
      }
    };

  // Free slots for one provider on one day (India time). A slot is one service length; breaks, blocks and
  // existing bookings are removed, and slots that have already started are not offered.
  app.get("/api/v1/services/:serviceId/slots", handle(async (request, response) => {
    const serviceId = String(request.params.serviceId);
    const providerId = typeof request.query.providerId === "string" ? request.query.providerId : "";
    const date = typeof request.query.date === "string" ? request.query.date : "";
    if (!uuidPattern.test(serviceId) || !uuidPattern.test(providerId) || !dateOnly.test(date)) {
      throw new BusinessError("VALIDATION_FAILED", 422, "serviceId, providerId and a date (YYYY-MM-DD) are required.");
    }
    const service = await database.query<{ duration_minutes: number }>(
      "SELECT duration_minutes FROM services WHERE id = $1 AND status = 'active'", [serviceId],
    );
    if (!service.rowCount) throw new BusinessError("NOT_AVAILABLE", 409, "Service is unavailable.");
    const assigned = await database.query(
      "SELECT 1 FROM service_provider_assignments WHERE service_id = $1 AND provider_id = $2", [serviceId, providerId],
    );
    if (!assigned.rowCount) throw new BusinessError("NOT_AVAILABLE", 409, "Provider is not assigned to this service.");

    const weekday = new Date(`${date}T12:00:00${IST_OFFSET}`).getUTCDay();
    const schedules = await database.query<{ start_time: string; end_time: string; break_start: string | null; break_end: string | null }>(
      "SELECT start_time, end_time, break_start, break_end FROM service_schedules WHERE provider_id = $1 AND weekday = $2",
      [providerId, weekday],
    );
    const dayStart = istInstant(date, 0);
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60_000);
    const blocks = await database.query<{ starts_at: string; ends_at: string }>(
      "SELECT starts_at, ends_at FROM service_blocks WHERE provider_id = $1 AND starts_at < $3 AND ends_at > $2",
      [providerId, dayStart.toISOString(), dayEnd.toISOString()],
    );
    const booked = await database.query<{ starts_at: string; ends_at: string }>(
      `SELECT starts_at, ends_at FROM service_appointments
       WHERE provider_id = $1 AND status IN ('pending','confirmed') AND starts_at < $3 AND ends_at > $2`,
      [providerId, dayStart.toISOString(), dayEnd.toISOString()],
    );
    const length = service.rows[0]!.duration_minutes;
    const now = Date.now();
    const slots: { startsAt: string; endsAt: string; label: string }[] = [];
    for (const window of schedules.rows) {
      for (let minute = minutesOf(window.start_time); minute + length <= minutesOf(window.end_time); minute += length) {
        const start = istInstant(date, minute);
        const end = new Date(start.getTime() + length * 60_000);
        const endMinute = minute + length;
        const inBreak = window.break_start && window.break_end
          && minute < minutesOf(window.break_end) && endMinute > minutesOf(window.break_start);
        if (inBreak || start.getTime() <= now) continue;
        const clashes = [...blocks.rows, ...booked.rows].some((range) =>
          start < new Date(range.ends_at) && end > new Date(range.starts_at));
        if (clashes) continue;
        const label = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
        slots.push({ startsAt: start.toISOString(), endsAt: end.toISOString(), label });
      }
    }
    response.json({ data: { date, items: slots } });
  }));

  // The business owner's bookings, newest first.
  app.get("/api/v1/businesses/:businessId/appointments", handle(async (request, response, user) => {
    const businessId = String(request.params.businessId);
    const owner = await database.query<{ owner_user_id: string }>("SELECT owner_user_id FROM businesses WHERE id = $1", [businessId]);
    if (!owner.rowCount || !(await canWork(user, businessId))) throw new AuthError("ACCESS_DENIED", 403, "You do not work for this business.");
    const result = await database.query(
      `SELECT a.id, a.starts_at, a.ends_at, a.status, a.amount_minor, a.notes,
              s.name AS service_name, p.name AS provider_name, u.full_name AS customer_name, c.commission_minor
       FROM service_appointments a
       JOIN services s ON s.id = a.service_id
       JOIN service_providers p ON p.id = a.provider_id
       JOIN users u ON u.id = a.customer_id
       LEFT JOIN commission_invoices c ON c.source_type = 'service_appointment' AND c.source_id = a.id
       WHERE a.business_id = $1
       ORDER BY a.starts_at DESC LIMIT 300`,
      [businessId],
    );
    response.json({ data: { items: result.rows } });
  }));

  // The owner confirms a pending booking. The 1% commission is invoiced at this point.
  app.post("/api/v1/service-appointments/:appointmentId/confirm", handle(async (request, response, user) => {
    const appointmentId = String(request.params.appointmentId);
    const found = await database.query<{ business_id: string; owner_user_id: string; amount_minor: string | null; status: string; channel: string }>(
      `SELECT a.business_id, b.owner_user_id, a.amount_minor, a.status, a.channel
       FROM service_appointments a JOIN businesses b ON b.id = a.business_id WHERE a.id = $1`,
      [appointmentId],
    );
    if (!found.rowCount || !(await canWork(user, found.rows[0]!.business_id))) throw new AuthError("ACCESS_DENIED", 403, "You do not work for this business.");
    const row = found.rows[0]!;
    if (row.status !== "pending") throw new BusinessError("INVALID_STATE", 409, "Only a pending booking can be confirmed.");
    const base = Number(row.amount_minor ?? 0);
    const commission = Math.round((base * SERVICE_COMMISSION_PERCENT) / 100);
    // Bookings made on the business's own subdomain carry no 1% commission.
    const chargesCommission = row.channel === "oss";
    await database.transaction(async (executor) => {
      await executor.query("UPDATE service_appointments SET status = 'confirmed' WHERE id = $1", [appointmentId]);
      if (chargesCommission) await executor.query(
        `INSERT INTO commission_invoices (business_id, source_type, source_id, invoice_number, base_minor, rate_percent, commission_minor)
         VALUES ($1, 'service_appointment', $2, $3, $4, $5, $6)
         ON CONFLICT (source_type, source_id) DO NOTHING`,
        [row.business_id, appointmentId, `COM-${Date.now()}-${randomBytes(3).toString("hex").toUpperCase()}`, base, SERVICE_COMMISSION_PERCENT, commission],
      );
    });
    response.json({ data: { id: appointmentId, status: "confirmed", commissionMinor: chargesCommission ? commission : 0 } });
  }));

  // The owner marks a confirmed booking done.
  app.post("/api/v1/service-appointments/:appointmentId/complete", handle(async (request, response, user) => {
    const appointmentId = String(request.params.appointmentId);
    const found = await database.query<{ owner_user_id: string; status: string; business_id: string }>(
      `SELECT b.owner_user_id, a.status, a.business_id FROM service_appointments a JOIN businesses b ON b.id = a.business_id WHERE a.id = $1`,
      [appointmentId],
    );
    if (!found.rowCount || !(await canWork(user, found.rows[0]!.business_id))) throw new AuthError("ACCESS_DENIED", 403, "You do not work for this business.");
    if (found.rows[0]!.status !== "confirmed") throw new BusinessError("INVALID_STATE", 409, "Only a confirmed booking can be completed.");
    await database.query("UPDATE service_appointments SET status = 'completed' WHERE id = $1", [appointmentId]);
    response.json({ data: { id: appointmentId, status: "completed" } });
  }));

  // The business's commission invoices (services and hotels), for the owner's billing view.
  app.get("/api/v1/businesses/:businessId/commission-invoices", handle(async (request, response, user) => {
    const businessId = String(request.params.businessId);
    const owner = await database.query<{ owner_user_id: string }>("SELECT owner_user_id FROM businesses WHERE id = $1", [businessId]);
    if (!owner.rowCount || !ownerOrAdmin(user, owner.rows[0]!.owner_user_id)) throw new AuthError("ACCESS_DENIED", 403, "You do not own this business.");
    const result = await database.query(
      `SELECT invoice_number, source_type, base_minor, rate_percent, commission_minor, status, created_at
       FROM commission_invoices WHERE business_id = $1 ORDER BY created_at DESC LIMIT 300`,
      [businessId],
    );
    response.json({ data: { items: result.rows } });
  }));

  // The customer's own bookings.
  app.get("/api/v1/customer/appointments", handle(async (_request, response, user) => {
    requireCustomer(user);
    const result = await database.query(
      `SELECT a.id, a.starts_at, a.ends_at, a.status, a.amount_minor, s.name AS service_name, p.name AS provider_name
       FROM service_appointments a JOIN services s ON s.id = a.service_id JOIN service_providers p ON p.id = a.provider_id
       WHERE a.customer_id = $1 ORDER BY a.starts_at DESC LIMIT 100`,
      [user.id],
    );
    response.json({ data: { items: result.rows } });
  }));
}
