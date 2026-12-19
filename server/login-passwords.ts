import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { generatePassword, hashPassword } from "./password.js";
import type { Database } from "./database.js";

/** The accounts that get a password login. Phones are the sign-in identifiers. */
export const loginAccounts = [
  { key: "superAdmin", role: "Super Admin", phone: "+919000000001", name: "OSS Super Admin", notes: "Platform owner: approvals, employees, affiliates, all businesses" },
  { key: "opsEmployee", role: "OSS Employee", phone: "+919000000002", name: "OSS Operations Employee", notes: "Operations: approve businesses after cash receipt, delivery approvals" },
  { key: "support", role: "OSS Support", phone: "+919000000003", name: "OSS Support Executive", notes: "Support tickets and customer CRM" },
  { key: "customer", role: "Customer", phone: "+919000000101", name: "Demo Customer", notes: "Shop, cart and checkout (Demo Kitchen, pincode 560001)" },
  { key: "businessOwner", role: "Business Owner", phone: "+919000000201", name: "Demo Business Owner", notes: "Demo Kitchen: products, prices, delivery pincodes, website" },
  { key: "deliveryAgent", role: "Delivery Agent", phone: "+919000000301", name: "Demo Delivery Agent", notes: "Approved agent: claim routes and deliver stops" },
  { key: "affiliate", role: "Affiliate Partner", phone: "+919000000401", name: "Demo Affiliate Partner", notes: "Referral code AFF-DEMO01 and commissions" },
] as const;

export type LoginCredential = { role: string; phone: string; password: string; notes: string };

/**
 * Gives every listed account a fresh password and returns the plain values once.
 * Only the scrypt hash is stored. Re-running replaces the old passwords.
 */
export async function assignLoginPasswords(database: Database): Promise<LoginCredential[]> {
  const credentials: LoginCredential[] = [];
  for (const account of loginAccounts) {
    const password = generatePassword();
    const hash = await hashPassword(password);
    const updated = await database.query<{ id: string }>(
      "UPDATE users SET password_hash = $2, password_set_at = now(), updated_at = now() WHERE phone_e164 = $1 RETURNING id",
      [account.phone, hash],
    );
    if (!updated.rowCount) throw new Error(`No account exists for ${account.phone}. Seed the accounts first.`);
    credentials.push({ role: account.role, phone: account.phone, password, notes: account.notes });
  }
  return credentials;
}

export function credentialSheet(credentials: LoginCredential[], siteUrl: string): string {
  return [
    "# OSS login sheet",
    "",
    `Sign in at ${siteUrl}/login with the phone number and password below.`,
    "Keep this file private. Change passwords after the first sign-in.",
    "",
    "| Role | Phone | Password | Notes |",
    "| --- | --- | --- | --- |",
    ...credentials.map((row) => `| ${row.role} | ${row.phone} | ${row.password} | ${row.notes} |`),
    "",
  ].join("\n");
}

export async function writeCredentialSheet(filePath: string, content: string): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, content, { encoding: "utf8", mode: 0o600 });
}
