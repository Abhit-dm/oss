import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import type { AppConfig } from "./config.js";
import type {
  AuthRepository,
  ChallengeStart,
  OtpPurpose,
  PublicUser,
  PrivilegedUserCreateInput,
  SessionResult,
  VerifyChallengeResult,
} from "./auth-types.js";
import { DemoAllowlistOtpProvider, DevelopmentOtpProvider, fixedCodeFor, generateDevelopmentOtp, generateProviderOtp, type OtpProvider } from "./otp-provider.js";
import { verifyPassword } from "./password.js";
import { AppError } from "./errors.js";

export class AuthError extends AppError {}

export const selfRegistrationAccountTypes = ["customer", "business_owner", "delivery_boy"] as const;
export type SelfRegistrationAccountType = (typeof selfRegistrationAccountTypes)[number];

export type RegistrationInput = {
  fullName: string;
  email: string | null;
  accountType?: SelfRegistrationAccountType;
};

export function normalizePhone(value: string): string {
  const phone = value.replace(/[\s()-]/g, "");
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
    throw new AuthError("INVALID_PHONE", 422, "Enter a valid phone number in international format.");
  }
  return phone;
}

export function normalizeEmail(value: string | null): string | null {
  return value?.trim().toLowerCase() || null;
}

export function normalizeFullName(value: string): string {
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 160) {
    throw new AuthError("INVALID_NAME", 422, "Enter a name between 1 and 160 characters.");
  }
  return name;
}

export function hashOpaqueToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function hashOtp(secret: string, challengeId: string, purpose: OtpPurpose, phone: string, code: string): string {
  return createHmac("sha256", secret)
    .update(`${challengeId}\0${purpose}\0${phone}\0${code}`)
    .digest("hex");
}

function createToken(): string {
  return randomBytes(32).toString("base64url");
}

function mapVerifyFailure(result: Exclude<VerifyChallengeResult, { kind: "success" }>): never {
  switch (result.kind) {
    case "invalid":
      throw new AuthError("INVALID_OTP", 401, "The verification code is incorrect.");
    case "expired":
      throw new AuthError("OTP_EXPIRED", 410, "The verification code has expired. Request a new code.");
    case "consumed":
      throw new AuthError("OTP_ALREADY_USED", 409, "This verification code has already been used.");
    case "locked":
      throw new AuthError("OTP_ATTEMPTS_EXCEEDED", 429, "Too many incorrect codes. Request a new code.");
    case "account_unavailable":
    case "not_found":
      throw new AuthError("AUTHENTICATION_FAILED", 401, "Unable to verify this account.");
    case "account_conflict":
      throw new AuthError("ACCOUNT_CONFLICT", 409, "An account with those details already exists.");
  }
}

export class AuthService {
  private readonly otpProvider: OtpProvider | null;
  private readonly passwordAttempts = new Map<string, number[]>();

  constructor(
    private readonly repository: AuthRepository,
    private readonly config: AppConfig,
    provider?: OtpProvider,
  ) {
    this.otpProvider = provider ?? (config.otpProvider === "development"
      ? new DevelopmentOtpProvider(config.environment)
      : config.otpProvider === "demo-allowlist" ? new DemoAllowlistOtpProvider() : null);
  }

  async startOtp(input: {
    phone: string;
    purpose: "login" | "register";
    registration?: RegistrationInput;
    remoteAddress: string;
  }): Promise<{ challengeId: string; expiresAt: string; retryAfter: string; testCode?: string }> {
    const phone = normalizePhone(input.phone);
    const registration = input.purpose === "register"
      ? {
          fullName: normalizeFullName(input.registration?.fullName ?? ""),
          email: normalizeEmail(input.registration?.email ?? null),
          accountType: input.registration?.accountType ?? "customer",
        }
      : null;
    const now = new Date();
    const id = randomUUID();
    const provider = this.otpProvider;
    const accountExists = (await this.repository.findPasswordAccount(phone)) !== null;
    if (input.purpose === "register" && accountExists) {
      throw new AuthError("ACCOUNT_EXISTS", 409, "An account already uses this mobile number. Sign in instead.");
    }
    // Sign-up uses the account type being created; sign-in uses the roles the existing account holds.
    const roleKeys = input.purpose === "register"
      ? [registration?.accountType ?? "customer"]
      : await this.repository.findRoleKeysByPhone(phone);
    const otp = provider ? fixedCodeFor(this.config.otpProvider, roleKeys) : null;
    if (!otp || !provider) throw new AuthError("OTP_PROVIDER_UNAVAILABLE", 503, "Mobile sign-in is not open for this number yet. Please try again later.");
    const expiresAt = new Date(now.getTime() + this.config.otpTtlSeconds * 1000);
    const resendAfter = new Date(now.getTime() + this.config.otpResendCooldownSeconds * 1000);
    const requestIpHash = createHmac("sha256", this.config.otpHashSecret)
      .update(input.remoteAddress)
      .digest("hex");
    const phoneRateKeyHash = createHmac("sha256", this.config.otpHashSecret)
      .update(phone)
      .digest("hex");
    const codeHash = hashOtp(this.config.otpHashSecret, id, input.purpose, phone, otp);
    const shouldDeliver = await this.repository.createChallenge({
      id,
      phone,
      purpose: input.purpose,
      registration,
      codeHash,
      requestIpHash,
      phoneRateKeyHash,
      expiresAt,
      resendAfter,
      maxAttempts: this.config.otpMaxAttempts,
      hourlyLimit: this.config.otpMaxRequestsPerHour,
    });
    const delivered = shouldDeliver ? await provider.send(phone, otp) : undefined;
    return {
      challengeId: id,
      expiresAt: expiresAt.toISOString(),
      retryAfter: resendAfter.toISOString(),
      ...(this.config.environment !== "production" && delivered?.testCode
        ? { testCode: delivered.testCode }
        : {}),
    };
  }

