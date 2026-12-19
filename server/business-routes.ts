import type { Express, Request } from "express";
import type { Database } from "./database.js";
import type { PublicUser } from "./auth-types.js";
import { AuthError } from "./auth-service.js";

type BusinessDependencies = {
  database: Database;
  authenticate: (request: Request) => Promise<PublicUser>;
};

function requireBusinessOwner(user: PublicUser): void {
  if (!user.roles.some((role) => role.key === "business_owner" || role.key === "super_admin")) {
    throw new AuthError("ACCESS_DENIED", 403, "A business owner account is required.");
  }
}

export function registerBusinessRoutes(app: Express, { database, authenticate }: BusinessDependencies): void {
  app.get("/api/v1/business/registrations", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      requireBusinessOwner(user);
      const result = await database.query<{
        id: string; name: string; status: string; business_kind: string; requested_subdomain: string | null; created_at: string;
        latitude: string | null; longitude: string | null;
      }>(
        `SELECT id, name, status, business_kind, requested_subdomain, created_at, latitude, longitude
         FROM businesses
         WHERE owner_user_id = $1
         ORDER BY created_at DESC`,
        [user.id],
      );
      response.json({
        data: result.rows.map((row) => ({
          id: row.id,
          name: row.name,
          status: row.status,
          businessKind: row.business_kind,
          requestedSubdomain: row.requested_subdomain,
          latitude: row.latitude === null ? null : Number(row.latitude),
          longitude: row.longitude === null ? null : Number(row.longitude),
          createdAt: row.created_at,
        })),
      });
    } catch (error) {
      next(error);
    }
  });
}
