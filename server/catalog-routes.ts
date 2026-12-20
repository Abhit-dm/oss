import type { Express, NextFunction, Request, Response } from "express";
import multer from "multer";
import { z } from "zod";
import type { Database, QueryExecutor } from "./database.js";
import type { PublicUser } from "./auth-types.js";
import { AuthError } from "./auth-service.js";
import { BusinessError } from "./business-service.js";

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_IMAGES_PER_PRODUCT = 6;

type RouteDependencies = {
  database: Database;
  authenticate: (request: Request) => Promise<PublicUser>;
};

const imageUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES, files: 1 } });

const variantSchema = z.object({
  name: z.string().min(1).max(120),
  sku: z.string().max(60).nullable().optional(),
  priceMinor: z.number().int().min(0).nullable().optional(),
  stockQuantity: z.number().int().min(0).max(100000),
}).strict();

const variantUpdateSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  sku: z.string().max(60).nullable().optional(),
  priceMinor: z.number().int().min(0).nullable().optional(),
  stockQuantity: z.number().int().min(0).max(100000).optional(),
  active: z.boolean().optional(),
}).strict();

// Checked by file signature, not by the name or type the browser sends.
export function detectImageType(buffer: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buffer.length > 12 && buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return null;
}

function requireBusinessOwner(user: PublicUser): void {
  if (!user.roles.some((role) => role.key === "business_owner" || role.key === "super_admin")) {
    throw new AuthError("ACCESS_DENIED", 403, "A business owner account is required.");
  }
}

async function assertOwnsProduct(executor: QueryExecutor, userId: string, businessId: string, productId: string): Promise<void> {
  const owned = await executor.query(
    "SELECT p.id FROM products p JOIN businesses b ON b.id = p.business_id WHERE p.id = $1 AND p.business_id = $2 AND b.owner_user_id = $3",
    [productId, businessId, userId],
  );
  if (!owned.rowCount) throw new BusinessError("ACCESS_DENIED", 403, "You do not own this product.");
}

function uploadImage(request: Request, response: Response, next: NextFunction): void {
  imageUpload.single("image")(request, response, (error: unknown) => {
    if (error) {
      next(new BusinessError("VALIDATION_FAILED", 422, "Upload a JPEG, PNG or WebP image under 2 MB."));
      return;
    }
    next();
  });
}

