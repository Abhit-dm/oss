import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Database, QueryExecutor } from "./database.js";
import type { PublicUser } from "./auth-types.js";

export class BusinessError extends Error {
  constructor(readonly code: string, readonly status: number, message: string) {
    super(message);
  }
}

export function deriveEncryptionKey(secret: string): Buffer {
  const source = Buffer.from(secret);
  if (source.length < 32) throw new BusinessError("BANK_ENCRYPTION_KEY_REQUIRED", 500, "Bank detail encryption is not configured.");
  return source.subarray(0, 32);
}

export function encryptBankValue(value: string, secret: string): string {
  const key = deriveEncryptionKey(secret);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64"), tag.toString("base64"), encrypted.toString("base64")].join(".");
}

export function decryptBankValue(value: string, secret: string): string {
  const [version, ivValue, tagValue, encryptedValue, ...rest] = value.split(".");
  if (version !== "v1" || rest.length) throw new Error("Unsupported bank value.");
  const decipher = createDecipheriv("aes-256-gcm", deriveEncryptionKey(secret), Buffer.from(ivValue!, "base64"));
  decipher.setAuthTag(Buffer.from(tagValue!, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(encryptedValue!, "base64")), decipher.final()]).toString("utf8");
}

export function normalizeSubdomain(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

// Names that belong to OSS itself. A business cannot take them, so they are never handed out.
const reservedSubdomains = new Set([
  "admin", "api", "www", "app", "mail", "ftp", "root", "support", "help", "billing", "track", "shop", "login",
  "register", "staff", "employee", "employees", "business", "dashboard", "static", "assets", "downloads", "cdn",
  "oss", "services", "marketplace", "delivery", "affiliate", "super-admin", "superadmin", "test", "demo",
]);

/** First come, first served. Reserved names and names already taken by another business are refused. */
export async function assertSubdomainAvailable(database: Database, businessId: string, subdomain: string): Promise<void> {
  if (subdomain.length < 3 || subdomain.length > 40) {
    throw new BusinessError("SUBDOMAIN_INVALID", 422, "A subdomain must be 3 to 40 letters, numbers or hyphens.");
  }
  if (reservedSubdomains.has(subdomain)) {
    throw new BusinessError("SUBDOMAIN_RESERVED", 409, "This name is reserved. Please choose another subdomain name.");
  }
  const taken = await database.query(
    "SELECT 1 FROM businesses WHERE lower(requested_subdomain) = $1 AND id <> $2",
    [subdomain, businessId],
  );
  if (taken.rowCount) {
    throw new BusinessError("SUBDOMAIN_TAKEN", 409, "This subdomain is already taken. Please choose another name.");
  }
}

export async function listCategories(database: Database) {
  const result = await database.query("SELECT id, code, name, business_kind AS \"businessKind\", active FROM business_categories WHERE active = true ORDER BY sort_order, name");
  return result.rows;
}

export async function createBusinessDraft(database: Database, ownerId: string, input: {
  name: string;
  categoryId: string;
  businessKind: "product" | "service";
  description?: string | null;
}) {
  const category = await database.query<{ id: string; business_kind: string }>(
    "SELECT id, business_kind FROM business_categories WHERE id = $1 AND active = true",
    [input.categoryId],
  );
  if (!category.rows[0] || category.rows[0].business_kind !== input.businessKind) {
    throw new BusinessError("INVALID_CATEGORY", 422, "The selected category is not available for this business type.");
  }
  const duplicate = await database.query("SELECT id FROM businesses WHERE lower(name) = lower($1) AND owner_user_id = $2",
    [input.name, ownerId]);
  if (duplicate.rowCount) throw new BusinessError("BUSINESS_CONFLICT", 409, "A business with this name already exists for this owner.");
  const result = await database.query<{ id: string }>(
    `INSERT INTO businesses (owner_user_id, category_id, business_kind, name, description, status)
     VALUES ($1,$2,$3,$4,$5,'draft') RETURNING id`,
    [ownerId, input.categoryId, input.businessKind, input.name, input.description ?? null],
  );
  await database.query("INSERT INTO business_registration_steps (business_id) VALUES ($1)", [result.rows[0]!.id]);
  await database.query(
    "INSERT INTO business_status_history (business_id, to_status, changed_by) VALUES ($1,'draft',$2)",
    [result.rows[0]!.id, ownerId],
  );
  return result.rows[0];
}

export async function updateBusinessDraft(database: Database, businessId: string, ownerId: string, input: Record<string, unknown>) {
  const owner = await database.query("SELECT id FROM businesses WHERE id = $1 AND owner_user_id = $2", [businessId, ownerId]);
  if (!owner.rowCount) throw new BusinessError("ACCESS_DENIED", 403, "You do not have access to this business registration.");
  const allowed = new Set(["description","categoryNote","establishmentDate","registrationType","gstRegistered","gstin","pan","registrationNumber","requestedSubdomain","websiteEmail","websitePhone","whatsapp","socialLinks"]);
  const columns: Record<string, string> = {
    description:"description", categoryNote:"category_note", establishmentDate:"establishment_date", registrationType:"registration_type",
    gstRegistered:"gst_registered", gstin:"gstin", pan:"pan", registrationNumber:"registration_number",
    requestedSubdomain:"requested_subdomain", websiteEmail:"website_email", websitePhone:"website_phone",
    whatsapp:"whatsapp", socialLinks:"social_links",
  };
  const fields = Object.keys(input).filter((key) => allowed.has(key));
  if (!fields.length) return;
  // An empty subdomain means "not chosen yet": it is stored as null and is not checked.
  const requested = normalizeSubdomain(String(input.requestedSubdomain ?? ""));
  if (fields.includes("requestedSubdomain") && requested) {
    await assertSubdomainAvailable(database, businessId, requested);
  }
  const values: unknown[] = [businessId];
  const sets = fields.map((field, index) => {
    values.push(field === "requestedSubdomain" ? (requested || null) : input[field]);
    return `${columns[field]} = $${index + 2}`;
  });
  await database.query(`UPDATE businesses SET ${sets.join(",")}, updated_at = now() WHERE id = $1`, values);
}

export async function getBusinessRegistration(database: Database, businessId: string, ownerId: string) {
  const result = await database.query(
    `SELECT b.*, c.name AS category_name
     FROM businesses b JOIN business_categories c ON c.id = b.category_id
     WHERE b.id = $1 AND b.owner_user_id = $2`,
    [businessId, ownerId],
  );
  if (!result.rows[0]) throw new BusinessError("NOT_FOUND", 404, "Business registration not found.");
  return result.rows[0];
}

export async function listPlans(database: Database) {
  const result = await database.query(
    `SELECT id,name,amount_minor AS amount_minor,currency,billing_cycle,gst_percent,description,features,duration_days,renewal_policy,grace_period_days,status
     FROM subscription_plans WHERE status='active' ORDER BY created_at`,
  );
  return result.rows;
}
