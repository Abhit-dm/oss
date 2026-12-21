import type { Express, Request } from "express";
import { z } from "zod";
import type { Database, QueryExecutor } from "./database.js";
import type { PublicUser } from "./auth-types.js";
import { AuthError } from "./auth-service.js";
import { BusinessError } from "./business-service.js";
import { planRouteStops, type Point } from "./route-grouping.js";

const TERMINAL_ASSIGNMENT_STATUSES = ["delivered", "failed", "cancelled", "returned"] as const;

const pinCodePattern = /^[0-9]{6}$/;

type RouteDependencies = {
  database: Database;
  authenticate: (request: Request) => Promise<PublicUser>;
};

export async function assertPinCodeServiceable(
  executor: QueryExecutor,
  businessId: string,
  pinCode: string,
): Promise<void> {
  const result = await executor.query(
    "SELECT 1 FROM business_delivery_pincodes WHERE business_id = $1 AND pin_code = $2 AND active = true",
    [businessId, pinCode],
  );
  if (!result.rowCount) {
    throw new BusinessError("NOT_SERVICEABLE", 422, "This business does not deliver to the selected pincode.");
  }
}

/**
 * Adds an order to the business's open route for the delivery pincode, creating the
 * route when none is open. Called inside the checkout transaction so an order can never
 * exist without a delivery stop.
 */
export async function addOrderToRoute(
  executor: QueryExecutor,
  input: {
    businessId: string;
    orderId: string;
    pinCode: string;
    pickupAddress: string | null;
    deliveryAddress: string;
    codMinor: number;
    pickup: Point | null;
    drop: Point | null;
  },
): Promise<string> {
  const open = await executor.query<{ id: string }>(
    `SELECT id FROM delivery_routes
     WHERE business_id = $1 AND pin_code = $2 AND status = 'open'
     ORDER BY created_at LIMIT 1 FOR UPDATE`,
    [input.businessId, input.pinCode],
  );
  let routeId = open.rows[0]?.id;
  if (!routeId) {
    const created = await executor.query<{ id: string }>(
      "INSERT INTO delivery_routes (business_id, pin_code) VALUES ($1, $2) RETURNING id",
      [input.businessId, input.pinCode],
    );
    routeId = created.rows[0]!.id;
  }
  await executor.query(
    `INSERT INTO delivery_assignments
       (business_id, order_id, route_id, status, pickup_address, delivery_address, cod_amount_minor,
        pickup_latitude, pickup_longitude, delivery_latitude, delivery_longitude)
     VALUES ($1, $2, $3, 'assigned', $4, $5, $6, $7, $8, $9, $10)`,
    [input.businessId, input.orderId, routeId, input.pickupAddress, input.deliveryAddress, input.codMinor,
      input.pickup?.latitude ?? null, input.pickup?.longitude ?? null, input.drop?.latitude ?? null, input.drop?.longitude ?? null],
  );
  return routeId;
}

/**
 * Sets the agent back to online once none of their assignments are still in progress.
 * Keeps an agent busy for the whole of a claimed route, not just one stop.
 */
export async function releaseAgentIfIdle(executor: QueryExecutor, profileId: string): Promise<void> {
  await executor.query(
    `UPDATE delivery_profiles SET availability_status = 'online', updated_at = now()
     WHERE id = $1 AND NOT EXISTS (
       SELECT 1 FROM delivery_assignments
       WHERE delivery_profile_id = $1 AND status NOT IN ('delivered', 'failed', 'cancelled', 'returned')
     )`,
    [profileId],
  );
}

/** Closes a claimed route once every stop on it has reached a terminal status. */
export async function completeRouteIfDone(executor: QueryExecutor, routeId: string): Promise<void> {
  await executor.query(
    `UPDATE delivery_routes SET status = 'completed', completed_at = now()
     WHERE id = $1 AND status = 'claimed' AND NOT EXISTS (
       SELECT 1 FROM delivery_assignments
       WHERE route_id = $1 AND status NOT IN ('delivered', 'failed', 'cancelled', 'returned')
     )`,
    [routeId],
  );
}

export function isTerminalAssignmentStatus(status: string): boolean {
  return (TERMINAL_ASSIGNMENT_STATUSES as readonly string[]).includes(status);
}

function requireRole(user: PublicUser, roleKeys: readonly string[]): void {
  if (!user.roles.some((role) => roleKeys.includes(role.key))) {
    throw new AuthError("ACCESS_DENIED", 403, "You do not have access to this resource.");
  }
}

async function requireBusinessOwnership(
  database: Database,
  user: PublicUser,
  businessId: string,
): Promise<void> {
  if (user.roles.some((role) => role.key === "super_admin")) return;
  const owner = await database.query<{ owner_user_id: string }>(
    "SELECT owner_user_id FROM businesses WHERE id = $1",
    [businessId],
  );
  if (!owner.rowCount || owner.rows[0]!.owner_user_id !== user.id) {
    throw new AuthError("ACCESS_DENIED", 403, "You do not have access to this business.");
  }
}

