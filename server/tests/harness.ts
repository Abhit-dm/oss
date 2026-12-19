import { readFile } from "node:fs/promises";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import type { QueryResult } from "pg";
import { loadConfig } from "../config.js";
import type { Database, QueryExecutor } from "../database.js";
import { AuthService, hashOpaqueToken } from "../auth-service.js";
import { PostgresAuthRepository } from "../postgres-auth-repository.js";

class PGliteDatabase implements Database {
  constructor(private readonly client: PGlite | Transaction) {}

  async query<T extends object = Record<string, unknown>>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<T>> {
    const result = await this.client.query<T>(text, values);
    return {
      rows: result.rows,
      rowCount: result.rows.length > 0 ? result.rows.length : (result.affectedRows ?? 0),
      command: "",
      oid: 0,
      fields: result.fields as QueryResult<T>["fields"],
    };
  }

  async transaction<T>(operation: (executor: QueryExecutor) => Promise<T>): Promise<T> {
    if (!(this.client instanceof PGlite)) {
      throw new Error("Nested PGlite transactions are not supported by this test adapter.");
    }
    return this.client.transaction((transaction) => operation(new PGliteDatabase(transaction)));
  }

  async close(): Promise<void> {
    if (this.client instanceof PGlite) await this.client.close();
  }
}

export async function createHarness() {
  const client = new PGlite();
  const database = new PGliteDatabase(client);
  const migration = await readFile(new URL("../migrations/0001_authentication.sql", import.meta.url), "utf8");
  const businessMigration = await readFile(new URL("../migrations/0002_business_registration.sql", import.meta.url), "utf8");
  const subdomainMigration = await readFile(new URL("../migrations/0004_subdomain_foundation.sql", import.meta.url), "utf8");
  const websiteMigration = await readFile(new URL("../migrations/0005_website_builder.sql", import.meta.url), "utf8");
  const ecommerceMigration = await readFile(new URL("../migrations/0006_ecommerce.sql", import.meta.url), "utf8");
  const accountingMigration = await readFile(new URL("../migrations/0007_accounting.sql", import.meta.url), "utf8");
  const serviceMigration = await readFile(new URL("../migrations/0008_service_booking.sql", import.meta.url), "utf8");
  const busMigration = await readFile(new URL("../migrations/0009_bus_transport.sql", import.meta.url), "utf8");
  const hotelMigration = await readFile(new URL("../migrations/0010_hotel_booking.sql", import.meta.url), "utf8");
  const crmMigration = await readFile(new URL("../migrations/0011_crm_rewards.sql", import.meta.url), "utf8");
  const billingMigration = await readFile(new URL("../migrations/0012_billing.sql", import.meta.url), "utf8");
  const affiliateMigration = await readFile(new URL("../migrations/0013_affiliate.sql", import.meta.url), "utf8");
  const superAdminMigration = await readFile(new URL("../migrations/0015_super_admin.sql", import.meta.url), "utf8");
  const deliveryMigration = await readFile(new URL("../migrations/0016_delivery.sql", import.meta.url), "utf8");
  const fleetMigration = await readFile(new URL("../migrations/0017_fleet.sql", import.meta.url), "utf8");
  const mapsMigration = await readFile(new URL("../migrations/0018_maps_tracking.sql", import.meta.url), "utf8");
  const gstMigration = await readFile(new URL("../migrations/0019_gst_compliance.sql", import.meta.url), "utf8");
  const deliveryRoutingMigration = await readFile(new URL("../migrations/0020_delivery_routing.sql", import.meta.url), "utf8");
  const passwordLoginMigration = await readFile(new URL("../migrations/0021_password_login.sql", import.meta.url), "utf8");
  const templatesAndMapsMigration = await readFile(new URL("../migrations/0022_templates_and_maps.sql", import.meta.url), "utf8");
  await client.exec(migration);
  await client.exec(businessMigration);
  await client.exec(subdomainMigration);
  await client.exec(websiteMigration);
  await client.exec(ecommerceMigration);
  await client.exec(accountingMigration);
  await client.exec(serviceMigration);
  await client.exec(busMigration);
  await client.exec(hotelMigration);
  await client.exec(crmMigration);
  await client.exec(billingMigration);
  await client.exec(affiliateMigration);
  await client.exec(superAdminMigration);
  await client.exec(deliveryMigration);
  await client.exec(fleetMigration);
  await client.exec(mapsMigration);
  await client.exec(gstMigration);
  await client.exec(deliveryRoutingMigration);
  await client.exec(passwordLoginMigration);
  await client.exec(templatesAndMapsMigration);
  const config = loadConfig({
    NODE_ENV: "test",
    DATABASE_URL: "postgresql://test:test@localhost/test",
    OTP_PROVIDER: "development",
    OTP_HASH_SECRET: "test-only-auth-hash-secret-32-characters",
  });
  const repository = new PostgresAuthRepository(database);
  const auth = new AuthService(repository, config);
  return { client, database, config, repository, auth };
}

export async function createOwnerSession(
  database: Database,
  tenantName = "Business A",
): Promise<{ tenantId: string; userId: string; token: string }> {
  const tenant = await database.query<{ id: string }>(
    "INSERT INTO tenants (name) VALUES ($1) RETURNING id",
    [tenantName],
  );
  const user = await database.query<{ id: string }>(
    `INSERT INTO users (full_name, phone_e164, status, phone_verified_at)
     VALUES ('Business Owner', '+14155550123', 'active', now()) RETURNING id`,
  );
  await database.query(
    `INSERT INTO user_role_assignments (user_id, role_id, tenant_id)
     SELECT $1, id, $2 FROM roles WHERE role_key = 'business_owner'`,
    [user.rows[0]!.id, tenant.rows[0]!.id],
  );
  const token = "test-owner-access-token";
  await database.query(
    `INSERT INTO user_sessions
      (user_id, access_token_hash, refresh_token_hash, access_expires_at, refresh_expires_at)
     VALUES ($1, $2, $3, now() + interval '10 minutes', now() + interval '1 day')`,
    [user.rows[0]!.id, hashOpaqueToken(token), hashOpaqueToken(`${token}-refresh`)],
  );
  return { tenantId: tenant.rows[0]!.id, userId: user.rows[0]!.id, token };
}
