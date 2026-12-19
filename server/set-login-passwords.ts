import "dotenv/config";
import path from "node:path";
import { loadConfig } from "./config.js";
import { PostgresDatabase } from "./database.js";
import { assignLoginPasswords, credentialSheet, writeCredentialSheet } from "./login-passwords.js";

/**
 * Sets a new password on every seeded login account and writes the login sheet.
 * Usage: OSS_LOGIN_SHEET=/path/to/sheet.md OSS_PUBLIC_URL=https://oss.example.com npm run auth:set-passwords
 * The sheet is written with owner-only permissions. Do not commit it.
 */
async function main(): Promise<void> {
  const config = loadConfig();
  const sheetPath = process.env.OSS_LOGIN_SHEET ?? path.resolve(process.cwd(), ".continuity", "dev-logins.md");
  const siteUrl = process.env.OSS_PUBLIC_URL ?? "http://localhost:5173";
  const database = new PostgresDatabase(config.databaseUrl);
  try {
    const credentials = await assignLoginPasswords(database);
    const sheet = credentialSheet(credentials, siteUrl);
    await writeCredentialSheet(sheetPath, sheet);
    console.log(sheet);
    console.log(`Login sheet written to ${sheetPath}`);
  } finally {
    await database.close();
  }
}

main().catch((error: unknown) => {
  console.error("Setting login passwords failed.", error);
  process.exitCode = 1;
});
