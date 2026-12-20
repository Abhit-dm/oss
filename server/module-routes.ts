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
    await database.query("UPDATE services SET status = $2, updated_at = now() WHERE id = $1", [request.params.serviceId, body.status]);
    response.status(204).end();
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