  async verifyOtp(input: {
    challengeId: string;
    code: string;
    remoteAddress: string;
  }): Promise<SessionResult> {
    const challenge = await this.repository.getChallenge(input.challengeId);
    if (!challenge) throw new AuthError("OTP_NOT_FOUND", 404, "Request a new verification code.");
    const candidateHash = hashOtp(
      this.config.otpHashSecret,
      challenge.id,
      challenge.purpose,
      challenge.phone,
      input.code,
    );
    const tokens = { accessToken: createToken(), refreshToken: createToken() };
    const now = new Date();
    const result = await this.repository.verifyChallenge({
      challengeId: challenge.id,
      codeHash: candidateHash,
      now,
      accessTokenHash: hashOpaqueToken(tokens.accessToken),
      refreshTokenHash: hashOpaqueToken(tokens.refreshToken),
      accessExpiresAt: new Date(now.getTime() + this.config.accessTtlSeconds * 1000),
      refreshExpiresAt: new Date(now.getTime() + this.config.refreshTtlSeconds * 1000),
    });
    if (result.kind !== "success") mapVerifyFailure(result);
    return { ...result.session, tokens };
  }

  async loginWithPassword(input: { phone: string; password: string; remoteAddress: string }): Promise<SessionResult> {
    const phone = normalizePhone(input.phone);
    this.enforcePasswordAttemptLimit(`phone:${phone}`);
    this.enforcePasswordAttemptLimit(`ip:${input.remoteAddress}`);
    const account = await this.repository.findPasswordAccount(phone);
    const valid = await verifyPassword(input.password, account?.passwordHash);
    if (!account || !valid) throw new AuthError("INVALID_CREDENTIALS", 401, "Phone number or password is incorrect.");
    const tokens = { accessToken: createToken(), refreshToken: createToken() };
    const now = new Date();
    const session = await this.repository.createPasswordSession({
      userId: account.userId,
      accessTokenHash: hashOpaqueToken(tokens.accessToken),
      refreshTokenHash: hashOpaqueToken(tokens.refreshToken),
      accessExpiresAt: new Date(now.getTime() + this.config.accessTtlSeconds * 1000),
      refreshExpiresAt: new Date(now.getTime() + this.config.refreshTtlSeconds * 1000),
      now,
    });
    if (!session) throw new AuthError("ACCOUNT_UNAVAILABLE", 403, "This account is not available for sign-in.");
    this.passwordAttempts.delete(`phone:${phone}`);
    return { ...session, tokens };
  }

  // Counts failed and successful password attempts in a 15 minute window. Single-process limit, which is enough
  // for one API instance; move it to the database if the API is ever scaled out.
  private enforcePasswordAttemptLimit(key: string): void {
    const windowMs = 15 * 60 * 1000;
    const now = Date.now();
    const recent = (this.passwordAttempts.get(key) ?? []).filter((time) => now - time < windowMs);
    if (recent.length >= 10) {
      throw new AuthError("RATE_LIMITED", 429, "Too many sign-in attempts. Wait 15 minutes and try again.");
    }
    recent.push(now);
    this.passwordAttempts.set(key, recent);
  }

