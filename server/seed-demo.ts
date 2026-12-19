import "dotenv/config";
import path from "node:path";
import { loadConfig } from "./config.js";
import { PostgresDatabase } from "./database.js";
import { AuthService } from "./auth-service.js";
import { PostgresAuthRepository } from "./postgres-auth-repository.js";
import { assignLoginPasswords, credentialSheet, writeCredentialSheet } from "./login-passwords.js";

/**
 * Development-only demo accounts, one per role. Accounts are created with the development OTP
 * provider (code 1234), then each gets a random password for password sign-in. Refuses to run outside development.
 */
const DEVELOPMENT_CODE = "1234";
const REMOTE = "seed-cli";
const LOGIN_FILE = path.resolve(process.cwd(), ".continuity", "dev-logins.md");

const accounts = {
  superAdmin: { phone: "+919000000001", name: "OSS Super Admin" },
  opsEmployee: { phone: "+919000000002", name: "OSS Operations Employee" },
  support: { phone: "+919000000003", name: "OSS Support Executive" },
  customer: { phone: "+919000000101", name: "Demo Customer" },
  businessOwner: { phone: "+919000000201", name: "Demo Business Owner" },
  deliveryAgent: { phone: "+919000000301", name: "Demo Delivery Agent" },
  affiliate: { phone: "+919000000401", name: "Demo Affiliate Partner" },
} as const;

type Db = PostgresDatabase;

async function userIdFor(database: Db, phone: string): Promise<string | null> {
  const result = await database.query<{ id: string }>("SELECT id FROM users WHERE phone_e164 = $1", [phone]);
  return result.rows[0]?.id ?? null;
}

