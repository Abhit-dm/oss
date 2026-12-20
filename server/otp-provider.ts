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
  async send(phone: string, _code: string): Promise<{ testCode?: string }> {
    // Only allowlisted numbers ever see the fixed code; other challenges carry no test code.
    return DEMO_ALLOWLIST_PHONES.has(phone) ? { testCode: DEVELOPMENT_CODE } : {};
  }
}

// Whether a code may be issued at all for this phone under the configured provider mode.
export function issuesFixedCodeFor(mode: AppConfig["otpProvider"], phone: string): boolean {
  if (mode === "development") return true;
  return mode === "demo-allowlist" && DEMO_ALLOWLIST_PHONES.has(phone);
}

export function generateDevelopmentOtp(): string {
  return DEVELOPMENT_CODE;
}

export function generateProviderOtp(): string {
  return randomInt(100_000, 1_000_000).toString();
}