  async currentUser(accessToken: string | undefined): Promise<PublicUser> {
    if (!accessToken) throw new AuthError("UNAUTHENTICATED", 401, "Sign in to continue.");
    const user = await this.repository.readSession(hashOpaqueToken(accessToken), new Date());
    if (!user) throw new AuthError("UNAUTHENTICATED", 401, "Your session is invalid or expired.");
    return user;
  }

  async refresh(refreshToken: string | undefined): Promise<SessionResult> {
    if (!refreshToken) throw new AuthError("UNAUTHENTICATED", 401, "Sign in to continue.");
    const tokens = { accessToken: createToken(), refreshToken: createToken() };
    const now = new Date();
    const session = await this.repository.rotateSession(
      hashOpaqueToken(refreshToken),
      hashOpaqueToken(tokens.accessToken),
      hashOpaqueToken(tokens.refreshToken),
      new Date(now.getTime() + this.config.accessTtlSeconds * 1000),
      new Date(now.getTime() + this.config.refreshTtlSeconds * 1000),
      now,
    );
    if (!session) throw new AuthError("UNAUTHENTICATED", 401, "Your session is invalid or expired.");
    return { ...session, tokens };
  }

  async logout(token: string | undefined): Promise<void> {
    if (token) await this.repository.revokeSession(hashOpaqueToken(token), new Date());
  }

  async createEmployee(input: {
    tenantId: string;
    actorId: string;
    fullName: string;
    phone: string;
    email: string | null;
    jobTitle: string | null;
    permissionKeys: string[];
    remoteAddress: string;
  }): Promise<{ challengeId: string; expiresAt: string; retryAfter: string; testCode?: string }> {
    const phone = normalizePhone(input.phone);
    const now = new Date();
    const id = randomUUID();
    const challengeId = randomUUID();
    // Outside development a fixed code would let anyone accept the invitation, so the code is random.
    const otp = this.config.otpProvider === "development" ? generateDevelopmentOtp() : generateProviderOtp();
    const expiresAt = new Date(now.getTime() + this.config.otpTtlSeconds * 1000);
    const resendAfter = new Date(now.getTime() + this.config.otpResendCooldownSeconds * 1000);
    const requestIpHash = createHmac("sha256", this.config.otpHashSecret).update(input.remoteAddress).digest("hex");
    const phoneRateKeyHash = createHmac("sha256", this.config.otpHashSecret).update(phone).digest("hex");
    const codeHash = hashOtp(this.config.otpHashSecret, challengeId, "employee_invite", phone, otp);
    await this.repository.createEmployee({
      id,
      tenantId: input.tenantId,
      actorId: input.actorId,
      fullName: normalizeFullName(input.fullName),
      phone,
      email: normalizeEmail(input.email),
      jobTitle: input.jobTitle?.trim() || null,
      permissionKeys: input.permissionKeys,
      otpChallenge: {
        id: challengeId,
        phone,
        purpose: "employee_invite",
        registration: null,
        codeHash,
        requestIpHash,
        phoneRateKeyHash,
        expiresAt,
        resendAfter,
        maxAttempts: this.config.otpMaxAttempts,
        hourlyLimit: this.config.otpMaxRequestsPerHour,
      },
    });
    const delivered = this.otpProvider ? await this.otpProvider.send(phone, otp) : undefined;
    return {
      challengeId,
      expiresAt: expiresAt.toISOString(),
      retryAfter: resendAfter.toISOString(),
      ...(this.config.environment !== "production" && delivered?.testCode
        ? { testCode: delivered.testCode }
        : {}),
    };
  }

  async createPrivilegedUser(input: {
    actorId: string;
    fullName: string;
    phone: string;
    email: string | null;
    roleKey: string;
    tenantId: string | null;
    tenantName: string | null;
    remoteAddress: string;
  }): Promise<{ userId: string; challengeId: string; testCode?: string; expiresAt: string }> {
    return this.createInvitation(input, false);
  }

  async createBootstrapAdmin(input: {
    fullName: string;
    phone: string;
    remoteAddress: string;
  }): Promise<{ userId: string; challengeId: string; testCode?: string; expiresAt: string }> {
    return this.createInvitation({
      actorId: null,
      fullName: input.fullName,
      phone: input.phone,
      email: null,
      roleKey: "super_admin",
      tenantId: null,
      tenantName: null,
      remoteAddress: input.remoteAddress,
    }, true);
  }

