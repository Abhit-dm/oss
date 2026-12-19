import { randomInt } from "node:crypto";
import type { AppConfig } from "./config.js";

export interface OtpProvider {
  send(phone: string, code: string): Promise<{ testCode?: string }>;
}

export class DevelopmentOtpProvider implements OtpProvider {
  constructor(private readonly environment: AppConfig["environment"]) {
    if (environment === "production") {
      throw new Error("The development OTP provider cannot run in production.");
    }
  }

  async send(_phone: string, _code: string): Promise<{ testCode?: string }> {
    return { testCode: "1234" };
  }
}

export function generateDevelopmentOtp(): string {
  return "1234";
}

export function generateProviderOtp(): string {
  return randomInt(100_000, 1_000_000).toString();
}
