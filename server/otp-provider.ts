import { randomInt } from "node:crypto";
import type { AppConfig } from "./config.js";

export interface OtpProvider {
  send(phone: string, code: string): Promise<{ testCode?: string }>;
}

const DEVELOPMENT_CODE = "1234";

/**
 * Fixed sign-in codes by account role, used until a real SMS provider is added.
 * Customers 1234, business owners 4321, delivery partners 2244.
 * Staff and admins are never given a fixed code: they keep password sign-in.
 */
export const FIXED_CODES = {
  customer: "1234",
  business_owner: "4321",
  delivery_boy: "2244",
} as const;

const FIXED_CODE_ROLES: ReadonlySet<string> = new Set(Object.keys(FIXED_CODES));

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
  // Fixed codes are never returned to the browser. They are only ever typed by the person who knows them.
  async send(_phone: string, _code: string): Promise<{ testCode?: string }> {
    return {};
  }
}

/**
 * The fixed code for an account, given its role keys (for sign-up, the account type being created).
 * Null when no fixed code applies: staff or other roles, or no roles at all.
 * An account with several roles gets the code of the first: business owner, then delivery partner, then customer.
 */
export function fixedCodeFor(mode: AppConfig["otpProvider"], roleKeys: readonly string[]): string | null {
  if (mode === "development") return DEVELOPMENT_CODE;
  if (mode !== "demo-allowlist") return null;
  if (roleKeys.length === 0 || roleKeys.some((role) => !FIXED_CODE_ROLES.has(role))) return null;
  if (roleKeys.includes("business_owner")) return FIXED_CODES.business_owner;
  if (roleKeys.includes("delivery_boy")) return FIXED_CODES.delivery_boy;
  return FIXED_CODES.customer;
}

export function generateDevelopmentOtp(): string {
  return DEVELOPMENT_CODE;
}

export function generateProviderOtp(): string {
  return randomInt(100_000, 1_000_000).toString();
}