  private async createInvitation(
    input: {
      actorId: string | null;
      fullName: string;
      phone: string;
      email: string | null;
      roleKey: string;
      tenantId: string | null;
      tenantName: string | null;
      remoteAddress: string;
    },
    bootstrap: boolean,
  ): Promise<{ userId: string; challengeId: string; testCode?: string; expiresAt: string }> {
    const phone = normalizePhone(input.phone);
    const now = new Date();
    const challengeId = randomUUID();
    // Outside development a fixed code would let anyone accept the invitation, so the code is random.
    const otp = this.config.otpProvider === "development" ? generateDevelopmentOtp() : generateProviderOtp();
    const expiresAt = new Date(now.getTime() + this.config.otpTtlSeconds * 1000);
    const resendAfter = new Date(now.getTime() + this.config.otpResendCooldownSeconds * 1000);
    const requestIpHash = createHmac("sha256", this.config.otpHashSecret).update(input.remoteAddress).digest("hex");
    const phoneRateKeyHash = createHmac("sha256", this.config.otpHashSecret).update(phone).digest("hex");
    const codeHash = hashOtp(this.config.otpHashSecret, challengeId, "admin_invite", phone, otp);
    const challenge: ChallengeStart = {
      id: challengeId,
      phone,
      purpose: "admin_invite",
      registration: null,
      codeHash,
      requestIpHash,
      phoneRateKeyHash,
      expiresAt,
      resendAfter,
      maxAttempts: this.config.otpMaxAttempts,
      hourlyLimit: this.config.otpMaxRequestsPerHour,
    };
    const userInput: PrivilegedUserCreateInput = {
      fullName: normalizeFullName(input.fullName),
      phone,
      email: normalizeEmail(input.email),
      roleKey: input.roleKey,
      tenantId: input.tenantId,
      tenantName: input.tenantName,
      actorId: input.actorId,
      challenge,
    };
    const userId = bootstrap
      ? await this.repository.createBootstrapAdmin(userInput)
      : await this.repository.createPrivilegedUser(userInput);
    const delivered = this.otpProvider ? await this.otpProvider.send(phone, otp) : undefined;
    return {
      userId,
      challengeId,
      expiresAt: expiresAt.toISOString(),
      ...(this.config.environment !== "production" && delivered?.testCode
        ? { testCode: delivered.testCode }
        : {}),
    };
  }

  async changeEmployeePermissions(input: {
    tenantId: string;
    userId: string;
    actorId: string;
    permissionKeys: string[];
  }): Promise<void> {
    const updated = await this.repository.updateEmployeePermissions(input);
    if (!updated) throw new AuthError("EMPLOYEE_NOT_FOUND", 404, "Employee not found in this business.");
  }

  async updateEmployeeProfile(input: {
    tenantId: string;
    userId: string;
    actorId: string;
    fullName?: string;
    email?: string | null;
    jobTitle?: string | null;
  }): Promise<void> {
    const updated = await this.repository.updateEmployeeProfile({
      ...input,
      fullName: input.fullName === undefined ? undefined : normalizeFullName(input.fullName),
      email: input.email === undefined ? undefined : normalizeEmail(input.email),
      jobTitle: input.jobTitle === undefined ? undefined : input.jobTitle?.trim() || null,
    });
    if (!updated) throw new AuthError("EMPLOYEE_NOT_FOUND", 404, "Employee not found in this business.");
  }

  async changeEmployeeStatus(input: {
    tenantId: string;
    userId: string;
    actorId: string;
    status: "active" | "suspended" | "disabled";
  }): Promise<void> {
    const updated = await this.repository.updateEmployeeStatus(input);
    if (!updated) throw new AuthError("EMPLOYEE_NOT_FOUND", 404, "Employee not found in this business.");
  }

  async employeeList(tenantId: string): Promise<unknown[]> {
    return this.repository.listEmployees(tenantId);
  }

  async updateGlobalPermissions(input: {
    userId: string;
    actorId: string;
    permissionKeys: string[];
  }): Promise<void> {
    const updated = await this.repository.updateGlobalPermissions(input);
    if (!updated) throw new AuthError("USER_NOT_FOUND", 404, "User not found.");
  }

  async updateAccountStatus(input: {
    userId: string;
    actorId: string;
    status: "active" | "suspended" | "disabled";
  }): Promise<void> {
    const updated = await this.repository.updateAccountStatus(input);
    if (!updated) throw new AuthError("USER_NOT_FOUND", 404, "User not found or cannot be activated.");
  }
}

export function hasPermission(
  user: PublicUser,
  permission: string,
  tenantId?: string,
): boolean {
  const isPlatformAdmin = user.roles.some(
    (role) => role.key === "super_admin" && role.tenantId === null,
  );
  if (isPlatformAdmin) return true;
  return user.permissions.some(
    (grant) => grant.key === permission && grant.tenantId === (tenantId ?? null),
  );
}
