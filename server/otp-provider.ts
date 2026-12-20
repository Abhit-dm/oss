import { randomInt } from "node:crypto";
import type { AppConfig } from "./config.js";

export interface OtpProvider {
  send(phone: string, code: string): Promise<{ testCode?: string }>;
}

const DEVELOPMENT_CODE = "1234";

// Seeded demo accounts that may sign in with the fixed test code in demo-allowlist mode.
// Staff numbers are deliberately absent: staff and admins sign in with a password only,
// so a fixed code can never open a staff account.
export const DEMO_ALLOWLIST_PHONES: ReadonlySet<string> = new Set([
  "+919000000101", // demo customer
  "+919000000201", // demo business owner
  "+919000000301", // demo delivery partner
  "+919000000401", // demo affiliate partner
]);

export class DevelopmentOtpProvider implements OtpProvider {
  constructor(private readonly environment: AppConfig["environment"]) {
    if (environment === "production") {
      throw new Error("The development OTP provider cannot run in production.");
    }
  }

  async send(_phone: string, _code: string): Promise<{ testCode?: string }> {
    return { testCode: DEVELOPMENT_CODE };
  }
}

export class DemoAllowlistOtpProvider implements OtpProvider {
  async send(_phone: string, code: string): Promise<{ testCode?: string }> {
    // Only the fixed code is shown as a test code; random codes (staff invitations) are never shown.
    return code === DEVELOPMENT_CODE ? { testCode: DEVELOPMENT_CODE } : {};
  }
}

// Whether the fixed code may be issued for this challenge under the configured provider mode.
// Demo accounts may sign in with it. A new number may sign up with it, but a number that already
// has an account never gets it, so existing accounts cannot be taken over.
export function issuesFixedCodeFor(
  mode: AppConfig["otpProvider"],
  phone: string,
  purpose: "login" | "register",
  accountExists: boolean,
): boolean {
  if (mode === "development") return true;
  if (mode !== "demo-allowlist") return false;
  if (DEMO_ALLOWLIST_PHONES.has(phone)) return true;
  return purpose === "register" && !accountExists;
}

export function generateDevelopmentOtp(): string {
  return DEVELOPMENT_CODE;
}

export function generateProviderOtp(): string {
  return randomInt(100_000, 1_000_000).toString();
}
