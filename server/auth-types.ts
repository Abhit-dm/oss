export type OtpPurpose = "login" | "register" | "employee_invite" | "admin_invite";

export type PublicUser = {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  status: "pending" | "active" | "suspended" | "disabled";
  roles: Array<{ key: string; tenantId: string | null }>;
  permissions: Array<{ key: string; tenantId: string | null }>;
};

export type TokenPair = {
  accessToken: string;
  refreshToken: string;
};

export type SessionResult = {
  user: PublicUser;
  tokens: TokenPair;
  accessExpiresAt: Date;
  refreshExpiresAt: Date;
};

export type OtpChallengeRecord = {
  id: string;
  phone: string;
  purpose: OtpPurpose;
};

export type ChallengeStart = {
  id: string;
  phone: string;
  purpose: OtpPurpose;
  registration: { fullName: string; email: string | null } | null;
  codeHash: string;
  requestIpHash: string;
  phoneRateKeyHash: string;
  expiresAt: Date;
  resendAfter: Date;
  maxAttempts: number;
  hourlyLimit: number;
};

export type VerifyChallengeInput = {
  challengeId: string;
  codeHash: string;
  now: Date;
  accessTokenHash: string;
  refreshTokenHash: string;
  accessExpiresAt: Date;
  refreshExpiresAt: Date;
};

export type VerifyChallengeResult =
  | { kind: "success"; session: SessionResult }
  | { kind: "invalid" }
  | { kind: "expired" }
  | { kind: "consumed" }
  | { kind: "locked" }
  | { kind: "account_unavailable" }
  | { kind: "account_conflict" }
  | { kind: "not_found" };

export interface PasswordAccount {
  userId: string;
  status: PublicUser["status"];
  passwordHash: string | null;
}

export interface AuthRepository {
  findPasswordAccount(phone: string): Promise<PasswordAccount | null>;
  findRoleKeysByPhone(phone: string): Promise<string[]>;
  createPasswordSession(input: {
    userId: string;
    accessTokenHash: string;
    refreshTokenHash: string;
    accessExpiresAt: Date;
    refreshExpiresAt: Date;
    now: Date;
  }): Promise<SessionResult | null>;
  createChallenge(input: ChallengeStart): Promise<boolean>;
  getChallenge(id: string): Promise<OtpChallengeRecord | null>;
  verifyChallenge(input: VerifyChallengeInput): Promise<VerifyChallengeResult>;
  readSession(accessTokenHash: string, now: Date): Promise<PublicUser | null>;
  rotateSession(
    refreshTokenHash: string,
    nextAccessTokenHash: string,
    nextRefreshTokenHash: string,
    accessExpiresAt: Date,
    refreshExpiresAt: Date,
    now: Date,
  ): Promise<SessionResult | null>;
  revokeSession(tokenHash: string, now: Date): Promise<void>;
  createEmployee(input: EmployeeCreateInput): Promise<void>;
  createPrivilegedUser(input: PrivilegedUserCreateInput): Promise<string>;
  createBootstrapAdmin(input: PrivilegedUserCreateInput): Promise<string>;
  updateGlobalPermissions(input: { userId: string; actorId: string; permissionKeys: string[] }): Promise<boolean>;
  updateAccountStatus(input: { userId: string; actorId: string; status: "active" | "suspended" | "disabled" }): Promise<boolean>;
  updateEmployeeProfile(input: EmployeeProfileInput): Promise<boolean>;
  updateEmployeePermissions(input: EmployeePermissionsInput): Promise<boolean>;
  updateEmployeeStatus(input: EmployeeStatusInput): Promise<boolean>;
  listEmployees(tenantId: string): Promise<unknown[]>;
}

export type EmployeeCreateInput = {
  id: string;
  tenantId: string;
  actorId: string;
  fullName: string;
  phone: string;
  email: string | null;
  jobTitle: string | null;
  permissionKeys: string[];
  otpChallenge: ChallengeStart;
};

export type PrivilegedUserCreateInput = {
  fullName: string;
  phone: string;
  email: string | null;
  roleKey: string;
  tenantId: string | null;
  tenantName: string | null;
  actorId: string | null;
  challenge: ChallengeStart;
};

export type EmployeePermissionsInput = {
  tenantId: string;
  userId: string;
  actorId: string;
  permissionKeys: string[];
};

export type EmployeeStatusInput = {
  tenantId: string;
  userId: string;
  status: "active" | "suspended" | "disabled";
  actorId: string;
};

export type EmployeeProfileInput = {
  tenantId: string;
  userId: string;
  actorId: string;
  fullName?: string;
  email?: string | null;
  jobTitle?: string | null;
};

export const EMPLOYEE_GRANTABLE_PERMISSIONS = [
  "dashboard.read",
  "products.manage",
  "inventory.manage",
  "orders.manage",
  "services.manage",
  "bookings.manage",
] as const;