// Business owners manage variants, photos and the public product media. Customers see photos on the storefront.
export function registerCatalogRoutes(app: Express, { database, authenticate }: RouteDependencies): void {
  app.get("/api/v1/businesses/:businessId/products/:productId/variants", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      requireBusinessOwner(user);
      await assertOwnsProduct(database, user.id, request.params.businessId!, request.params.productId!);
      const result = await database.query(
        `SELECT id, name, sku, attributes, price_minor, stock_quantity, active FROM product_variants
         WHERE product_id = $1 ORDER BY created_at`,
        [request.params.productId],
      );
      response.json({ data: { items: result.rows } });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/v1/businesses/:businessId/products/:productId/variants", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      requireBusinessOwner(user);
      const body = variantSchema.parse(request.body);
      await assertOwnsProduct(database, user.id, request.params.businessId!, request.params.productId!);
      const sku = body.sku?.trim() || null;
      if (sku) {
        const taken = await database.query("SELECT 1 FROM product_variants WHERE product_id = $1 AND sku = $2", [request.params.productId, sku]);
        if (taken.rowCount) throw new BusinessError("CONFLICT", 409, "Another variant of this product already uses that SKU.");
      }
      const inserted = await database.query<{ id: string }>(
        `INSERT INTO product_variants (product_id, sku, name, price_minor, stock_quantity)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [request.params.productId, sku, body.name.trim(), body.priceMinor ?? null, body.stockQuantity],
      );
      response.status(201).json({ data: { id: inserted.rows[0]!.id } });
    } catch (error) {
      next(error);
    }
  });

  app.patch("/api/v1/businesses/:businessId/products/:productId/variants/:variantId", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      requireBusinessOwner(user);
      const body = variantUpdateSchema.parse(request.body);
      await assertOwnsProduct(database, user.id, request.params.businessId!, request.params.productId!);
      const columns: Record<string, string> = {
        name: "name",
        sku: "sku",
        priceMinor: "price_minor",
        stockQuantity: "stock_quantity",
        active: "active",
      };
      const fields = Object.keys(body).filter((key) => key in columns);
      if (!fields.length) throw new BusinessError("VALIDATION_FAILED", 422, "No variant fields were supplied.");
      const values: unknown[] = [request.params.variantId, request.params.productId];
      const sets = fields.map((field) => {
        values.push((body as Record<string, unknown>)[field]);
        return `${columns[field]} = $${values.length}`;
      });
      const updated = await database.query(
        `UPDATE product_variants SET ${sets.join(", ")} WHERE id = $1 AND product_id = $2`,
        values,
      );
      if (!updated.rowCount) throw new BusinessError("NOT_FOUND", 404, "Variant not found.");
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/v1/businesses/:businessId/products/:productId/images", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      requireBusinessOwner(user);
      await assertOwnsProduct(database, user.id, request.params.businessId!, request.params.productId!);
      const result = await database.query(
        "SELECT id, sort_order FROM product_images WHERE product_id = $1 AND content IS NOT NULL ORDER BY sort_order, created_at",
        [request.params.productId],
      );
      response.json({ data: { items: result.rows } });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/v1/businesses/:businessId/products/:productId/images", uploadImage, async (request, response, next) => {
    try {
      const user = await authenticate(request);
      requireBusinessOwner(user);
      await assertOwnsProduct(database, user.id, request.params.businessId!, request.params.productId!);
      const file = request.file;
      if (!file) throw new BusinessError("VALIDATION_FAILED", 422, "Choose an image to upload.");
      const mimeType = detectImageType(file.buffer);
      if (!mimeType) throw new BusinessError("VALIDATION_FAILED", 422, "Upload a JPEG, PNG or WebP image under 2 MB.");
      const count = await database.query<{ total: number }>(
        "SELECT COUNT(*)::int AS total FROM product_images WHERE product_id = $1 AND content IS NOT NULL",
        [request.params.productId],
      );
      if ((count.rows[0]?.total ?? 0) >= MAX_IMAGES_PER_PRODUCT) {
        throw new BusinessError("VALIDATION_FAILED", 422, `Up to ${MAX_IMAGES_PER_PRODUCT} photos per product.`);
      }
      const inserted = await database.query<{ id: string }>(
        `INSERT INTO product_images (product_id, storage_path, alt_text, sort_order, content, mime_type)
         VALUES ($1, 'database', NULL, $2, $3, $4) RETURNING id`,
        [request.params.productId, count.rows[0]?.total ?? 0, file.buffer, mimeType],
      );
      response.status(201).json({ data: { id: inserted.rows[0]!.id } });
    } catch (error) {
      next(error);
    }
  });

  app.delete("/api/v1/businesses/:businessId/products/:productId/images/:imageId", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      requireBusinessOwner(user);
      await assertOwnsProduct(database, user.id, request.params.businessId!, request.params.productId!);
      const deleted = await database.query(
        "DELETE FROM product_images WHERE id = $1 AND product_id = $2",
        [request.params.imageId, request.params.productId],
      );
      if (!deleted.rowCount) throw new BusinessError("NOT_FOUND", 404, "Photo not found.");
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  // Public: product photos are shown on the storefront and never need a sign-in.
  // Shoppers pick a variant before adding to cart, so only active variants are returned.
  app.get("/api/v1/products/:productId/variants", async (request, response, next) => {
    try {
      const result = await database.query(
        "SELECT id, name, sku, attributes, price_minor, stock_quantity, active FROM product_variants WHERE product_id = $1 AND active = true ORDER BY name",
        [request.params.productId],
      );
      response.json({ data: { items: result.rows } });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/v1/product-images/:imageId", async (request, response, next) => {
    try {
      const result = await database.query<{ content: Buffer; mime_type: string }>(
        "SELECT content, mime_type FROM product_images WHERE id = $1 AND content IS NOT NULL",
        [request.params.imageId],
      );
      const image = result.rows[0];
      if (!image) {
        response.status(404).json({ type: "about:blank", title: "Not found", status: 404, code: "NOT_FOUND", detail: "Photo not found." });
        return;
      }
      response.setHeader("Content-Type", image.mime_type);
      response.setHeader("Cache-Control", "public, max-age=3600");
      response.send(image.content);
    } catch (error) {
      next(error);
    }
  });

  // The latest location of the delivery that carries this order. Drivers are shown by first name only.
  app.get("/api/v1/orders/:orderId/tracking", async (request, response, next) => {
    try {
      const user = await authenticate(request);
      const order = await database.query<{ id: string; order_number: string; status: string; customer_id: string; owner_user_id: string }>(
        `SELECT o.id, o.order_number, o.status, o.customer_id, b.owner_user_id
         FROM orders o JOIN businesses b ON b.id = o.business_id WHERE o.id = $1`,
        [request.params.orderId],
      );
      const row = order.rows[0];
      const allowed = row && (row.customer_id === user.id || row.owner_user_id === user.id || user.roles.some((role) => role.key === "super_admin"));
      if (!row || !allowed) throw new BusinessError("NOT_FOUND", 404, "Order not found.");
      const delivery = await database.query<{ id: string; status: string; full_name: string }>(
        `SELECT da.id, da.status, dp.full_name FROM delivery_assignments da
         LEFT JOIN delivery_profiles dp ON dp.id = da.delivery_profile_id
         WHERE da.order_id = $1 ORDER BY da.created_at DESC LIMIT 1`,
        [row.id],
      );
      const assignment = delivery.rows[0];
      const location = assignment
        ? await database.query<{ latitude: string; longitude: string; captured_at: string }>(
          "SELECT latitude, longitude, captured_at FROM delivery_location_updates WHERE assignment_id = $1 ORDER BY captured_at DESC LIMIT 1",
          [assignment.id],
        )
        : null;
      const point = location?.rows[0];
      response.json({
        data: {
          orderNumber: row.order_number,
          orderStatus: row.status,
          deliveryStatus: assignment?.status ?? null,
          driverFirstName: assignment?.full_name?.split(" ")[0] ?? null,
          location: point
            ? { latitude: Number(point.latitude), longitude: Number(point.longitude), capturedAt: point.captured_at }
            : null,
        },
      });
    } catch (error) {
      next(error);
    }
  });
}
