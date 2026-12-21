import type { Express, NextFunction, Request, Response } from "express";
import { z } from "zod";
import type { Database } from "./database.js";
import type { PublicUser } from "./auth-types.js";
import { AuthError } from "./auth-service.js";
import { BusinessError } from "./business-service.js";
import multer from "multer";
import { detectImageType } from "./catalog-routes.js";

type SiteDependencies = {
  database: Database;
  authenticate: (request: Request) => Promise<PublicUser>;
};

const subdomainPattern = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const logoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_LOGO_BYTES, files: 1 } });
const acceptLogo = (request: Request, response: Response, next: NextFunction) => {
  logoUpload.single("logo")(request, response, (error: unknown) => {
    if (error) {
      next(new BusinessError("VALIDATION_FAILED", 422, "Upload a JPEG, PNG or WebP image under 2 MB."));
      return;
    }
    next();
  });
};

const locationSchema = z.object({
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
}).strict();

function isOwnerOrSuperAdmin(user: PublicUser, ownerId: string): boolean {
  return user.id === ownerId || user.roles.some((role) => role.key === "super_admin");
}

/** Public website data for a live business subdomain. Only published sites of active businesses are visible. */
export function registerSiteRoutes(app: Express, { database, authenticate }: SiteDependencies): void {
  /** Owner's website logo: shown on the storefront once the site is published. Choose a template first. */
  app.put("/api/v1/businesses/:businessId/website/logo", acceptLogo, async (request, response, next) => {
    try {
      const user = await authenticate(request);
      const owner = await database.query<{ owner_user_id: string }>("SELECT owner_user_id FROM businesses WHERE id = $1::uuid", [request.params.businessId]);
      if (!owner.rowCount) throw new AuthError("NOT_FOUND", 404, "Business not found.");
      if (!isOwnerOrSuperAdmin(user, owner.rows[0]!.owner_user_id)) throw new AuthError("ACCESS_DENIED", 403, "You do not own this business.");
      const file = request.file;
      if (!file) throw new BusinessError("VALIDATION_FAILED", 422, "Choose an image to upload.");
      const mimeType = detectImageType(file.buffer);
      if (!mimeType) throw new BusinessError("VALIDATION_FAILED", 422, "Upload a JPEG, PNG or WebP image under 2 MB.");
      const result = await database.query(
        "UPDATE websites SET logo_content = $2, logo_mime_type = $3, updated_at = now() WHERE business_id = $1::uuid",
        [request.params.businessId, file.buffer, mimeType],
      );
      if (!result.rowCount) throw new BusinessError("CONFLICT", 409, "Choose a website template before adding a logo.");
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.delete("/api/v1/businesses/:businessId/website/logo", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      const owner = await database.query<{ owner_user_id: string }>("SELECT owner_user_id FROM businesses WHERE id = $1::uuid", [request.params.businessId]);
      if (!owner.rowCount) throw new AuthError("NOT_FOUND", 404, "Business not found.");
      if (!isOwnerOrSuperAdmin(user, owner.rows[0]!.owner_user_id)) throw new AuthError("ACCESS_DENIED", 403, "You do not own this business.");
      await database.query("UPDATE websites SET logo_content = NULL, logo_mime_type = NULL, updated_at = now() WHERE business_id = $1::uuid", [request.params.businessId]);
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/v1/businesses/:businessId/website/logo", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      const owner = await database.query<{ owner_user_id: string }>("SELECT owner_user_id FROM businesses WHERE id = $1::uuid", [request.params.businessId]);
      if (!owner.rowCount) throw new AuthError("NOT_FOUND", 404, "Business not found.");
      if (!isOwnerOrSuperAdmin(user, owner.rows[0]!.owner_user_id)) throw new AuthError("ACCESS_DENIED", 403, "You do not own this business.");
      const result = await database.query<{ logo_content: Buffer; logo_mime_type: string }>(
        "SELECT logo_content, logo_mime_type FROM websites WHERE business_id = $1::uuid AND logo_content IS NOT NULL",
        [request.params.businessId],
      );
      if (!result.rowCount) {
        response.status(404).json({ type: "about:blank", title: "Not found", status: 404, code: "NOT_FOUND", detail: "No logo yet." });
        return;
      }
      response.setHeader("Content-Type", result.rows[0]!.logo_mime_type);
      response.setHeader("Cache-Control", "private, no-cache");
      response.send(result.rows[0]!.logo_content);
    } catch (error) {
      next(error);
    }
  });

  /** The published logo of a live storefront. */
  app.get("/api/v1/public/sites/:subdomain/logo", async (request, response, next) => {
    try {
      const subdomain = request.params.subdomain.toLowerCase();
      const result = subdomainPattern.test(subdomain) ? await database.query<{ logo_content: Buffer; logo_mime_type: string }>(
        `SELECT w.logo_content, w.logo_mime_type FROM businesses b JOIN websites w ON w.business_id = b.id
         WHERE b.requested_subdomain = $1 AND b.status = 'active' AND w.status = 'published' AND w.logo_content IS NOT NULL`,
        [subdomain],
      ) : null;
      if (!result?.rowCount) {
        response.status(404).json({ type: "about:blank", title: "Not found", status: 404, code: "NOT_FOUND", detail: "No logo." });
        return;
      }
      response.setHeader("Content-Type", result.rows[0]!.logo_mime_type);
      response.setHeader("Cache-Control", "public, max-age=3600");
      response.send(result.rows[0]!.logo_content);
    } catch (error) {
      next(error);
    }
  });

  app.put("/api/v1/businesses/:businessId/location", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      const body = locationSchema.parse(request.body);
      const owner = await database.query<{ owner_user_id: string }>(
        "SELECT owner_user_id FROM businesses WHERE id = $1::uuid",
        [request.params.businessId],
      );
      if (!owner.rowCount) throw new AuthError("NOT_FOUND", 404, "Business not found.");
      if (!isOwnerOrSuperAdmin(user, owner.rows[0]!.owner_user_id)) {
        throw new AuthError("ACCESS_DENIED", 403, "You do not own this business.");
      }
      await database.query(
        "UPDATE businesses SET latitude = $2, longitude = $3, updated_at = now() WHERE id = $1::uuid",
        [request.params.businessId, body.latitude, body.longitude],
      );
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/v1/public/sites/:subdomain", async (request, response, next) => {
    try {
      const subdomain = request.params.subdomain.toLowerCase();
      const site = subdomainPattern.test(subdomain) ? await database.query<{
        id: string; name: string; business_kind: string; description: string | null; latitude: string | null;
        longitude: string | null; template_id: string; published_configuration: Record<string, unknown> | null;
        layout: string; accent: string; has_logo: boolean;
      }>(
        `SELECT b.id, b.name, b.business_kind, b.description, b.latitude, b.longitude,
                w.template_id, w.published_configuration, t.layout, t.accent, (w.logo_content IS NOT NULL) AS has_logo
         FROM businesses b JOIN websites w ON w.business_id = b.id JOIN website_templates t ON t.id = w.template_id
         WHERE b.requested_subdomain = $1 AND b.status = 'active' AND w.status = 'published'
           AND (SELECT s.status FROM subscriptions s WHERE s.business_id = b.id ORDER BY s.created_at DESC LIMIT 1) IN ('active', 'grace')
           AND (SELECT COALESCE(s.expires_at, now()) + make_interval(days => COALESCE(p.grace_period_days, 0))
                  FROM subscriptions s JOIN subscription_plans p ON p.id = s.plan_id
                 WHERE s.business_id = b.id ORDER BY s.created_at DESC LIMIT 1) > now()`,
        [subdomain],
      ) : null;
      const row = site?.rows[0];
      if (!row) {
        response.status(404).json({ type: "about:blank", title: "Site not found", status: 404, code: "NOT_FOUND", detail: "This website is not published." });
        return;
      }
      const products = row.business_kind === "product"
        ? await database.query(
            `SELECT id, name, description, regular_price_minor, sale_price_minor, tax_percent, stock_quantity,
                    (SELECT pi.id FROM product_images pi WHERE pi.product_id = products.id AND pi.content IS NOT NULL
                      ORDER BY pi.sort_order, pi.created_at LIMIT 1) AS image_id
             FROM products WHERE business_id = $1 AND status = 'active' ORDER BY featured DESC, name LIMIT 60`,
            [row.id],
          )
        : { rows: [] };
      const services = row.business_kind === "service"
        ? await database.query(
            `SELECT id, name, description, pricing_type, regular_price_minor, sale_price_minor, duration_minutes, location
             FROM services WHERE business_id = $1 AND status = 'active' ORDER BY name LIMIT 60`,
            [row.id],
          )
        : { rows: [] };
      response.json({
        data: {
          subdomain,
          businessId: row.id,
          name: row.name,
          description: row.description,
          businessKind: row.business_kind,
          templateId: row.template_id,
          templateLayout: row.layout,
          accent: row.accent,
          logoUrl: row.has_logo ? `/api/v1/public/sites/${subdomain}/logo` : null,
          content: row.published_configuration ?? {},
          location: row.latitude === null || row.longitude === null
            ? null
            : { latitude: Number(row.latitude), longitude: Number(row.longitude) },
          products: products.rows,
          services: services.rows,
        },
      });
    } catch (error) {
      next(error);
    }
  });
}