async function approvedAgentProfile(database: Database, user: PublicUser) {
  requireRole(user, ["delivery_boy"]);
  const profile = await database.query<{ id: string; approval_status: string; availability_status: string }>(
    "SELECT id, approval_status, availability_status FROM delivery_profiles WHERE user_id = $1",
    [user.id],
  );
  if (!profile.rowCount) throw new BusinessError("PROFILE_REQUIRED", 404, "Delivery profile not found.");
  if (profile.rows[0]!.approval_status !== "approved") {
    throw new BusinessError("NOT_APPROVED", 403, "Delivery profile is not approved.");
  }
  return profile.rows[0]!;
}

const pincodeListSchema = z.object({
  pinCodes: z.array(z.string().regex(pinCodePattern, "Pincode must be 6 digits.")).max(500),
}).strict();

const approvalSchema = z.object({
  status: z.enum(["approved", "rejected", "suspended"]),
  reason: z.string().max(1000).nullable().optional(),
}).strict();

export function registerDeliveryRoutingRoutes(app: Express, { database, authenticate }: RouteDependencies): void {
  app.get("/api/v1/businesses/:businessId/delivery-pincodes", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      await requireBusinessOwnership(database, user, request.params.businessId!);
      const result = await database.query<{ pin_code: string; active: boolean }>(
        "SELECT pin_code, active FROM business_delivery_pincodes WHERE business_id = $1 ORDER BY pin_code",
        [request.params.businessId],
      );
      response.json({ data: result.rows.map((row) => ({ pinCode: row.pin_code, active: row.active })) });
    } catch (error) {
      next(error);
    }
  });

  app.put("/api/v1/businesses/:businessId/delivery-pincodes", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      await requireBusinessOwnership(database, user, request.params.businessId!);
      const body = pincodeListSchema.parse(request.body);
      const pinCodes = [...new Set(body.pinCodes)];
      await database.transaction(async (executor) => {
        await executor.query("DELETE FROM business_delivery_pincodes WHERE business_id = $1", [request.params.businessId]);
        for (const pinCode of pinCodes) {
          await executor.query(
            "INSERT INTO business_delivery_pincodes (business_id, pin_code) VALUES ($1, $2)",
            [request.params.businessId, pinCode],
          );
        }
      });
      response.json({ data: pinCodes.map((pinCode) => ({ pinCode, active: true })) });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/v1/delivery/profile", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      requireRole(user, ["delivery_boy"]);
      const result = await database.query<{ full_name: string; approval_status: string; availability_status: string; vehicle_type: string | null }>(
        "SELECT full_name, approval_status, availability_status, vehicle_type FROM delivery_profiles WHERE user_id = $1",
        [user.id],
      );
      if (!result.rowCount) throw new BusinessError("PROFILE_REQUIRED", 404, "Delivery profile not found.");
      const profile = result.rows[0]!;
      response.json({
        data: {
          fullName: profile.full_name,
          approvalStatus: profile.approval_status,
          availability: profile.availability_status,
          vehicleType: profile.vehicle_type,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/v1/delivery/routes/available", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      await approvedAgentProfile(database, user);
      const result = await database.query<{
        id: string;
        business_name: string;
        pin_code: string;
        stop_count: number;
        cod_total_minor: string;
        created_at: string;
      }>(
        `SELECT r.id, b.name AS business_name, r.pin_code, r.created_at,
                COUNT(a.id)::int AS stop_count,
                COALESCE(SUM(a.cod_amount_minor), 0)::text AS cod_total_minor
         FROM delivery_routes r
         JOIN businesses b ON b.id = r.business_id
         LEFT JOIN delivery_assignments a ON a.route_id = r.id
         WHERE r.status = 'open'
         GROUP BY r.id, b.name
         ORDER BY r.created_at
         LIMIT 100`,
      );
      response.json({
        data: result.rows.map((row) => ({
          id: row.id,
          businessName: row.business_name,
          pinCode: row.pin_code,
          stopCount: row.stop_count,
          codTotalMinor: Number(row.cod_total_minor),
          createdAt: row.created_at,
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/v1/delivery/routes/:routeId/claim", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      const profile = await approvedAgentProfile(database, user);
      if (profile.availability_status === "offline") {
        throw new BusinessError("OFFLINE", 409, "Set availability online before claiming a route.");
      }
      await database.transaction(async (executor) => {
        const activeRoute = await executor.query(
          "SELECT 1 FROM delivery_routes WHERE delivery_profile_id = $1 AND status = 'claimed'",
          [profile.id],
        );
        if (activeRoute.rowCount) {
          throw new BusinessError("ROUTE_IN_PROGRESS", 409, "Finish your current route before claiming another.");
        }
        const claimed = await executor.query(
          `UPDATE delivery_routes SET status = 'claimed', delivery_profile_id = $2, claimed_at = now()
           WHERE id = $1 AND status = 'open'`,
          [request.params.routeId, profile.id],
        );
        if (!claimed.rowCount) {
          throw new BusinessError("ROUTE_NOT_AVAILABLE", 409, "This route is no longer available.");
        }
        await executor.query(
          `INSERT INTO delivery_status_history (assignment_id, from_status, to_status, changed_by, note)
           SELECT id, 'assigned', 'accepted', $2, 'Route claimed' FROM delivery_assignments
           WHERE route_id = $1 AND status = 'assigned'`,
          [request.params.routeId, user.id],
        );
        await executor.query(
          `UPDATE delivery_assignments SET status = 'accepted', delivery_profile_id = $2,
             accepted_at = now(), updated_at = now()
           WHERE route_id = $1 AND status = 'assigned'`,
          [request.params.routeId, profile.id],
        );
        await executor.query(
          "UPDATE delivery_profiles SET availability_status = 'busy', updated_at = now() WHERE id = $1",
          [profile.id],
        );
      });
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/v1/delivery/routes/mine", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      const profile = await approvedAgentProfile(database, user);
      const routes = await database.query<{ id: string; pin_code: string; status: string; business_name: string }>(
        `SELECT r.id, r.pin_code, r.status, b.name AS business_name
         FROM delivery_routes r JOIN businesses b ON b.id = r.business_id
         WHERE r.delivery_profile_id = $1 AND r.status = 'claimed'`,
        [profile.id],
      );
      const stops = await database.query<{
        id: string; route_id: string; status: string; delivery_address: string;
        pickup_address: string | null; cod_amount_minor: string; order_id: string | null;
        pickup_latitude: string | null; pickup_longitude: string | null;
        delivery_latitude: string | null; delivery_longitude: string | null;
      }>(
        `SELECT id, route_id, status, delivery_address, pickup_address, cod_amount_minor::text, order_id,
                pickup_latitude::text, pickup_longitude::text, delivery_latitude::text, delivery_longitude::text
         FROM delivery_assignments WHERE delivery_profile_id = $1 AND route_id IS NOT NULL
         ORDER BY created_at`,
        [profile.id],
      );
      const toPoint = (latitude: string | null, longitude: string | null): Point | null =>
        latitude === null || longitude === null ? null : { latitude: Number(latitude), longitude: Number(longitude) };
      response.json({
        data: routes.rows.map((route) => {
          const routeStops = stops.rows.filter((stop) => stop.route_id === route.id);
          // Every stop on a route shares the store, so the first stop's pickup point is the store.
          const pickup = routeStops[0] ? toPoint(routeStops[0].pickup_latitude, routeStops[0].pickup_longitude) : null;
          const planned = planRouteStops(routeStops.map((stop) => toPoint(stop.delivery_latitude, stop.delivery_longitude)), pickup);
          return {
            id: route.id,
            pinCode: route.pin_code,
            status: route.status,
            businessName: route.business_name,
            pickup,
            stops: planned.map((plan) => {
              const stop = routeStops[plan.index]!;
              const drop = toPoint(stop.delivery_latitude, stop.delivery_longitude);
              return {
                id: stop.id,
                status: stop.status,
                pickupAddress: stop.pickup_address,
                deliveryAddress: stop.delivery_address,
                codAmountMinor: Number(stop.cod_amount_minor),
                orderId: stop.order_id,
                sequence: plan.sequence,
                groupLabel: plan.groupLabel,
                latitude: drop?.latitude ?? null,
                longitude: drop?.longitude ?? null,
              };
            }),
          };
        }),
      });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/v1/admin/delivery-profiles", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      requireRole(user, ["super_admin", "oss_employee"]);
      const status = typeof request.query.status === "string" ? request.query.status : "pending";
      if (!["pending", "approved", "rejected", "suspended"].includes(status)) {
        throw new BusinessError("VALIDATION_FAILED", 422, "Unknown approval status filter.");
      }
      const result = await database.query<{ id: string; user_id: string; full_name: string; phone: string | null; vehicle_type: string | null; approval_status: string; created_at: string }>(
        `SELECT id, user_id, full_name, phone, vehicle_type, approval_status, created_at
         FROM delivery_profiles WHERE approval_status = $1 ORDER BY created_at LIMIT 200`,
        [status],
      );
      response.json({ data: result.rows });
    } catch (error) {
      next(error);
    }
  });

  app.patch("/api/v1/admin/delivery-profiles/:profileId/approval", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      requireRole(user, ["super_admin", "oss_employee"]);
      const body = approvalSchema.parse(request.body);
      const updated = await database.query(
        "UPDATE delivery_profiles SET approval_status = $2, updated_at = now() WHERE id = $1",
        [request.params.profileId, body.status],
      );
      if (!updated.rowCount) throw new BusinessError("NOT_FOUND", 404, "Delivery profile not found.");
      await database.query(
        "INSERT INTO audit_events (actor_user_id, action, metadata) VALUES ($1, 'delivery_profile.approval', $2::jsonb)",
        [user.id, JSON.stringify({ profileId: request.params.profileId, status: body.status, reason: body.reason ?? null })],
      );
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });
}