async function main(): Promise<void> {
  const config = loadConfig();
  if (config.environment !== "development" || process.env.OSS_SEED_CONFIRM !== "true") {
    throw new Error("Demo seeding requires NODE_ENV=development and OSS_SEED_CONFIRM=true.");
  }
  const database = new PostgresDatabase(config.databaseUrl);
  const auth = new AuthService(new PostgresAuthRepository(database), config);

  try {
    if (await userIdFor(database, accounts.superAdmin.phone)) {
      console.log("Demo accounts already exist. Nothing to do.");
      return;
    }

    const bootstrap = await auth.createBootstrapAdmin({
      fullName: accounts.superAdmin.name,
      phone: accounts.superAdmin.phone,
      remoteAddress: REMOTE,
    });
    const superAdmin = await auth.verifyOtp({ challengeId: bootstrap.challengeId, code: DEVELOPMENT_CODE, remoteAddress: REMOTE });
    const actorId = superAdmin.user.id;

    const invite = async (phone: string, name: string, roleKey: string) => {
      const created = await auth.createPrivilegedUser({
        actorId, fullName: name, phone, email: null, roleKey, tenantId: null, tenantName: null, remoteAddress: REMOTE,
      });
      await auth.verifyOtp({ challengeId: created.challengeId, code: DEVELOPMENT_CODE, remoteAddress: REMOTE });
      return created.userId;
    };
    await invite(accounts.opsEmployee.phone, accounts.opsEmployee.name, "oss_employee");
    await invite(accounts.support.phone, accounts.support.name, "crm_executive");

    const selfSignup = async (phone: string, name: string, accountType?: "customer" | "business_owner" | "delivery_boy") => {
      // One remote address per account: the OTP limit is hourly per IP, so a shared address would stall the seed.
      const remoteAddress = `seed:${phone}`;
      const challenge = await auth.startOtp({ phone, purpose: "register", registration: { fullName: name, email: null, accountType }, remoteAddress });
      const session = await auth.verifyOtp({ challengeId: challenge.challengeId, code: DEVELOPMENT_CODE, remoteAddress });
      return session.user.id;
    };
    const customerId = await selfSignup(accounts.customer.phone, accounts.customer.name, "customer");
    const ownerId = await selfSignup(accounts.businessOwner.phone, accounts.businessOwner.name, "business_owner");
    const agentId = await selfSignup(accounts.deliveryAgent.phone, accounts.deliveryAgent.name, "delivery_boy");
    const affiliateUserId = await selfSignup(accounts.affiliate.phone, accounts.affiliate.name, "customer");

    await database.query(
      "INSERT INTO user_role_assignments (user_id, role_id) SELECT $1, id FROM roles WHERE role_key = 'affiliate_partner' ON CONFLICT DO NOTHING",
      [affiliateUserId],
    );
    await database.query(
      `INSERT INTO affiliates (user_id, affiliate_code, status, terms_accepted_at, approved_by, approved_at)
       VALUES ($1, 'AFF-DEMO01', 'active', now(), $2, now())`,
      [affiliateUserId, actorId],
    );

    await database.query(
      `INSERT INTO delivery_profiles (user_id, full_name, phone, approval_status, verification_status, availability_status, vehicle_type)
       VALUES ($1, $2, $3, 'approved', 'verified', 'offline', 'bike')`,
      [agentId, accounts.deliveryAgent.name, accounts.deliveryAgent.phone],
    );

    const category = await database.query<{ id: string }>("SELECT id FROM business_categories WHERE business_kind = 'product' ORDER BY name LIMIT 1");
    const business = await database.query<{ id: string }>(
      `INSERT INTO businesses (owner_user_id, category_id, business_kind, name, description, status, requested_subdomain)
       VALUES ($1, $2, 'product', 'Demo Kitchen', 'Demo store for testing the full order flow.', 'active', 'demo-kitchen')
       RETURNING id`,
      [ownerId, category.rows[0]!.id],
    );
    const businessId = business.rows[0]!.id;
    await database.query(
      `INSERT INTO business_addresses (business_id, door_number, street, area, city, state, pin_code, is_registered)
       VALUES ($1, '12', 'MG Road', 'Central', 'Bengaluru', 'Karnataka', '560001', true)`,
      [businessId],
    );
    await database.query("INSERT INTO business_delivery_pincodes (business_id, pin_code) VALUES ($1, '560001'), ($1, '560002')", [businessId]);
    const products = [
      ["Filter Coffee", "filter-coffee", 12000, 50],
      ["Masala Dosa", "masala-dosa", 18000, 30],
      ["Idli Vada Combo", "idli-vada-combo", 15000, 40],
    ] as const;
    for (const [name, slug, price, stock] of products) {
      await database.query(
        `INSERT INTO products (business_id, name, slug, regular_price_minor, tax_percent, stock_quantity, status)
         VALUES ($1, $2, $3, $4, 5, $5, 'active')`,
        [businessId, name, slug, price, stock],
      );
    }

    await database.query(
      `INSERT INTO customer_addresses (customer_id, label, full_name, phone, address_line1, city, state, pin_code, is_default)
       VALUES ($1, 'Home', $2, $3, '44 Residency Road', 'Bengaluru', 'Karnataka', '560001', true)`,
      [customerId, accounts.customer.name, accounts.customer.phone],
    );

    await database.query("UPDATE businesses SET latitude = 12.9716, longitude = 77.5946 WHERE id = $1", [businessId]);
    const kitchenSite = {
      heading: "Demo Kitchen",
      tagline: "Filter coffee, dosas and South Indian breakfast, delivered across Bengaluru.",
      phone: "+919000000299",
      address: "12 MG Road, Central, Bengaluru 560001",
    };
    await database.query(
      `INSERT INTO websites (business_id, template_id, draft_configuration, published_configuration, draft_version, published_version, status, last_published_at)
       VALUES ($1, 'ecommerce-store', $2, $2, 1, 1, 'published', now())`,
      [businessId, JSON.stringify(kitchenSite)],
    );

    const serviceCategory = await database.query<{ id: string }>("SELECT id FROM business_categories WHERE business_kind = 'service' ORDER BY name LIMIT 1");
    const serviceBusiness = await database.query<{ id: string }>(
      `INSERT INTO businesses (owner_user_id, category_id, business_kind, name, description, status, requested_subdomain, latitude, longitude)
       VALUES ($1, $2, 'service', 'Demo Services Studio', 'Demo service business for testing bookings.', 'active', 'demo-services', 12.9352, 77.6245)
       RETURNING id`,
      [ownerId, serviceCategory.rows[0]!.id],
    );
    const serviceBusinessId = serviceBusiness.rows[0]!.id;
    await database.query(
      `INSERT INTO services (business_id, name, slug, description, pricing_type, regular_price_minor, duration_minutes, location, status)
       VALUES ($1, 'Home Cleaning (2 BHK)', 'home-cleaning-2bhk', 'Full home cleaning with eco-friendly products.', 'fixed', 249900, 180, 'At your home', 'active'),
              ($1, 'Deep Kitchen Clean', 'deep-kitchen-clean', 'Degreasing, chimney and cabinet cleaning.', 'fixed', 89900, 90, 'At your home', 'active')`,
      [serviceBusinessId],
    );
    const serviceSite = {
      heading: "Demo Services Studio",
      tagline: "Trusted home cleaning booked on OSS.",
      phone: "+919000000398",
      address: "Koramangala, Bengaluru",
    };
    await database.query(
      `INSERT INTO websites (business_id, template_id, draft_configuration, published_configuration, draft_version, published_version, status, last_published_at)
       VALUES ($1, 'services-studio', $2, $2, 1, 1, 'published', now())`,
      [serviceBusinessId, JSON.stringify(serviceSite)],
    );

    const credentials = await assignLoginPasswords(database);
    await writeCredentialSheet(LOGIN_FILE, credentialSheet(credentials, "http://localhost:5173"));
    console.log(`Demo accounts created. Login sheet written to ${LOGIN_FILE}.`);
  } finally {
    await database.close();
  }
}

main().catch((error: unknown) => {
  console.error("Demo seeding failed.", error);
  process.exitCode = 1;
});
