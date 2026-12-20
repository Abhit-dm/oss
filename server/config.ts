import { z } from "zod";

const configSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  API_HOST: z.string().min(1).default("127.0.0.1"),
  WEB_ORIGIN: z.string().url().default("http://localhost:5173"),
  DATABASE_URL: z.string().min(1),
  OTP_PROVIDER: z.string().min(1),
  OTP_HASH_SECRET: z.string().min(32),
  OTP_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(300),
  OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().min(15).max(600).default(60),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().min(3).max(10).default(5),
  OTP_MAX_REQUESTS_PER_HOUR: z.coerce.number().int().min(1).max(20).default(5),
  SESSION_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  SESSION_REFRESH_TTL_SECONDS: z.coerce.number().int().min(3600).max(2592000).default(2592000),
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  BANK_ENCRYPTION_KEY: z.string().min(32).default("development-only-bank-encryption-key-32"),
});

export type AppConfig = {
  environment: "development" | "test" | "production";
  port: number;
  host: string;
  webOrigin: string;
  databaseUrl: string;
  // "disabled": no code is ever issued. "demo-allowlist": the fixed test code 1234 for demo accounts only.
  // "development": fixed code 1234 for every number (never allowed in production).
  otpProvider: "development" | "demo-allowlist" | "disabled";
  otpHashSecret: string;
  otpTtlSeconds: number;
  otpResendCooldownSeconds: number;
  otpMaxAttempts: number;
  otpMaxRequestsPerHour: number;
  accessTtlSeconds: number;
  refreshTtlSeconds: number;
  trustedProxyHops: number;
  bankEncryptionKey: string;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = configSchema.parse(env);
  if (parsed.NODE_ENV === "production") {
    // The development provider issues 1234 for any number, so production may only use disabled or the demo allowlist.
    if (parsed.OTP_PROVIDER !== "disabled" && parsed.OTP_PROVIDER !== "demo-allowlist") {
      throw new Error("Production requires OTP_PROVIDER=disabled or demo-allowlist until an approved SMS OTP adapter exists.");
    }
    if (!env.BANK_ENCRYPTION_KEY) throw new Error("Production requires an explicit BANK_ENCRYPTION_KEY.");
  } else if (!["development", "demo-allowlist", "disabled"].includes(parsed.OTP_PROVIDER)) {
    throw new Error("Unsupported OTP_PROVIDER. Use development, demo-allowlist or disabled.");
  }
  return {
    environment: parsed.NODE_ENV,
    port: parsed.PORT,
    host: parsed.API_HOST,
    webOrigin: parsed.WEB_ORIGIN,
    databaseUrl: parsed.DATABASE_URL,
    otpProvider: parsed.OTP_PROVIDER as AppConfig["otpProvider"],
    otpHashSecret: parsed.OTP_HASH_SECRET,
    otpTtlSeconds: parsed.OTP_TTL_SECONDS,
    otpResendCooldownSeconds: parsed.OTP_RESEND_COOLDOWN_SECONDS,
    otpMaxAttempts: parsed.OTP_MAX_ATTEMPTS,
    otpMaxRequestsPerHour: parsed.OTP_MAX_REQUESTS_PER_HOUR,
    accessTtlSeconds: parsed.SESSION_ACCESS_TTL_SECONDS,
    refreshTtlSeconds: parsed.SESSION_REFRESH_TTL_SECONDS,
    trustedProxyHops: parsed.TRUSTED_PROXY_HOPS,
    bankEncryptionKey: parsed.BANK_ENCRYPTION_KEY,
  };
}
