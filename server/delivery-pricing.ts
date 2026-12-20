import type { Express, NextFunction, Request, Response } from "express";
import { z } from "zod";
import type { Database, QueryExecutor } from "./database.js";
import type { PublicUser } from "./auth-types.js";
import { AuthError } from "./auth-service.js";
import { BusinessError } from "./business-service.js";

type RouteDependencies = {
  database: Database;
  authenticate: (request: Request) => Promise<PublicUser>;
};

/** Straight-line distance in km. Good enough for pricing; no paid routing service is used. */
export function distanceKm(from: { latitude: number; longitude: number }, to: { latitude: number; longitude: number }): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRadians(to.latitude - from.latitude);
  const dLon = toRadians(to.longitude - from.longitude);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(from.latitude)) * Math.cos(toRadians(to.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * earthRadiusKm * Math.asin(Math.sqrt(a));
}

/**
 * Delivery charge for one order: the zone's base charge, plus its per-km charge for the distance from the store,
 * plus any approved surcharge that is active now. Returns 0 when no zone covers the pincode.
 */
export async function deliveryFeeFor(
  executor: QueryExecutor,
  input: { businessId: string; pinCode: string; customer: { latitude: number; longitude: number } | null },
): Promise<number> {
  const zone = await executor.query<{ id: string; base_minor: string; per_km_minor: string }>(
    "SELECT id, base_minor, per_km_minor FROM delivery_zones WHERE $1 = ANY(pin_codes) ORDER BY name LIMIT 1",
    [input.pinCode],
  );
  if (!zone.rowCount) return 0;
  const store = await executor.query<{ latitude: string | null; longitude: string | null }>(
    "SELECT latitude, longitude FROM businesses WHERE id = $1", [input.businessId],
  );
  const storeRow = store.rows[0];
  let km = 0;
  if (storeRow?.latitude && storeRow.longitude && input.customer) {
    km = distanceKm(
      { latitude: Number(storeRow.latitude), longitude: Number(storeRow.longitude) },
      input.customer,
    );
  }
  const surcharge = await executor.query<{ extra: string }>(
    `SELECT COALESCE(SUM((payload->>'extraMinor')::bigint), 0)::text AS extra
     FROM delivery_rate_changes
     WHERE kind = 'surcharge' AND status = 'approved' AND (zone_id IS NULL OR zone_id = $1)
       AND now() BETWEEN (payload->>'startsAt')::timestamptz AND (payload->>'endsAt')::timestamptz`,
    [zone.rows[0]!.id],
  );
  const row = zone.rows[0]!;
  return Math.round(Number(row.base_minor) + Math.ceil(km) * Number(row.per_km_minor) + Number(surcharge.rows[0]?.extra ?? 0));
}

const zoneSchema = z.object({
  name: z.string().trim().min(1).max(80),
  pinCodes: z.array(z.string().regex(/^[0-9]{6}$/)).min(1).max(500),
  baseMinor: z.number().int().min(0),
  perKmMinor: z.number().int().min(0),
}).strict();

const changeSchema = z.object({
  kind: z.enum(["zone_rate", "surcharge"]),
  zoneId: z.string().uuid().nullable().optional(),
  baseMinor: z.number().int().min(0).optional(),
  perKmMinor: z.number().int().min(0).optional(),
  extraMinor: z.number().int().min(0).optional(),
  startsAt: z.string().datetime({ offset: true }).optional(),
  endsAt: z.string().datetime({ offset: true }).optional(),
  reason: z.string().trim().max(300).nullable().optional(),
}).strict();

function requireOssStaff(user: PublicUser): void {
  if (!user.roles.some((role) => role.key === "super_admin" || role.key === "oss_employee")) {
    throw new AuthError("ACCESS_DENIED", 403, "OSS staff access is required.");
  }
}

function requireSuperAdmin(user: PublicUser): void {
  if (!user.roles.some((role) => role.key === "super_admin")) throw new AuthError("ACCESS_DENIED", 403, "Super Admin access is required.");
}

/** OSS staff set delivery zones and rates. An OSS employee's change waits for super admin approval; a super admin's applies at once. */
export function registerDeliveryPricingRoutes(app: Express, { database, authenticate }: RouteDependencies): void {
  const handle = (run: (request: Request, response: Response, user: PublicUser) => Promise<void>) =>
    async (request: Request, response: Response, next: NextFunction) => {
      try {
        await run(request, response, await authenticate(request));
      } catch (error) {
        next(error);
      }
    };

  app.get("/api/v1/admin/delivery/zones", handle(async (_request, response, user) => {
    requireOssStaff(user);
    const result = await database.query("SELECT id, name, pin_codes, base_minor, per_km_minor FROM delivery_zones ORDER BY name");
    response.json({ data: { items: result.rows } });
  }));

  app.post("/api/v1/admin/delivery/zones", handle(async (request, response, user) => {
    requireSuperAdmin(user);
    const body = zoneSchema.parse(request.body);
    const result = await database.query<{ id: string }>(
      "INSERT INTO delivery_zones (name, pin_codes, base_minor, per_km_minor) VALUES ($1, $2, $3, $4) RETURNING id",
      [body.name, body.pinCodes, body.baseMinor, body.perKmMinor],
    );
    response.status(201).json({ data: { id: result.rows[0]!.id } });
  }));

  app.get("/api/v1/admin/delivery/changes", handle(async (request, response, user) => {
    requireOssStaff(user);
    const status = typeof request.query.status === "string" ? request.query.status : "pending";
    const result = await database.query(
      `SELECT c.id, c.kind, c.zone_id, z.name AS zone_name, c.payload, c.status, c.created_at, u.full_name AS requested_by_name
       FROM delivery_rate_changes c LEFT JOIN delivery_zones z ON z.id = c.zone_id LEFT JOIN users u ON u.id = c.requested_by
       WHERE c.status = $1 ORDER BY c.created_at DESC LIMIT 200`,
      [status],
    );
    response.json({ data: { items: result.rows } });
  }));

  app.post("/api/v1/admin/delivery/changes", handle(async (request, response, user) => {
    requireOssStaff(user);
    const body = changeSchema.parse(request.body);
    if (body.kind === "zone_rate" && !body.zoneId) throw new BusinessError("VALIDATION_FAILED", 422, "A zone is required for a rate change.");
    if (body.kind === "surcharge" && (!body.extraMinor || !body.startsAt || !body.endsAt)) {
      throw new BusinessError("VALIDATION_FAILED", 422, "A surcharge needs an amount, a start and an end time.");
    }
    if (body.kind === "surcharge" && new Date(body.endsAt!) <= new Date(body.startsAt!)) {
      throw new BusinessError("VALIDATION_FAILED", 422, "A surcharge must end after it starts.");
    }
    const payload = body.kind === "zone_rate"
      ? { baseMinor: body.baseMinor ?? 0, perKmMinor: body.perKmMinor ?? 0, reason: body.reason ?? null }
      : { extraMinor: body.extraMinor, startsAt: body.startsAt, endsAt: body.endsAt, reason: body.reason ?? null };
    const isSuperAdmin = user.roles.some((role) => role.key === "super_admin");
    const status = isSuperAdmin ? "approved" : "pending";
    await database.transaction(async (executor) => {
      const inserted = await executor.query<{ id: string }>(
        `INSERT INTO delivery_rate_changes (kind, zone_id, payload, status, requested_by, decided_by, decided_at)
         VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7) RETURNING id`,
        [body.kind, body.zoneId ?? null, JSON.stringify(payload), status, user.id, isSuperAdmin ? user.id : null, isSuperAdmin ? new Date() : null],
      );
      if (isSuperAdmin && body.kind === "zone_rate") await applyZoneRate(executor, body.zoneId!, body.baseMinor ?? 0, body.perKmMinor ?? 0);
      response.status(201).json({ data: { id: inserted.rows[0]!.id, status } });
    });
  }));

  app.post("/api/v1/admin/delivery/changes/:changeId/decision", handle(async (request, response, user) => {
    requireSuperAdmin(user);
    const changeId = String(request.params.changeId);
    const body = z.object({ decision: z.enum(["approve", "reject"]) }).strict().parse(request.body);
    await database.transaction(async (executor) => {
      const change = await executor.query<{ kind: string; zone_id: string | null; payload: { baseMinor: number; perKmMinor: number }; status: string }>(
        "SELECT kind, zone_id, payload, status FROM delivery_rate_changes WHERE id = $1 FOR UPDATE", [changeId],
      );
      if (!change.rowCount) throw new BusinessError("NOT_FOUND", 404, "Change not found.");
      const row = change.rows[0]!;
      if (row.status !== "pending") throw new BusinessError("INVALID_STATE", 409, "This change has already been decided.");
      const status = body.decision === "approve" ? "approved" : "rejected";
      await executor.query(
        "UPDATE delivery_rate_changes SET status = $2, decided_by = $3, decided_at = now() WHERE id = $1",
        [changeId, status, user.id],
      );
      if (status === "approved" && row.kind === "zone_rate") {
        await applyZoneRate(executor, row.zone_id!, row.payload.baseMinor, row.payload.perKmMinor);
      }
      response.json({ data: { id: changeId, status } });
    });
  }));
}

async function applyZoneRate(executor: QueryExecutor, zoneId: string, baseMinor: number, perKmMinor: number): Promise<void> {
  await executor.query(
    "UPDATE delivery_zones SET base_minor = $2, per_km_minor = $3, updated_at = now() WHERE id = $1",
    [zoneId, baseMinor, perKmMinor],
  );
}
