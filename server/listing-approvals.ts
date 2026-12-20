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

const decisionSchema = z.object({ decision: z.enum(["approve", "reject"]), reason: z.string().max(1000).nullable().optional() }).strict();

function requireApprover(user: PublicUser): void {
  if (!user.roles.some((role) => role.key === "super_admin" || role.key === "oss_employee")) {
    throw new AuthError("ACCESS_DENIED", 403, "Approver access is required.");
  }
}

/**
 * Listings that business owners put forward and OSS staff decide on: services (before customers can book them)
 * and hotels (before customers can see them).
 */
export function registerListingApprovalRoutes(app: Express, { database, authenticate }: RouteDependencies): void {
  const handle = (run: (request: Request, response: Response, user: PublicUser) => Promise<void>) =>
    async (request: Request, response: Response, next: NextFunction) => {
      try {
        await run(request, response, await authenticate(request));
      } catch (error) {
        next(error);
      }
    };

  const audit = (actorId: string, action: string, targetType: string, targetId: string, reason: string | null) =>
    database.query(
      "INSERT INTO platform_audit_logs (actor_id, action, target_type, target_id, reason) VALUES ($1, $2, $3, $4, $5)",
      [actorId, action, targetType, targetId, reason],
    );

  app.get("/api/v1/admin/listings/pending", handle(async (_request, response, user) => {
    requireApprover(user);
    const [services, hotels] = await Promise.all([
      database.query(
        `SELECT s.id, s.name, s.pricing_type, s.regular_price_minor, s.duration_minutes, b.name AS business_name
         FROM services s JOIN businesses b ON b.id = s.business_id WHERE s.approval_status = 'pending' ORDER BY s.created_at`,
      ),
      database.query(
        `SELECT h.id, h.name, h.city, h.property_type, b.name AS business_name
         FROM hotels h JOIN businesses b ON b.id = h.business_id WHERE h.status = 'submitted' ORDER BY h.created_at`,
      ),
    ]);
    response.json({ data: { services: services.rows, hotels: hotels.rows } });
  }));

  app.post("/api/v1/admin/services/:serviceId/decision", handle(async (request, response, user) => {
    requireApprover(user);
    const body = decisionSchema.parse(request.body);
    const service = await database.query("SELECT id FROM services WHERE id = $1 AND approval_status = 'pending'", [request.params.serviceId]);
    if (!service.rowCount) throw new BusinessError("NOT_PENDING", 409, "This service is not waiting for approval.");
    if (body.decision === "approve") {
      await database.query("UPDATE services SET approval_status = 'approved', status = 'active', updated_at = now() WHERE id = $1", [request.params.serviceId]);
    } else {
      await database.query("UPDATE services SET approval_status = 'rejected', updated_at = now() WHERE id = $1", [request.params.serviceId]);
    }
    await audit(user.id, `service.${body.decision === "approve" ? "approved" : "rejected"}`, "service", String(request.params.serviceId), body.reason ?? null);
    response.status(204).end();
  }));

  app.post("/api/v1/admin/hotels/:hotelId/decision", handle(async (request, response, user) => {
    requireApprover(user);
    const body = decisionSchema.parse(request.body);
    const hotel = await database.query("SELECT id FROM hotels WHERE id = $1 AND status = 'submitted'", [request.params.hotelId]);
    if (!hotel.rowCount) throw new BusinessError("NOT_PENDING", 409, "This hotel is not waiting for approval.");
    await database.query(
      "UPDATE hotels SET status = $2, updated_at = now() WHERE id = $1",
      [request.params.hotelId, body.decision === "approve" ? "approved" : "rejected"],
    );
    await audit(user.id, `hotel.${body.decision === "approve" ? "approved" : "rejected"}`, "hotel", String(request.params.hotelId), body.reason ?? null);
    response.status(204).end();
  }));

  // An owner sends a hotel for review once it has at least one room type.
  app.post("/api/v1/hotels/:hotelId/submit", handle(async (request, response, user) => {
    const owned = await database.query<{ owner_user_id: string; status: string; room_types: number }>(
      `SELECT b.owner_user_id, h.status, (SELECT COUNT(*)::int FROM hotel_room_types t WHERE t.hotel_id = h.id) AS room_types
       FROM hotels h JOIN businesses b ON b.id = h.business_id WHERE h.id = $1`,
      [request.params.hotelId],
    );
    if (!owned.rowCount) throw new BusinessError("NOT_FOUND", 404, "Hotel not found.");
    const hotel = owned.rows[0]!;
    if (String(hotel.owner_user_id) !== user.id) throw new AuthError("ACCESS_DENIED", 403, "You do not own this hotel.");
    if (!["draft", "rejected"].includes(hotel.status)) throw new BusinessError("INVALID_STATE", 409, "This hotel is already with OSS.");
    if (hotel.room_types < 1) throw new BusinessError("ROOM_TYPE_REQUIRED", 422, "Add at least one room type before you send the hotel for approval.");
    await database.query("UPDATE hotels SET status = 'submitted', updated_at = now() WHERE id = $1", [request.params.hotelId]);
    response.status(204).end();
  }));
}
