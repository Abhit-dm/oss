import { randomUUID } from "node:crypto";
import express, { type ErrorRequestHandler, type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import { z } from "zod";
import multer from "multer";
import { mkdirSync } from "node:fs";
import path from "node:path";
import type { AppConfig } from "./config.js";
import type { Database } from "./database.js";
import type { AuthRepository, PublicUser } from "./auth-types.js";
import { EMPLOYEE_GRANTABLE_PERMISSIONS } from "./auth-types.js";
import { AuthError, AuthService, hasPermission } from "./auth-service.js";
import { AppError } from "./errors.js";
import { registerBusinessRoutes } from "./business-routes.js";
import { registerAdminConsoleRoutes } from "./admin-console-routes.js";
import { registerCatalogRoutes } from "./catalog-routes.js";
import { registerModuleRoutes } from "./module-routes.js";
import { registerListingApprovalRoutes } from "./listing-approvals.js";
import { allocateDiscount, couponDiscountFor } from "./coupon-service.js";
import { releaseExpiredHotelHolds } from "./hotel-holds.js";
import { postAutoEntry, todayInIndia } from "./auto-journal.js";
import { registerSiteRoutes } from "./site-routes.js";
import { registerCustomerRoutes } from "./customer-routes.js";
import { registerWishlistRoutes } from "./wishlist-routes.js";
import { registerPlatformFeeRoutes } from "./platform-fee-routes.js";
import { registerSubscriptionStatusRoutes } from "./subscription-status-routes.js";
import { registerOnboardingRoutes } from "./onboarding-routes.js";
import { registerServiceBookingRoutes } from "./service-booking-routes.js";
import { registerOrderHistoryRoutes } from "./order-history-routes.js";
import { registerHotelOwnerRoutes } from "./hotel-owner-routes.js";
import { notifyBusinessOwner, notifyUsers, registerNotificationRoutes } from "./notifications.js";
import { registerOrderFulfilmentRoutes } from "./order-fulfilment-routes.js";
import { deliveryFeeFor, registerDeliveryPricingRoutes } from "./delivery-pricing.js";
import { channelFor, isSubdomainHost } from "./sales-channel.js";
import { businessRoleFor } from "./staff-access.js";
import { registerStaffRoutes } from "./staff-routes.js";
import { registerCodLedgerRoutes } from "./cod-ledger-routes.js";
import { registerCartQuoteRoutes } from "./cart-quote-routes.js";
import { registerPayoutRoutes } from "./payout-routes.js";
import { registerMonthlyOrderRoutes } from "./monthly-order-routes.js";
import {
  addOrderToRoute,
  assertPinCodeServiceable,
  completeRouteIfDone,
  isTerminalAssignmentStatus,
  registerDeliveryRoutingRoutes,
  releaseAgentIfIdle,
} from "./delivery-routing.js";
import {
  BusinessError,
  createBusinessDraft,
  encryptBankValue,
  getBusinessRegistration,
  listCategories,
  listPlans,
  normalizeSubdomain,
  updateBusinessDraft,
} from "./business-service.js";

const startOtpSchema = z.object({
  phone: z.string().min(1).max(40),
  purpose: z.enum(["login", "register"]),
  registration: z.object({
    fullName: z.string().min(1).max(160),
    email: z.string().email().max(254).nullable().optional(),
    accountType: z.enum(["customer", "business_owner", "delivery_boy"]).optional(),
  }).optional(),
}).strict().superRefine((value, context) => {
  if (value.purpose === "register" && !value.registration) {
    context.addIssue({ code: "custom", path: ["registration"], message: "Registration details are required." });
  }
  if (value.purpose === "login" && value.registration) {
    context.addIssue({ code: "custom", path: ["registration"], message: "Registration details are not accepted for login." });
  }
});

const passwordLoginSchema = z.object({
  phone: z.string().min(8).max(20),
  password: z.string().min(1).max(128),
}).strict();

const verifyOtpSchema = z.object({
  challengeId: z.string().uuid(),
  code: z.string().min(4).max(8),
}).strict();

const employeeCreateSchema = z.object({
  fullName: z.string().min(1).max(160),
  phone: z.string().min(1).max(40),
  email: z.string().email().max(254).nullable().optional(),
  jobTitle: z.string().max(120).nullable().optional(),
  permissionKeys: z.array(z.enum(EMPLOYEE_GRANTABLE_PERMISSIONS)).max(EMPLOYEE_GRANTABLE_PERMISSIONS.length),
}).strict();

const employeePermissionsSchema = z.object({
  permissionKeys: z.array(z.enum(EMPLOYEE_GRANTABLE_PERMISSIONS)).max(EMPLOYEE_GRANTABLE_PERMISSIONS.length),
}).strict();

const employeeStatusSchema = z.object({
  status: z.enum(["active", "suspended", "disabled"]),
}).strict();

const employeeProfileSchema = z.object({
  fullName: z.string().min(1).max(160).optional(),
  email: z.string().email().max(254).nullable().optional(),
  jobTitle: z.string().max(120).nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "Provide at least one field to update.");

const privilegedUserSchema = z.object({
  fullName: z.string().min(1).max(160),
  phone: z.string().min(1).max(40),
  email: z.string().email().max(254).nullable().optional(),
  roleKey: z.enum([
    "super_admin",
    "oss_employee",
    "crm_executive",
    "business_owner",
    "vendor",
    "affiliate_partner",
    "delivery_boy",
    "fleet_manager",
  ]),
  tenantId: z.string().uuid().nullable().optional(),
  tenantName: z.string().min(1).max(160).nullable().optional(),
}).strict();

const globalPermissionsSchema = z.object({
  permissionKeys: z.array(z.string().min(1).max(80)).max(100),
}).strict();

const accountStatusSchema = z.object({
  status: z.enum(["active", "suspended", "disabled"]),
}).strict();

type RequestWithContext = Request & { traceId: string; authUser?: PublicUser };

function requestContext(request: Request): RequestWithContext {
  return request as RequestWithContext;
}

function parseCookies(header: string | undefined): Record<string, string> {
  if (!header) return {};
  return Object.fromEntries(
    header.split(";").flatMap((part) => {
      const separator = part.indexOf("=");
      if (separator < 0) return [];
      const name = part.slice(0, separator).trim();
      const value = part.slice(separator + 1).trim();
      try {
        return [[name, decodeURIComponent(value)]];
      } catch {
        return [];
      }
    }),
  );
}

/** Platform fee charged to product businesses on orders placed through the OSS platform (not on their own subdomain). */
const PRODUCT_PLATFORM_FEE_PERCENT = 3;

function tokenFromRequest(request: Request, cookieName: string): string | undefined {
  const authorization = request.get("authorization");
  if (authorization?.startsWith("Bearer ")) return authorization.slice(7);
  return parseCookies(request.headers.cookie)[cookieName];
}

function cookieName(environment: AppConfig["environment"], kind: "access" | "refresh"): string {
  return environment === "production" ? `__Host-oss_${kind}` : `oss_${kind}`;
}

function setSessionCookies(response: Response, config: AppConfig, session: {
  tokens: { accessToken: string; refreshToken: string };
  accessExpiresAt: Date;
  refreshExpiresAt: Date;
}): void {
  const secure = config.environment === "production";
  response.cookie(cookieName(config.environment, "access"), session.tokens.accessToken, {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/",
    expires: session.accessExpiresAt,
  });
  response.cookie(cookieName(config.environment, "refresh"), session.tokens.refreshToken, {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/",
    expires: session.refreshExpiresAt,
  });
}

function clearSessionCookies(response: Response, config: AppConfig): void {
  const secure = config.environment === "production";
  for (const kind of ["access", "refresh"] as const) {
    response.clearCookie(cookieName(config.environment, kind), {
      httpOnly: true,
      secure,
      sameSite: "strict",
      path: "/",
    });
  }
}

function remoteAddress(request: Request): string {
  return request.ip || request.socket.remoteAddress || "unknown";
}

function errorHandler(config: AppConfig): ErrorRequestHandler {
  return (error: unknown, request: Request, response: Response, _next: NextFunction) => {
    const traceId = requestContext(request).traceId;
    if (typeof error==="object" && error!==null && "code" in error && error.code==="23505") {
      response.status(409).json({
        type:"about:blank",title:"Duplicate record",status:409,code:"CONFLICT",
        detail:"A unique billing or idempotency record already exists.",traceId,
      });
      return;
    }
    if (error instanceof z.ZodError) {
      response.status(422).json({
        type: "about:blank",
        title: "Request validation failed",
        status: 422,
        code: "VALIDATION_FAILED",
        detail: "One or more fields are invalid.",
        traceId,
        errors: error.issues.map((issue) => ({
          field: issue.path.join("."),
          code: issue.code.toUpperCase(),
          message: issue.message,
        })),
      });
      return;
    }
    if (error instanceof AppError) {
      if (error.retryAfterSeconds !== undefined) {
        response.setHeader("Retry-After", String(error.retryAfterSeconds));
      }
      response.status(error.status).json({
        type: "about:blank",
        title: error.status >= 500 ? "Request failed" : error.message,
        status: error.status,
        code: error.code,
        detail: error.message,
        traceId,
      });
      return;
    }
    if (error instanceof BusinessError) {
      response.status(error.status).json({
        type: "about:blank",
        title: error.message,
        status: error.status,
        code: error.code,
        detail: error.message,
        traceId,
      });
      return;
    }
    if (isClientParserError(error)) {
      response.status(error.status).json({
        type: "about:blank",
        title: error.status === 413 ? "Request body too large" : "Invalid JSON request",
        status: error.status,
        code: error.status === 413 ? "REQUEST_TOO_LARGE" : "INVALID_JSON",
        detail: error.status === 413 ? "The request body exceeds the allowed size." : "The request body must be valid JSON.",
        traceId,
      });
      return;
    }
    if (config.environment !== "test") {
      console.error(JSON.stringify({ level: "error", traceId, message: "Unhandled API error" }));
    }
    response.status(500).json({
      type: "about:blank",
      title: "Internal server error",
      status: 500,
      code: "INTERNAL_ERROR",
      detail: "The request could not be completed.",
      traceId,
    });
  };
}

function isClientParserError(error: unknown): error is { status: 400 | 413 } {
  if (typeof error !== "object" || error === null || !("status" in error)) return false;
  const status = error.status;
  return (status === 400 || status === 413) && "type" in error;
}

export function createApp(config: AppConfig, auth: AuthService, repository: AuthRepository, database?: Database) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustedProxyHops);
  app.use(helmet());
  app.use((request, response, next) => {
    const context = requestContext(request);
    context.traceId = randomUUID();
    response.setHeader("X-Trace-Id", context.traceId);
    const origin = request.get("origin");
    if (origin && origin !== config.webOrigin) {
      response.status(403).json({
        type: "about:blank",
        title: "Forbidden",
        status: 403,
        code: "ORIGIN_NOT_ALLOWED",
        detail: "This origin is not allowed.",
        traceId: context.traceId,
      });
      return;
    }
    next();
  });
  app.use(express.json({ limit: "32kb", strict: true }));

  app.get("/api/v1/health", (_request, response) => {
    response.json({ data: { status: "ok" } });
  });

  app.post("/api/v1/auth/otp/start", async (request, response, next) => {
    try {
      const body = startOtpSchema.parse(request.body);
      const result = await auth.startOtp({
        phone: body.phone,
        purpose: body.purpose,
        registration: body.registration
          ? {
              fullName: body.registration.fullName,
              email: body.registration.email ?? null,
              accountType: body.registration.accountType ?? "customer",
            }
          : undefined,
        remoteAddress: remoteAddress(request),
      });
      response.status(202).json({ data: result });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/v1/auth/otp/verify", async (request, response, next) => {
    try {
      const body = verifyOtpSchema.parse(request.body);
      const session = await auth.verifyOtp({
        challengeId: body.challengeId,
        code: body.code,
        remoteAddress: remoteAddress(request),
      });
      setSessionCookies(response, config, session);
      response.json({
        data: {
          user: session.user,
          accessExpiresAt: session.accessExpiresAt.toISOString(),
          redirectPath: redirectPath(session.user),
        },
      });
    } catch (error) {
      next(error);
    }
  });

  // Tells the web app which sign-in methods this deployment offers, so it never shows a button that cannot work.
  app.get("/api/v1/auth/methods", (_request, response) => {
    response.json({ data: { password: true, codeSignIn: config.otpProvider !== "disabled" } });
  });

  app.post("/api/v1/auth/password/login", async (request, response, next) => {
    try {
      const body = passwordLoginSchema.parse(request.body);
      const session = await auth.loginWithPassword({
        phone: body.phone,
        password: body.password,
        remoteAddress: remoteAddress(request),
      });
      setSessionCookies(response, config, session);
      response.json({
        data: {
          user: session.user,
          accessExpiresAt: session.accessExpiresAt.toISOString(),
          redirectPath: redirectPath(session.user),
        },
      });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/v1/auth/refresh", async (request, response, next) => {
    try {
      const refreshToken = tokenFromRequest(request, cookieName(config.environment, "refresh"));
      const session = await auth.refresh(refreshToken);
      setSessionCookies(response, config, session);
      response.json({
        data: {
          user: session.user,
          accessExpiresAt: session.accessExpiresAt.toISOString(),
          redirectPath: redirectPath(session.user),
        },
      });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/v1/auth/logout", async (request, response, next) => {
    try {
      const access = tokenFromRequest(request, cookieName(config.environment, "access"));
      const refresh = tokenFromRequest(request, cookieName(config.environment, "refresh"));
      await auth.logout(access ?? refresh);
      clearSessionCookies(response, config);
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/v1/auth/me", async (request, response, next) => {
    try {
      const user = await auth.currentUser(tokenFromRequest(request, cookieName(config.environment, "access")));
      response.json({ data: { user, redirectPath: redirectPath(user) } });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/v1/auth/permissions", async (request, response, next) => {
    try {
      const user = await auth.currentUser(tokenFromRequest(request, cookieName(config.environment, "access")));
      const tenantId = typeof request.query.tenantId === "string" ? request.query.tenantId : undefined;
      if (tenantId && !user.roles.some((role) => role.tenantId === tenantId)) {
        throw new AuthError("ACCESS_DENIED", 403, "You do not have access to this business.");
      }
      response.json({
        data: {
          permissions: user.permissions.filter((grant) => grant.tenantId === (tenantId ?? null)).map((grant) => grant.key),
        },
      });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/v1/tenants/:tenantId/employees", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      requirePermission(user, "employees.manage", request.params.tenantId);
      response.json({ data: { items: await repository.listEmployees(request.params.tenantId) } });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/v1/admin/users", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      requirePermission(user, "users.create_privileged");
      const body = privilegedUserSchema.parse(request.body);
      const invitation = await auth.createPrivilegedUser({
        actorId: user.id,
        fullName: body.fullName,
        phone: body.phone,
        email: body.email ?? null,
        roleKey: body.roleKey,
        tenantId: body.tenantId ?? null,
        tenantName: body.tenantName ?? null,
        remoteAddress: remoteAddress(request),
      });
      response.status(201).json({ data: invitation });
    } catch (error) {
      next(error);
    }
  });

  app.patch("/api/v1/admin/users/:userId/permissions", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      requirePermission(user, "users.create_privileged");
      const body = globalPermissionsSchema.parse(request.body);
      await auth.updateGlobalPermissions({
        userId: request.params.userId,
        actorId: user.id,
        permissionKeys: [...new Set(body.permissionKeys)],
      });
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.patch("/api/v1/admin/users/:userId/status", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      requirePermission(user, "users.create_privileged");
      const body = accountStatusSchema.parse(request.body);
      await auth.updateAccountStatus({
        userId: request.params.userId,
        actorId: user.id,
        status: body.status,
      });
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/v1/tenants/:tenantId/employees", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      requirePermission(user, "employees.manage", request.params.tenantId);
      const body = employeeCreateSchema.parse(request.body);
      const challenge = await auth.createEmployee({
        tenantId: request.params.tenantId,
        actorId: user.id,
        fullName: body.fullName,
        phone: body.phone,
        email: body.email ?? null,
        jobTitle: body.jobTitle ?? null,
        permissionKeys: [...new Set(body.permissionKeys)],
        remoteAddress: remoteAddress(request),
      });
      response.status(201).json({ data: challenge });
    } catch (error) {
      next(error);
    }
  });

  app.patch("/api/v1/tenants/:tenantId/employees/:userId/permissions", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      requirePermission(user, "employees.manage", request.params.tenantId);
      const body = employeePermissionsSchema.parse(request.body);
      await auth.changeEmployeePermissions({
        tenantId: request.params.tenantId,
        userId: request.params.userId,
        actorId: user.id,
        permissionKeys: [...new Set(body.permissionKeys)],
      });
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.patch("/api/v1/tenants/:tenantId/employees/:userId", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      requirePermission(user, "employees.manage", request.params.tenantId);
      const body = employeeProfileSchema.parse(request.body);
      await auth.updateEmployeeProfile({
        tenantId: request.params.tenantId,
        userId: request.params.userId,
        actorId: user.id,
        ...body,
      });
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.patch("/api/v1/tenants/:tenantId/employees/:userId/status", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      requirePermission(user, "employees.manage", request.params.tenantId);
      const body = employeeStatusSchema.parse(request.body);
      await auth.changeEmployeeStatus({
        tenantId: request.params.tenantId,
        userId: request.params.userId,
        actorId: user.id,
        status: body.status,
      });
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  function businessDatabase(): Database {
    if (!database) throw new BusinessError("BUSINESS_API_UNAVAILABLE", 503, "The business database is not configured.");
    return database;
  }

  if (database) {
    const authenticate = (request: Request) => authenticatedUser(request, auth, config);
    registerDeliveryRoutingRoutes(app, { database, authenticate });
    registerCustomerRoutes(app, { database, authenticate });
    registerWishlistRoutes(app, { database, authenticate });
    registerPlatformFeeRoutes(app, { database, authenticate });
    registerSubscriptionStatusRoutes(app, { database, authenticate });
    registerOnboardingRoutes(app, { database, authenticate });
    registerServiceBookingRoutes(app, { database, authenticate });
    registerOrderHistoryRoutes(app, { database, authenticate });
    registerHotelOwnerRoutes(app, { database, authenticate });
    registerNotificationRoutes(app, { database, authenticate });
    registerOrderFulfilmentRoutes(app, { database, authenticate });
    registerDeliveryPricingRoutes(app, { database, authenticate });
    registerStaffRoutes(app, { database, authenticate });
    registerCodLedgerRoutes(app, { database, authenticate });
    registerCartQuoteRoutes(app, { database, authenticate });
    registerPayoutRoutes(app, { database, authenticate });
    registerMonthlyOrderRoutes(app, { database, authenticate });
    registerBusinessRoutes(app, { database, authenticate });
    registerAdminConsoleRoutes(app, { database, authenticate });
    registerCatalogRoutes(app, { database, authenticate });
    registerModuleRoutes(app, { database, authenticate });
    registerListingApprovalRoutes(app, { database, authenticate });
    registerSiteRoutes(app, { database, authenticate });
  }

  function requireBusinessOwner(user: PublicUser): void {
    if (!user.roles.some((role) => role.key === "business_owner" || role.key === "super_admin")) {
      throw new AuthError("ACCESS_DENIED", 403, "A business owner account is required.");
    }
  }

  app.get("/api/v1/business/categories", async (_request, response, next) => {
    try {
      response.json({ data: { items: await listCategories(businessDatabase()) } });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/v1/business/plans", async (_request, response, next) => {
    try {
      response.json({ data: { items: await listPlans(businessDatabase()) } });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/v1/business/registrations", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      requireBusinessOwner(user);
      const body = z.object({
        name: z.string().min(2).max(160),
        categoryId: z.string().uuid(),
        businessKind: z.enum(["product", "service"]),
        description: z.string().max(2000).nullable().optional(),
      }).strict().parse(request.body);
      const result = await createBusinessDraft(businessDatabase(), user.id, body);
      response.status(201).json({ data: result });
    } catch (error) {
      next(error);
    }
  });

  app.patch("/api/v1/business/registrations/:businessId", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      requireBusinessOwner(user);
      const body = z.record(z.string(), z.unknown()).parse(request.body);
      await updateBusinessDraft(businessDatabase(), request.params.businessId, user.id, body);
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/v1/business/registrations/:businessId", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      requireBusinessOwner(user);
      response.json({ data: await getBusinessRegistration(businessDatabase(), request.params.businessId, user.id) });
    } catch (error) {
      next(error);
    }
  });

  app.put("/api/v1/business/registrations/:businessId/bank", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      requireBusinessOwner(user);
      const body = z.object({
        accountHolderName: z.string().min(1).max(160),
        bankName: z.string().max(160).optional(),
        accountNumber: z.string().regex(/^\d{6,18}$/),
        confirmAccountNumber: z.string(),
        ifsc: z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/i).optional(),
        branchName: z.string().max(160).optional(),
        accountType: z.enum(["savings","current","other"]),
      }).strict().parse(request.body);
      if (body.accountNumber !== body.confirmAccountNumber) {
        throw new BusinessError("BANK_ACCOUNT_MISMATCH", 422, "Account numbers do not match.");
      }
      const owned = await businessDatabase().query("SELECT id FROM businesses WHERE id=$1::uuid AND owner_user_id=$2::uuid", [request.params.businessId, user.id]);
      if (!owned.rowCount) throw new BusinessError("ACCESS_DENIED", 403, "You do not own this business.");
      await businessDatabase().query(
        `INSERT INTO business_bank_accounts
         (business_id,account_holder_name,bank_name,encrypted_account_number,account_number_last_four,ifsc,branch_name,account_type)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (business_id) DO UPDATE SET account_holder_name=EXCLUDED.account_holder_name,
         bank_name=EXCLUDED.bank_name, encrypted_account_number=EXCLUDED.encrypted_account_number,
         account_number_last_four=EXCLUDED.account_number_last_four, ifsc=EXCLUDED.ifsc,
         branch_name=EXCLUDED.branch_name, account_type=EXCLUDED.account_type, updated_at=now()`,
        [request.params.businessId, body.accountHolderName, body.bankName ?? null,
          encryptBankValue(body.accountNumber, config.bankEncryptionKey), body.accountNumber.slice(-4),
          body.ifsc?.toUpperCase() ?? null, body.branchName ?? null, body.accountType],
      );
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/v1/business/registrations/:businessId/submit", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      requireBusinessOwner(user);
      const body = z.object({ planId: z.string().uuid(), termsAccepted: z.literal(true) }).strict().parse(request.body);
      const db = businessDatabase();
      const owned = await db.query<{ status: string; tenant_id: string | null; requested_subdomain: string | null }>(
        "SELECT status,tenant_id,requested_subdomain FROM businesses WHERE id=$1::uuid AND owner_user_id=$2::uuid",
        [request.params.businessId, user.id],
      );
      if (!owned.rowCount) throw new BusinessError("ACCESS_DENIED", 403, "You do not own this business.");
      if (owned.rows[0]!.status !== "draft") throw new BusinessError("INVALID_STATUS", 409, "Registration has already been submitted.");
      const plan = await db.query("SELECT id FROM subscription_plans WHERE id=$1 AND status='active'", [body.planId]);
      if (!plan.rowCount) throw new BusinessError("NOT_FOUND", 404, "Subscription plan not found.");
      await db.transaction(async (executor) => {
        await executor.query("UPDATE businesses SET status='pending_admin_approval', updated_at=now() WHERE id=$1", [request.params.businessId]);
        // "Other" needs an OSS team member to give the business a proper category.
        const category = await executor.query<{ code: string }>(
          "SELECT bc.code FROM businesses b JOIN business_categories bc ON bc.id = b.category_id WHERE b.id = $1",
          [request.params.businessId],
        );
        if (/_other$/.test(category.rows[0]?.code ?? "")) {
          const oss = await executor.query<{ user_id: string }>(
            "SELECT DISTINCT ura.user_id FROM user_role_assignments ura JOIN roles r ON r.id = ura.role_id AND ura.revoked_at IS NULL WHERE r.role_key IN ('super_admin','oss_employee')",
          );
          await notifyUsers(executor, oss.rows.map((row) => String(row.user_id)), {
            kind: "category.other",
            title: "A business chose Other as its category",
            body: "Review its category details and set the right category before approval.",
            link: "/admin",
          });
        }
        await executor.query(
          "INSERT INTO business_status_history (business_id,from_status,to_status,changed_by) VALUES ($1,'draft','pending_admin_approval',$2)",
          [request.params.businessId, user.id],
        );
        if (owned.rows[0]!.requested_subdomain) {
          await executor.query(
            "INSERT INTO business_subdomains (business_id,subdomain,status) VALUES ($1,$2,'reserved') ON CONFLICT (business_id) DO NOTHING",
            [request.params.businessId, normalizeSubdomain(owned.rows[0]!.requested_subdomain)],
          );
        }
        await executor.query(
          "INSERT INTO subscriptions (business_id,plan_id,status) VALUES ($1,$2,'pending') ON CONFLICT DO NOTHING",
          [request.params.businessId, body.planId],
        );
      });
      response.json({ data: { status: "pending_admin_approval", paymentMethod: "cash", amountMinor: 99900, note: "Pay the subscription fee in cash at the OSS office. Approval follows once the cash receipt is recorded." } });
    } catch (error) {
      next(error);
    }
  });

  // Cash is the only subscription payment method. An OSS employee or Super Admin records the receipt here,
  // which activates the subscription and unlocks business approval. The amount must match the plan price.
  app.post("/api/v1/admin/businesses/:businessId/cash-payment", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      if (!user.roles.some((role) => role.key === "super_admin" || role.key === "oss_employee")) {
        throw new AuthError("ACCESS_DENIED", 403, "Super Admin or OSS employee access is required.");
      }
      const body = z.object({
        amountMinor: z.number().int().positive(),
        receiptReference: z.string().trim().min(1).max(120),
      }).strict().parse(request.body);
      const db = businessDatabase();
      const pending = await db.query<{ subscription_id: string; amount_minor: string; status: string; duration_days: number | null }>(
        `SELECT s.id AS subscription_id, p.amount_minor, s.status, p.duration_days
         FROM subscriptions s JOIN subscription_plans p ON p.id = s.plan_id
         WHERE s.business_id = $1::uuid ORDER BY s.created_at DESC LIMIT 1`,
        [request.params.businessId],
      );
      if (!pending.rowCount) throw new BusinessError("NOT_FOUND", 404, "No subscription is waiting for payment for this business.");
      const subscription = pending.rows[0]!;
      if (Number(subscription.amount_minor) !== body.amountMinor) {
        throw new BusinessError("AMOUNT_MISMATCH", 422, "The cash amount must equal the subscription plan price.");
      }
      const idempotencyKey = `cash:${request.params.businessId}:${body.receiptReference}`;
      await db.transaction(async (executor) => {
        const duplicate = await executor.query("SELECT 1 FROM subscription_transactions WHERE idempotency_key = $1", [idempotencyKey]);
        if (duplicate.rowCount) throw new BusinessError("DUPLICATE_PAYMENT", 409, "This cash receipt is already recorded.");
        await executor.query(
          `INSERT INTO subscription_transactions (subscription_id, provider, idempotency_key, amount_minor, currency, status, raw_status)
           VALUES ($1::uuid, 'cash', $2, $3::bigint, 'INR', 'successful', $4)`,
          [subscription.subscription_id, idempotencyKey, body.amountMinor, `received_by:${user.id}`],
        );
        // Each cash receipt covers one billing period. A renewal made before expiry extends the current period.
        const periodDays = subscription.duration_days ?? 30;
        await executor.query(
          `UPDATE subscriptions SET status = 'active', starts_at = COALESCE(starts_at, now()),
             expires_at = GREATEST(COALESCE(expires_at, now()), now()) + make_interval(days => $2::int)
           WHERE id = $1::uuid`,
          [subscription.subscription_id, periodDays],
        );
        await executor.query(
          `INSERT INTO oss_subscription_invoices (business_id, subscription_id, invoice_number, billing_cycle, amount_minor, tax_minor, grand_total_minor, status, due_date, tax_snapshot)
           VALUES ($1::uuid, $2::uuid, $3, 'monthly', $4::bigint, 0, $4::bigint, 'paid', current_date, $5::jsonb)
           ON CONFLICT (invoice_number) DO NOTHING`,
          [request.params.businessId, subscription.subscription_id, `SUB-${Date.now()}-${Math.floor(Math.random() * 1000)}`, body.amountMinor, JSON.stringify({ receiptReference: body.receiptReference, periodDays })],
        );
        await executor.query(
          "INSERT INTO platform_audit_logs (actor_id,action,target_type,target_id,new_value,reason) VALUES ($1,'business.cash_payment_recorded','business',$2,$3,$4)",
          [user.id, request.params.businessId, JSON.stringify({ amountMinor: body.amountMinor }), body.receiptReference],
        );
      });
      response.status(201).json({ data: { status: "recorded", paymentMethod: "cash", amountMinor: body.amountMinor } });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/v1/businesses/:businessId/products", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      requireBusinessOwner(user);
      const owned = await businessDatabase().query(
        "SELECT id FROM businesses WHERE id=$1::uuid AND owner_user_id=$2::uuid",
        [request.params.businessId,user.id],
      );
      if (!owned.rowCount) throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
      const result = await businessDatabase().query(
        "SELECT id,name,slug,sku,description,regular_price_minor,sale_price_minor,tax_percent,status,featured,stock_quantity,low_stock_threshold,(SELECT pi.id FROM product_images pi WHERE pi.product_id=products.id AND pi.content IS NOT NULL ORDER BY pi.sort_order,pi.created_at LIMIT 1) AS image_id,created_at FROM products WHERE business_id=$1 ORDER BY created_at DESC",
        [request.params.businessId],
      );
      response.json({ data:{items:result.rows} });
    } catch(error){next(error);}
  });

  app.post("/api/v1/businesses/:businessId/products", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      requireBusinessOwner(user);
      const body = z.object({
        name:z.string().min(1).max(160),
        description:z.string().max(5000).nullable().optional(),
        sku:z.string().max(80).nullable().optional(),
        regularPriceMinor:z.number().int().nonnegative(),
        salePriceMinor:z.number().int().nonnegative().nullable().optional(),
        taxPercent:z.number().min(0).max(100).default(0),
        status:z.enum(["draft","active","inactive","archived"]).default("draft"),
        featured:z.boolean().default(false),
        specifications:z.record(z.string(),z.unknown()).default({}),
        tags:z.array(z.string().max(60)).max(30).default([]),
      }).strict().parse(request.body);
      const db=businessDatabase();
      const owned=await db.query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[request.params.businessId]);
      if(!owned.rowCount) throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
      if(String(owned.rows[0]!.owner_user_id).trim()!==String(user.id).trim()) throw new BusinessError("ACCESS_DENIED",403,"The authenticated account does not own this business.");
      const slug=body.name.toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
      const result=await db.query<{id:string}>(
        `INSERT INTO products
         (business_id,name,slug,description,sku,regular_price_minor,sale_price_minor,tax_percent,status,featured,specifications,tags)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
        [request.params.businessId,body.name,slug,body.description??null,body.sku??null,body.regularPriceMinor,
          body.salePriceMinor??null,body.taxPercent,body.status,body.featured,JSON.stringify(body.specifications),body.tags],
      );
      response.status(201).json({data:{id:result.rows[0]!.id}});
    } catch(error){next(error);}
  });

  app.patch("/api/v1/businesses/:businessId/products/:productId", async (request, response, next) => {
    try {
      const user=await authenticatedUser(request,auth,config);
      requireBusinessOwner(user);
      const body=z.record(z.string(),z.unknown()).parse(request.body);
      const allowed=new Set(["name","description","sku","regularPriceMinor","salePriceMinor","taxPercent","status","featured","specifications","tags","stockQuantity","lowStockThreshold"]);
      const fields=Object.keys(body).filter((key)=>allowed.has(key));
      if(!fields.length) throw new BusinessError("VALIDATION_FAILED",422,"No supported product fields were supplied.");
      const columns:Record<string,string>={name:"name",description:"description",sku:"sku",regularPriceMinor:"regular_price_minor",salePriceMinor:"sale_price_minor",taxPercent:"tax_percent",status:"status",featured:"featured",specifications:"specifications",tags:"tags",stockQuantity:"stock_quantity",lowStockThreshold:"low_stock_threshold"};
      const db=businessDatabase();
      const owned=await db.query(
        "SELECT p.id FROM products p JOIN businesses b ON b.id=p.business_id WHERE p.id=$1 AND p.business_id=$2 AND b.owner_user_id=$3",
        [request.params.productId,request.params.businessId,user.id],
      );
      if(!owned.rowCount) throw new BusinessError("ACCESS_DENIED",403,"You do not own this product.");
      const values:[unknown,...unknown[]]=[request.params.productId];
      const sets=fields.map((field,index)=>{
        values.push(field==="specifications"?JSON.stringify(body[field]):body[field]);
        return `${columns[field]}=$${index+2}`;
      });
      await db.query(`UPDATE products SET ${sets.join(",")},updated_at=now() WHERE id=$1`,values);
      response.status(204).end();
    } catch(error){next(error);}
  });

  app.post("/api/v1/businesses/:businessId/products/:productId/archive", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      requireBusinessOwner(user);
      const db=businessDatabase();
      const result=await db.query(
        "UPDATE products p SET status='archived',updated_at=now() FROM businesses b WHERE p.id=$1 AND p.business_id=$2 AND b.id=p.business_id AND b.owner_user_id=$3",
        [request.params.productId,request.params.businessId,user.id],
      );
      if(!result.rowCount) throw new BusinessError("ACCESS_DENIED",403,"You do not own this product.");
      response.status(204).end();
    }catch(error){next(error);}
  });

  app.get("/api/v1/websites/templates", async (_request, response, next) => {
    try {
      const result = await businessDatabase().query(
        "SELECT id,name,category,description,schema_version,business_kind,layout,accent FROM website_templates WHERE active=true ORDER BY category,name",
      );
      response.json({ data: { items: result.rows } });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/v1/businesses/:businessId/website", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      requireBusinessOwner(user);
      const owned = await businessDatabase().query(
        "SELECT id FROM businesses WHERE id=$1 AND owner_user_id=$2",
        [request.params.businessId,user.id],
      );
      if (!owned.rowCount) throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
      const result = await businessDatabase().query(
        "SELECT id,business_id,template_id,draft_configuration,published_configuration,draft_version,published_version,status,last_saved_at,last_published_at FROM websites WHERE business_id=$1",
        [request.params.businessId],
      );
      response.json({ data: result.rows[0] ?? null });
    } catch (error) { next(error); }
  });

  app.put("/api/v1/businesses/:businessId/website/template", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      requireBusinessOwner(user);
      const body = z.object({ templateId:z.string().min(1).max(80) }).strict().parse(request.body);
      const db = businessDatabase();
      const owned=await db.query<{business_kind:string}>("SELECT business_kind FROM businesses WHERE id=$1::uuid AND owner_user_id=$2::uuid",[request.params.businessId,user.id]);
      if (!owned.rowCount) throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
      const template = await db.query<{business_kind:string|null}>("SELECT business_kind FROM website_templates WHERE id=$1 AND active=true",[body.templateId]);
      if (!template.rowCount) throw new BusinessError("NOT_FOUND",404,"Template not found.");
      const kind=template.rows[0]!.business_kind;
      if (kind && kind !== owned.rows[0]!.business_kind) {
        throw new BusinessError("VALIDATION_FAILED",422,kind==="service"?"This template is for service businesses.":"This template is for product businesses.");
      }
      await db.query(
        `INSERT INTO websites (business_id,template_id,draft_configuration,status,last_saved_at)
         VALUES ($1,$2,'{}'::jsonb,'draft',now())
         ON CONFLICT (business_id) DO UPDATE SET template_id=EXCLUDED.template_id,draft_version=websites.draft_version+1,
         updated_at=now(),last_saved_at=now()`,
        [request.params.businessId,body.templateId],
      );
      response.status(204).end();
    } catch (error) { next(error); }
  });

  app.put("/api/v1/businesses/:businessId/website/draft", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      requireBusinessOwner(user);
      const body = z.object({ configuration:z.record(z.string(),z.unknown()) }).strict().parse(request.body);
      const db = businessDatabase();
      const owned = await db.query("SELECT id FROM businesses WHERE id=$1 AND owner_user_id=$2",[request.params.businessId,user.id]);
      if (!owned.rowCount) throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
      const updated = await db.query(
        "UPDATE websites SET draft_configuration=$2,draft_version=draft_version+1,last_saved_at=now(),updated_at=now(),status='draft' WHERE business_id=$1",
        [request.params.businessId,JSON.stringify(body.configuration)],
      );
      if (!updated.rowCount) throw new BusinessError("NOT_FOUND",404,"Select a template before saving a draft.");
      response.status(204).end();
    } catch (error) { next(error); }
  });

  app.post("/api/v1/businesses/:businessId/website/publish", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      requireBusinessOwner(user);
      const db = businessDatabase();
      const owned = await db.query("SELECT id FROM businesses WHERE id=$1 AND owner_user_id=$2",[request.params.businessId,user.id]);
      if (!owned.rowCount) throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
      const website = await db.query<{id:string;draft_configuration:unknown;draft_version:number}>(
        "SELECT id,draft_configuration,draft_version FROM websites WHERE business_id=$1",
        [request.params.businessId],
      );
      if (!website.rowCount) throw new BusinessError("NOT_FOUND",404,"Website not found.");
      await db.transaction(async (executor) => {
        await executor.query(
          "UPDATE websites SET published_configuration=draft_configuration,published_version=draft_version,last_published_at=now(),status='published',updated_at=now() WHERE id=$1",
          [website.rows[0]!.id],
        );
        await executor.query(
          "INSERT INTO website_publication_history (website_id,version,configuration,published_by) VALUES ($1,$2,$3,$4)",
          [website.rows[0]!.id,website.rows[0]!.draft_version,JSON.stringify(website.rows[0]!.draft_configuration),user.id],
        );
      });
      response.status(204).end();
    } catch (error) { next(error); }
  });

  app.get("/api/v1/marketplace/products", async (request,response,next)=>{
    try{
      const search=typeof request.query.search==="string"?`%${request.query.search}%`:null;
      const pinCode=typeof request.query.pinCode==="string"&&/^[0-9]{6}$/.test(request.query.pinCode)?request.query.pinCode:null;
      const result=await businessDatabase().query(
        `SELECT p.id,p.business_id,p.name,p.slug,p.description,p.sku,p.regular_price_minor,p.sale_price_minor,p.tax_percent,p.status,p.featured,b.name AS business_name,
                (SELECT pi.id FROM product_images pi WHERE pi.product_id=p.id AND pi.content IS NOT NULL ORDER BY pi.sort_order,pi.created_at LIMIT 1) AS image_id,
                (SELECT COUNT(*)::int FROM product_variants pv WHERE pv.product_id=p.id AND pv.active=true) AS variant_count
         FROM products p JOIN businesses b ON b.id=p.business_id
         WHERE p.status='active' AND ($1::text IS NULL OR p.name ILIKE $1 OR p.description ILIKE $1)
           AND ($2::text IS NULL OR EXISTS (
             SELECT 1 FROM business_delivery_pincodes d WHERE d.business_id=p.business_id AND d.pin_code=$2 AND d.active))
         ORDER BY p.featured DESC,p.created_at DESC LIMIT 100`,
        [search,pinCode],
      );
      response.json({data:{items:result.rows}});
    }catch(error){next(error);}
  });

  app.get("/api/v1/marketplace/products/:productId", async (request,response,next)=>{
    try{
      const result=await businessDatabase().query(
        `SELECT p.*,b.name AS business_name FROM products p JOIN businesses b ON b.id=p.business_id
         WHERE p.id=$1 AND p.status='active'`,
        [request.params.productId],
      );
      if(!result.rowCount) throw new BusinessError("NOT_FOUND",404,"Product not found.");
      response.json({data:result.rows[0]});
    }catch(error){next(error);}
  });

  app.post("/api/v1/cart/items", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      if(!user.roles.some((role)=>role.key==="customer")) throw new AuthError("ACCESS_DENIED",403,"Customer account required.");
      const body=z.object({businessId:z.string().uuid(),productId:z.string().uuid(),variantId:z.string().uuid().nullable().optional(),quantity:z.number().int().min(1).max(99)}).strict().parse(request.body);
      const db=businessDatabase();
      const product=await db.query<{id:string;regular_price_minor:number;sale_price_minor:number|null;stock_quantity:number;status:string;business_id:string}>(
        "SELECT id,regular_price_minor,sale_price_minor,stock_quantity,status,business_id FROM products WHERE id=$1",
        [body.productId],
      );
      if(!product.rowCount || product.rows[0]!.business_id!==body.businessId || product.rows[0]!.status!=="active") throw new BusinessError("NOT_AVAILABLE",409,"Product is unavailable.");
      let available=product.rows[0]!.stock_quantity;
      if(body.variantId){
        const variant=await db.query<{stock_quantity:number;active:boolean}>("SELECT stock_quantity,active FROM product_variants WHERE id=$1 AND product_id=$2",[body.variantId,body.productId]);
        if(!variant.rowCount || !variant.rows[0]!.active) throw new BusinessError("NOT_AVAILABLE",409,"Variant is unavailable.");
        available=variant.rows[0]!.stock_quantity;
      }
      if(available<body.quantity) throw new BusinessError("OUT_OF_STOCK",409,"Requested quantity is not available.");
      await db.transaction(async(executor)=>{
        const cart=await executor.query<{id:string}>(
          "INSERT INTO carts(customer_id,business_id) VALUES ($1,$2) ON CONFLICT (customer_id,business_id) DO UPDATE SET updated_at=now() RETURNING id",
          [user.id,body.businessId],
        );
        await executor.query(
          `INSERT INTO cart_items(cart_id,product_id,variant_id,quantity) VALUES ($1,$2,$3,$4)
           ON CONFLICT (cart_id,product_id,variant_id) DO UPDATE SET quantity=LEAST(EXCLUDED.quantity+cart_items.quantity,99)`,
          [cart.rows[0]!.id,body.productId,body.variantId??null,body.quantity],
        );
      });
      response.status(204).end();
    }catch(error){next(error);}
  });

  app.get("/api/v1/accounting/accounts", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const businessId=typeof request.query.businessId==="string"?request.query.businessId:"";
      if(!businessId) throw new BusinessError("VALIDATION_FAILED",422,"businessId is required.");
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[businessId]);
      if(!owned.rowCount || String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
      const accounts=await businessDatabase().query("SELECT id,code,name,account_type,parent_id,opening_balance_minor,active FROM accounting_accounts WHERE business_id=$1 ORDER BY code",[businessId]);
      response.json({data:{items:accounts.rows}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/accounting/accounts", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({businessId:z.string().uuid(),code:z.string().min(1).max(30),name:z.string().min(1).max(160),accountType:z.enum(["asset","liability","equity","income","expense"]),parentId:z.string().uuid().nullable().optional(),openingBalanceMinor:z.number().int().default(0)}).strict().parse(request.body);
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[body.businessId]);
      if(!owned.rowCount || String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
      const result=await businessDatabase().query<{id:string}>(
        "INSERT INTO accounting_accounts (business_id,code,name,account_type,parent_id,opening_balance_minor) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
        [body.businessId,body.code,body.name,body.accountType,body.parentId??null,body.openingBalanceMinor],
      );
      response.status(201).json({data:{id:result.rows[0]!.id}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/accounting/journal-entries", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({
        businessId:z.string().uuid(),entryNumber:z.string().min(1).max(80),entryDate:z.string().date(),
        description:z.string().min(1).max(500),sourceModule:z.string().max(80).nullable().optional(),
        sourceReference:z.string().max(160).nullable().optional(),idempotencyKey:z.string().max(160).nullable().optional(),
        lines:z.array(z.object({accountId:z.string().uuid(),debitMinor:z.number().int().nonnegative().default(0),creditMinor:z.number().int().nonnegative().default(0),memo:z.string().max(240).nullable().optional()})).min(2),
      }).strict().parse(request.body);
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[body.businessId]);
      if(!owned.rowCount || String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
      if(body.lines.some((line)=> (line.debitMinor>0 && line.creditMinor>0)||(line.debitMinor===0 && line.creditMinor===0))) throw new BusinessError("INVALID_JOURNAL_LINE",422,"Each line must have debit or credit, but not both.");
      const debit=body.lines.reduce((sum,line)=>sum+line.debitMinor,0);
      const credit=body.lines.reduce((sum,line)=>sum+line.creditMinor,0);
      if(debit!==credit) throw new BusinessError("UNBALANCED_JOURNAL",422,"Total debits and credits must be equal.");
      const db=businessDatabase();
      const existing=body.idempotencyKey?await db.query("SELECT id FROM accounting_journal_entries WHERE business_id=$1 AND idempotency_key=$2",[body.businessId,body.idempotencyKey]):{rowCount:0};
      if(existing.rowCount) throw new BusinessError("IDEMPOTENCY_CONFLICT",409,"An entry with this idempotency key already exists.");
      const result=await db.transaction(async(executor)=>{
        const entry=await executor.query<{id:string}>(
          "INSERT INTO accounting_journal_entries (business_id,entry_number,entry_date,description,source_module,source_reference,idempotency_key,created_by,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'draft') RETURNING id",
          [body.businessId,body.entryNumber,body.entryDate,body.description,body.sourceModule??null,body.sourceReference??null,body.idempotencyKey??null,user.id],
        );
        for(const line of body.lines){
          await executor.query(
            "INSERT INTO accounting_journal_lines (entry_id,account_id,debit_minor,credit_minor,memo) VALUES ($1,$2,$3,$4,$5)",
            [entry.rows[0]!.id,line.accountId,line.debitMinor,line.creditMinor,line.memo??null],
          );
        }
        return entry.rows[0]!;
      });
      response.status(201).json({data:{id:result.id,status:"draft"}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/accounting/journal-entries/:entryId/post", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({businessId:z.string().uuid()}).strict().parse(request.body);
      const db=businessDatabase();
      const owned=await db.query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[body.businessId]);
      if(!owned.rowCount || String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
      const entry=await db.query<{id:string;status:string;business_id:string}>("SELECT id,status,business_id FROM accounting_journal_entries WHERE id=$1",[request.params.entryId]);
      if(!entry.rowCount || entry.rows[0]!.business_id!==body.businessId) throw new BusinessError("NOT_FOUND",404,"Journal entry not found.");
      if(entry.rows[0]!.status==="posted") throw new BusinessError("ALREADY_POSTED",409,"Journal entry is already posted.");
      if(entry.rows[0]!.status==="reversed") throw new BusinessError("INVALID_STATUS",409,"Journal entry is reversed.");
      const lines=await db.query<{debit_minor:number;credit_minor:number}>("SELECT debit_minor,credit_minor FROM accounting_journal_lines WHERE entry_id=$1",[request.params.entryId]);
      const debit=lines.rows.reduce((sum,line)=>sum+Number(line.debit_minor),0);
      const credit=lines.rows.reduce((sum,line)=>sum+Number(line.credit_minor),0);
      if(debit!==credit || !lines.rowCount) throw new BusinessError("UNBALANCED_JOURNAL",422,"Only balanced journal entries can be posted.");
      await db.transaction(async(executor)=>{
        await executor.query("UPDATE accounting_journal_entries SET status='posted',posting_date=now(),posted_by=$2 WHERE id=$1",[request.params.entryId,user.id]);
        await executor.query("INSERT INTO accounting_audit (business_id,actor_id,action,reference_id) VALUES ($1,$2,'journal.post',$3)",[body.businessId,user.id,request.params.entryId]);
      });
      response.status(204).end();
    }catch(error){next(error);}
  });

  app.get("/api/v1/accounting/trial-balance", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const businessId=typeof request.query.businessId==="string"?request.query.businessId:"";
      if(!businessId) throw new BusinessError("VALIDATION_FAILED",422,"businessId is required.");
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[businessId]);
      if(!owned.rowCount || String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
      const result=await businessDatabase().query(
        `SELECT a.id,a.code,a.name,a.account_type,
                COALESCE(SUM(l.debit_minor) FILTER (WHERE e.status='posted'),0) AS debit_minor,
                COALESCE(SUM(l.credit_minor) FILTER (WHERE e.status='posted'),0) AS credit_minor
         FROM accounting_accounts a
         LEFT JOIN accounting_journal_lines l ON l.account_id=a.id
         LEFT JOIN accounting_journal_entries e ON e.id=l.entry_id
         WHERE a.business_id=$1 GROUP BY a.id ORDER BY a.code`,
        [businessId],
      );
      response.json({data:{items:result.rows}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/accounting/suppliers", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({businessId:z.string().uuid(),name:z.string().min(1).max(160),businessName:z.string().max(160).nullable().optional(),contactPerson:z.string().max(160).nullable().optional(),phone:z.string().max(40).nullable().optional(),email:z.string().email().nullable().optional(),address:z.string().max(500).nullable().optional(),gstin:z.string().max(15).nullable().optional(),pan:z.string().max(10).nullable().optional(),paymentTerms:z.string().max(160).nullable().optional(),openingBalanceMinor:z.number().int().default(0)}).strict().parse(request.body);
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[body.businessId]);
      if(!owned.rowCount || String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
      const result=await businessDatabase().query<{id:string}>(
        "INSERT INTO suppliers (business_id,name,business_name,contact_person,phone,email,address,gstin,pan,payment_terms,opening_balance_minor) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id",
        [body.businessId,body.name,body.businessName??null,body.contactPerson??null,body.phone??null,body.email??null,body.address??null,body.gstin??null,body.pan??null,body.paymentTerms??null,body.openingBalanceMinor],
      );
      response.status(201).json({data:{id:result.rows[0]!.id}});
    }catch(error){next(error);}
  });

  app.get("/api/v1/accounting/suppliers", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const businessId=typeof request.query.businessId==="string"?request.query.businessId:"";
      if(!businessId) throw new BusinessError("VALIDATION_FAILED",422,"businessId is required.");
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[businessId]);
      if(!owned.rowCount || String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
      const result=await businessDatabase().query("SELECT id,name,business_name,contact_person,phone,email,status,opening_balance_minor FROM suppliers WHERE business_id=$1 ORDER BY name",[businessId]);
      response.json({data:{items:result.rows}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/services", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({
        businessId:z.string().uuid(),name:z.string().min(1).max(160),description:z.string().max(5000).nullable().optional(),
        pricingType:z.enum(["fixed","hourly","visit","starting","quotation"]).default("fixed"),
        regularPriceMinor:z.number().int().nonnegative().nullable().optional(),salePriceMinor:z.number().int().nonnegative().nullable().optional(),
        durationMinutes:z.number().int().min(15).max(1440),location:z.string().max(240).nullable().optional(),
        cancellationPolicy:z.string().max(1000).nullable().optional(),
      }).strict().parse(request.body);
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[body.businessId]);
      if(!owned.rowCount || String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
      const slug=body.name.toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
      const result=await businessDatabase().query<{id:string}>(
        `INSERT INTO services (business_id,name,slug,description,pricing_type,regular_price_minor,sale_price_minor,duration_minutes,location,cancellation_policy,status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'draft') RETURNING id`,
        [body.businessId,body.name,slug,body.description??null,body.pricingType,body.regularPriceMinor??null,body.salePriceMinor??null,body.durationMinutes,body.location??null,body.cancellationPolicy??null],
      );
      response.status(201).json({data:{id:result.rows[0]!.id}});
    }catch(error){next(error);}
  });

  app.get("/api/v1/services", async (request,response,next)=>{
    try{
      const businessId=typeof request.query.businessId==="string"?request.query.businessId:undefined;
      if(businessId){
        const result=await businessDatabase().query("SELECT * FROM services WHERE business_id=$1 ORDER BY name",[businessId]);
        response.json({data:{items:result.rows}});
      }else{
        const result=await businessDatabase().query("SELECT s.*,b.name AS business_name FROM services s JOIN businesses b ON b.id=s.business_id WHERE s.status='active' AND s.approval_status='approved' ORDER BY s.name");
        response.json({data:{items:result.rows}});
      }
    }catch(error){next(error);}
  });

  app.post("/api/v1/service-providers", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({businessId:z.string().uuid(),name:z.string().min(1).max(160),description:z.string().max(2000).nullable().optional(),skills:z.array(z.string().max(80)).max(30).default([]),experience:z.string().max(240).nullable().optional(),phone:z.string().max(40).nullable().optional()}).strict().parse(request.body);
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[body.businessId]);
      if(!owned.rowCount || String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
      const result=await businessDatabase().query<{id:string}>(
        "INSERT INTO service_providers (business_id,name,description,skills,experience,phone) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
        [body.businessId,body.name,body.description??null,body.skills,body.experience??null,body.phone??null],
      );
      response.status(201).json({data:{id:result.rows[0]!.id}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/services/:serviceId/providers/:providerId", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const service=await businessDatabase().query<{business_id:string}>("SELECT business_id FROM services WHERE id=$1",[request.params.serviceId]);
      if(!service.rowCount) throw new BusinessError("NOT_FOUND",404,"Service not found.");
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[service.rows[0]!.business_id]);
      if(!owned.rowCount || String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
      const provider=await businessDatabase().query("SELECT id FROM service_providers WHERE id=$1 AND business_id=$2",[request.params.providerId,service.rows[0]!.business_id]);
      if(!provider.rowCount) throw new BusinessError("NOT_FOUND",404,"Provider not found in this business.");
      await businessDatabase().query("INSERT INTO service_provider_assignments (service_id,provider_id) VALUES ($1,$2) ON CONFLICT DO NOTHING",[request.params.serviceId,request.params.providerId]);
      response.status(204).end();
    }catch(error){next(error);}
  });

  app.post("/api/v1/service-providers/:providerId/schedules", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({weekday:z.number().int().min(0).max(6),startTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),endTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),breakStart:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),breakEnd:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional()}).strict().parse(request.body);
      const provider=await businessDatabase().query<{business_id:string}>("SELECT business_id FROM service_providers WHERE id=$1",[request.params.providerId]);
      if(!provider.rowCount) throw new BusinessError("NOT_FOUND",404,"Provider not found.");
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[provider.rows[0]!.business_id]);
      if(!owned.rowCount || String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
      await businessDatabase().query(
        "INSERT INTO service_schedules (provider_id,weekday,start_time,end_time,break_start,break_end) VALUES ($1,$2,$3,$4,$5,$6)",
        [request.params.providerId,body.weekday,body.startTime,body.endTime,body.breakStart??null,body.breakEnd??null],
      );
      response.status(201).json({data:{providerId:request.params.providerId}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/service-appointments", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      if(!user.roles.some((role)=>role.key==="customer")) throw new AuthError("ACCESS_DENIED",403,"Customer account required.");
      const body=z.object({serviceId:z.string().uuid(),providerId:z.string().uuid(),startsAt:z.string().datetime({offset:true}),notes:z.string().max(1000).nullable().optional()}).strict().parse(request.body);
      const db=businessDatabase();
      const service=await db.query<{id:string;business_id:string;duration_minutes:number;regular_price_minor:number|null;sale_price_minor:number|null}>(
        "SELECT id,business_id,duration_minutes,regular_price_minor,sale_price_minor FROM services WHERE id=$1 AND status='active'",
        [body.serviceId],
      );
      if(!service.rowCount) throw new BusinessError("NOT_AVAILABLE",409,"Service is unavailable.");
      const assigned=await db.query("SELECT 1 FROM service_provider_assignments WHERE service_id=$1 AND provider_id=$2",[body.serviceId,body.providerId]);
      if(!assigned.rowCount) throw new BusinessError("NOT_AVAILABLE",409,"Provider is not assigned to this service.");
      const provider=await db.query<{business_id:string}>("SELECT business_id FROM service_providers WHERE id=$1 AND active=true",[body.providerId]);
      if(!provider.rowCount || provider.rows[0]!.business_id!==service.rows[0]!.business_id) throw new BusinessError("NOT_AVAILABLE",409,"Provider is unavailable.");
      const start=new Date(body.startsAt);
      if(Number.isNaN(start.getTime()) || start.getTime()<=Date.now()) throw new BusinessError("INVALID_SLOT",422,"Appointment start must be in the future.");
      const end=new Date(start.getTime()+service.rows[0]!.duration_minutes*60_000);
      // Schedules are in India time, so the weekday and minutes are read at UTC+5:30.
      const weekday=new Date(start.getTime()+330*60000).getUTCDay();
      const schedules=await db.query<{start_time:string;end_time:string;break_start:string|null;break_end:string|null}>(
        "SELECT start_time,end_time,break_start,break_end FROM service_schedules WHERE provider_id=$1 AND weekday=$2",
        [body.providerId,weekday],
      );
      if(!schedules.rowCount) throw new BusinessError("NO_AVAILABILITY",409,"Provider has no schedule for this day.");
      const minutes=(date:Date)=>{const ist=new Date(date.getTime()+330*60000);return ist.getUTCHours()*60+ist.getUTCMinutes();};
      const timeMinutes=(value:string)=>{const [h,m]=value.split(":").map(Number);return h!*60+m!;};
      const startMinute=minutes(start), endMinute=minutes(end);
      const fits=schedules.rows.some((schedule)=>{
        if(startMinute<timeMinutes(schedule.start_time)||endMinute>timeMinutes(schedule.end_time)) return false;
        if(schedule.break_start&&schedule.break_end&&startMinute<timeMinutes(schedule.break_end)&&endMinute>timeMinutes(schedule.break_start)) return false;
        return true;
      });
      if(!fits) throw new BusinessError("INVALID_SLOT",409,"Selected time is outside provider availability.");
      const blocks=await db.query<{starts_at:string;ends_at:string}>("SELECT starts_at,ends_at FROM service_blocks WHERE provider_id=$1",[body.providerId]);
      if(blocks.rows.some((block)=>start<new Date(block.ends_at)&&end>new Date(block.starts_at))) throw new BusinessError("BLOCKED_SLOT",409,"Selected time is blocked.");
      const appointments=await db.query<{starts_at:string;ends_at:string}>(
        "SELECT starts_at,ends_at FROM service_appointments WHERE provider_id=$1 AND status IN ('pending','confirmed')",
        [body.providerId],
      );
      if(appointments.rows.some((appointment)=>start<new Date(appointment.ends_at)&&end>new Date(appointment.starts_at))) throw new BusinessError("SLOT_CONFLICT",409,"Selected time is already booked.");
      const result=await db.query<{id:string}>(
        `INSERT INTO service_appointments (business_id,service_id,provider_id,customer_id,starts_at,ends_at,status,amount_minor,notes,channel)
         VALUES ($1,$2,$3,$4,$5,$6,'pending',$7,$8,$9) RETURNING id`,
        [service.rows[0]!.business_id,body.serviceId,body.providerId,user.id,start.toISOString(),end.toISOString(),service.rows[0]!.sale_price_minor??service.rows[0]!.regular_price_minor??null,body.notes??null,channelFor(request.hostname)],
      );
      response.status(201).json({data:{id:result.rows[0]!.id,status:"pending",startsAt:start.toISOString(),endsAt:end.toISOString()}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/bus-operators", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({businessId:z.string().uuid(),operatorName:z.string().min(1).max(160),contactPhone:z.string().max(40).nullable().optional(),contactEmail:z.string().email().nullable().optional(),address:z.string().max(500).nullable().optional()}).strict().parse(request.body);
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[body.businessId]);
      if(!owned.rowCount||String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
      const result=await businessDatabase().query<{id:string}>(
        "INSERT INTO bus_operators (business_id,operator_name,contact_phone,contact_email,address,status) VALUES ($1,$2,$3,$4,$5,'draft') ON CONFLICT (business_id) DO UPDATE SET operator_name=EXCLUDED.operator_name,contact_phone=EXCLUDED.contact_phone,contact_email=EXCLUDED.contact_email,address=EXCLUDED.address,updated_at=now() RETURNING id",
        [body.businessId,body.operatorName,body.contactPhone??null,body.contactEmail??null,body.address??null],
      );
      response.status(201).json({data:{id:result.rows[0]!.id,status:"draft"}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/bus-operators/:operatorId/buses", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({registrationNumber:z.string().min(1).max(40),displayName:z.string().min(1).max(160),busType:z.string().min(1).max(80),capacity:z.number().int().min(1).max(200),amenities:z.array(z.string().max(80)).default([]),seatLayout:z.record(z.string(),z.unknown()).default({})}).strict().parse(request.body);
      const operator=await businessDatabase().query<{business_id:string}>("SELECT business_id FROM bus_operators WHERE id=$1",[request.params.operatorId]);
      if(!operator.rowCount) throw new BusinessError("NOT_FOUND",404,"Operator not found.");
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[operator.rows[0]!.business_id]);
      if(!owned.rowCount||String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this operator.");
      const result=await businessDatabase().query<{id:string}>(
        "INSERT INTO buses (operator_id,registration_number,display_name,bus_type,capacity,amenities,seat_layout) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id",
        [request.params.operatorId,body.registrationNumber.toUpperCase(),body.displayName,body.busType,body.capacity,JSON.stringify(body.amenities),JSON.stringify(body.seatLayout)],
      );
      response.status(201).json({data:{id:result.rows[0]!.id}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/buses/:busId/seats", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({seats:z.array(z.object({seatCode:z.string().min(1).max(20),seatType:z.enum(["seater","sleeper"]).default("seater"),berth:z.enum(["upper","lower"]).nullable().optional(),rowNumber:z.number().int().nullable().optional(),columnNumber:z.number().int().nullable().optional(),available:z.boolean().default(true),fareMinor:z.number().int().nonnegative().default(0)})).min(1).max(200)}).strict().parse(request.body);
      const bus=await businessDatabase().query<{operator_id:string}>("SELECT operator_id FROM buses WHERE id=$1",[request.params.busId]);
      if(!bus.rowCount) throw new BusinessError("NOT_FOUND",404,"Bus not found.");
      const operator=await businessDatabase().query<{business_id:string}>("SELECT business_id FROM bus_operators WHERE id=$1",[bus.rows[0]!.operator_id]);
      if(!operator.rowCount) throw new BusinessError("NOT_FOUND",404,"Operator not found.");
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[operator.rows[0]!.business_id]);
      if(!owned.rowCount||String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this bus.");
      await businessDatabase().transaction(async(executor)=>{
        for(const seat of body.seats){
          await executor.query(
            "INSERT INTO bus_seats (bus_id,seat_code,seat_type,berth,row_number,column_number,available,fare_minor) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (bus_id,seat_code) DO UPDATE SET seat_type=EXCLUDED.seat_type,berth=EXCLUDED.berth,row_number=EXCLUDED.row_number,column_number=EXCLUDED.column_number,available=EXCLUDED.available,fare_minor=EXCLUDED.fare_minor",
            [request.params.busId,seat.seatCode,seat.seatType,seat.berth??null,seat.rowNumber??null,seat.columnNumber??null,seat.available,seat.fareMinor],
          );
        }
      });
      response.status(204).end();
    }catch(error){next(error);}
  });

  app.post("/api/v1/bus-operators/:operatorId/routes", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({name:z.string().min(1).max(160),origin:z.string().min(1).max(160),destination:z.string().min(1).max(160),distanceKm:z.number().nonnegative().nullable().optional(),durationMinutes:z.number().int().positive().nullable().optional(),stops:z.array(z.object({name:z.string().min(1).max(160),stopType:z.enum(["origin","boarding","drop","stop","destination"]),offsetMinutes:z.number().int().nonnegative(),instructions:z.string().max(500).nullable().optional()})).min(2).max(40)}).strict().parse(request.body);
      const operator=await businessDatabase().query<{business_id:string}>("SELECT business_id FROM bus_operators WHERE id=$1",[request.params.operatorId]);
      if(!operator.rowCount) throw new BusinessError("NOT_FOUND",404,"Operator not found.");
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[operator.rows[0]!.business_id]);
      if(!owned.rowCount||String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this operator.");
      const result=await businessDatabase().transaction(async(executor)=>{
        const route=await executor.query<{id:string}>(
          "INSERT INTO bus_routes (operator_id,name,origin,destination,distance_km,duration_minutes) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
          [request.params.operatorId,body.name,body.origin,body.destination,body.distanceKm??null,body.durationMinutes??null],
        );
        for(let index=0;index<body.stops.length;index++){
          const stop=body.stops[index]!;
          await executor.query(
            "INSERT INTO bus_route_stops (route_id,name,stop_type,sequence_number,offset_minutes,instructions) VALUES ($1,$2,$3,$4,$5,$6)",
            [route.rows[0]!.id,stop.name,stop.stopType,index+1,stop.offsetMinutes,stop.instructions??null],
          );
        }
        return route.rows[0]!;
      });
      response.status(201).json({data:{id:result.id}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/bus-operators/:operatorId/schedules", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({routeId:z.string().uuid(),busId:z.string().uuid(),departureAt:z.string().datetime({offset:true}),arrivalAt:z.string().datetime({offset:true}),bookingOpensAt:z.string().datetime({offset:true}).nullable().optional(),bookingClosesAt:z.string().datetime({offset:true}).nullable().optional(),recurringRule:z.string().max(200).nullable().optional(),publish:z.boolean().default(false)}).strict().parse(request.body);
      const operator=await businessDatabase().query<{business_id:string}>("SELECT business_id FROM bus_operators WHERE id=$1",[request.params.operatorId]);
      if(!operator.rowCount) throw new BusinessError("NOT_FOUND",404,"Operator not found.");
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[operator.rows[0]!.business_id]);
      if(!owned.rowCount||String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this operator.");
      const route=await businessDatabase().query("SELECT id FROM bus_routes WHERE id=$1 AND operator_id=$2",[body.routeId,request.params.operatorId]);
      if(!route.rowCount) throw new BusinessError("NOT_FOUND",404,"Route not found for this operator.");
      const bus=await businessDatabase().query("SELECT id FROM buses WHERE id=$1 AND operator_id=$2 AND active=true",[body.busId,request.params.operatorId]);
      if(!bus.rowCount) throw new BusinessError("NOT_FOUND",404,"Bus not found or inactive.");
      const departure=new Date(body.departureAt),arrival=new Date(body.arrivalAt);
      if(Number.isNaN(departure.getTime())||Number.isNaN(arrival.getTime())||arrival<=departure) throw new BusinessError("INVALID_SCHEDULE",422,"Arrival must be after departure.");
      const conflict=await businessDatabase().query(
        "SELECT id FROM bus_schedules WHERE bus_id=$1 AND status!='cancelled' AND departure_at<$2 AND arrival_at>$3",
        [body.busId,body.arrivalAt,body.departureAt],
      );
      if(conflict.rowCount) throw new BusinessError("BUS_CONFLICT",409,"Bus is assigned to an overlapping schedule.");
      const result=await businessDatabase().query<{id:string}>(
        "INSERT INTO bus_schedules (operator_id,route_id,bus_id,departure_at,arrival_at,status,recurring_rule,booking_opens_at,booking_closes_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id",
        [request.params.operatorId,body.routeId,body.busId,departure.toISOString(),arrival.toISOString(),body.publish?"published":"draft",body.recurringRule??null,body.bookingOpensAt??null,body.bookingClosesAt??null],
      );
      response.status(201).json({data:{id:result.rows[0]!.id,status:body.publish?"published":"draft"}});
    }catch(error){next(error);}
  });

  app.get("/api/v1/bus-schedules/search", async (request,response,next)=>{
    try{
      const origin=typeof request.query.from==="string"?request.query.from.trim():undefined;
      const destination=typeof request.query.to==="string"?request.query.to.trim():undefined;
      const date=typeof request.query.date==="string"?request.query.date:undefined;
      if(!origin||!destination||!date) throw new BusinessError("VALIDATION_FAILED",422,"from, to and date are required.");
      const result=await businessDatabase().query(
        `SELECT s.id,s.departure_at,s.arrival_at,o.operator_name,b.display_name,b.bus_type,b.amenities,r.origin,r.destination
         FROM bus_schedules s JOIN bus_routes r ON r.id=s.route_id JOIN buses b ON b.id=s.bus_id JOIN bus_operators o ON o.id=s.operator_id
         WHERE s.status='published' AND r.origin ILIKE $1 AND r.destination ILIKE $2
           AND s.departure_at >= $3::timestamptz AND s.departure_at < ($3::timestamptz + interval '1 day')
         ORDER BY s.departure_at`,
        [`%${origin}%`,`%${destination}%`,`${date}T00:00:00Z`],
      );
      response.json({data:{items:result.rows}});
    }catch(error){next(error);}
  });

  app.get("/api/v1/bus-schedules/:scheduleId/seats", async (request,response,next)=>{
    try{
      const schedule=await businessDatabase().query<{bus_id:string;status:string}>("SELECT bus_id,status FROM bus_schedules WHERE id=$1",[request.params.scheduleId]);
      if(!schedule.rowCount||schedule.rows[0]!.status!=="published") throw new BusinessError("NOT_FOUND",404,"Published schedule not found.");
      const seats=await businessDatabase().query(
        "SELECT bs.id,bs.seat_code,bs.seat_type,bs.berth,bs.available,bs.fare_minor FROM bus_seats bs WHERE bs.bus_id=$1 ORDER BY bs.row_number NULLS LAST,bs.column_number NULLS LAST,bs.seat_code",
        [schedule.rows[0]!.bus_id],
      );
      const held=await businessDatabase().query<{seat_id:string}>("SELECT seat_id FROM seat_holds WHERE schedule_id=$1 AND status='held' AND expires_at>now()",[request.params.scheduleId]);
      const booked=await businessDatabase().query<{seat_id:string}>(
        `SELECT bks.seat_id FROM bus_booking_seats bks JOIN bus_bookings b ON b.id=bks.booking_id
         WHERE b.schedule_id=$1 AND b.status!='cancelled'`,
        [request.params.scheduleId],
      );
      const heldIds=new Set(held.rows.map((row)=>row.seat_id));
      const bookedIds=new Set(booked.rows.map((row)=>row.seat_id));
      response.json({data:{items:seats.rows.map((seat)=>({...seat,state:bookedIds.has(seat.id as string)?"booked":heldIds.has(seat.id as string)?"held":seat.available?"available":"unavailable"}))}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/bus-schedules/:scheduleId/holds", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      if(!user.roles.some((role)=>role.key==="customer")) throw new AuthError("ACCESS_DENIED",403,"Customer account required.");
      const body=z.object({seatIds:z.array(z.string().uuid()).min(1).max(6)}).strict().parse(request.body);
      const schedule=await businessDatabase().query<{bus_id:string;status:string}>("SELECT bus_id,status FROM bus_schedules WHERE id=$1",[request.params.scheduleId]);
      if(!schedule.rowCount||schedule.rows[0]!.status!=="published") throw new BusinessError("NOT_FOUND",404,"Published schedule not found.");
      const holds: string[]=[];
      await businessDatabase().transaction(async(executor)=>{
        await executor.query("UPDATE seat_holds SET status='expired' WHERE expires_at<=now() AND status='held'");
        for(const seatId of [...new Set(body.seatIds)]){
          const seat=await executor.query("SELECT id FROM bus_seats WHERE id=$1 AND bus_id=$2 AND available=true",[seatId,schedule.rows[0]!.bus_id]);
          if(!seat.rowCount) throw new BusinessError("SEAT_UNAVAILABLE",409,"One or more seats are unavailable.");
          const booked=await executor.query(
            "SELECT bks.id FROM bus_booking_seats bks JOIN bus_bookings b ON b.id=bks.booking_id WHERE b.schedule_id=$1 AND bks.seat_id=$2 AND b.status!='cancelled'",
            [request.params.scheduleId,seatId],
          );
          if(booked.rowCount) throw new BusinessError("SEAT_UNAVAILABLE",409,"One or more seats are already booked.");
          const held=await executor.query("SELECT id FROM seat_holds WHERE schedule_id=$1 AND seat_id=$2 AND status='held' AND expires_at>now()",[request.params.scheduleId,seatId]);
          if(held.rowCount) throw new BusinessError("SEAT_UNAVAILABLE",409,"One or more seats are temporarily held.");
          const holdToken=randomUUID();
          await executor.query(
            "INSERT INTO seat_holds (schedule_id,seat_id,customer_id,hold_token,expires_at,status) VALUES ($1,$2,$3,$4,now()+interval '10 minutes','held')",
            [request.params.scheduleId,seatId,user.id,holdToken],
          );
          holds.push(holdToken);
        }
      });
      response.status(201).json({data:{holdTokens:holds,expiresInSeconds:600}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/bus-bookings/confirm", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      if(!user.roles.some((role)=>role.key==="customer")) throw new AuthError("ACCESS_DENIED",403,"Customer account required.");
      const body=z.object({
        holdTokens:z.array(z.string().uuid()).min(1).max(6),
        passengers:z.array(z.object({seatId:z.string().uuid(),fullName:z.string().min(1).max(160),age:z.number().int().min(1).max(120).nullable().optional(),gender:z.string().max(20).nullable().optional(),phone:z.string().max(40).nullable().optional(),boardingStopId:z.string().uuid().nullable().optional(),droppingStopId:z.string().uuid().nullable().optional()})).min(1).max(6),
      }).strict().parse(request.body);
      if(body.holdTokens.length!==body.passengers.length) throw new BusinessError("INVALID_BOOKING",422,"A passenger is required for every held seat.");
      const db=businessDatabase();
      const result=await db.transaction(async(executor)=>{
        const holds=await executor.query<{id:string;schedule_id:string;seat_id:string;customer_id:string;expires_at:string}>(
          "SELECT id,schedule_id,seat_id,customer_id,expires_at FROM seat_holds WHERE hold_token=ANY($1) AND status='held'",
          [body.holdTokens],
        );
        if(holds.rowCount!==body.holdTokens.length) throw new BusinessError("HOLD_INVALID",409,"A seat hold is missing or expired.");
        for(const hold of holds.rows){
          if(String(hold.customer_id)!==String(user.id)||new Date(hold.expires_at)<=new Date()) throw new BusinessError("HOLD_INVALID",403,"Seat hold cannot be confirmed.");
        }
        const scheduleId=holds.rows[0]!.schedule_id;
        if(holds.rows.some((hold)=>hold.schedule_id!==scheduleId)) throw new BusinessError("INVALID_BOOKING",422,"Held seats must belong to one schedule.");
        for(const hold of holds.rows){
          const booked=await executor.query("SELECT bks.id FROM bus_booking_seats bks JOIN bus_bookings b ON b.id=bks.booking_id WHERE b.schedule_id=$1 AND bks.seat_id=$2 AND b.status!='cancelled'",[scheduleId,hold.seat_id]);
          if(booked.rowCount) throw new BusinessError("SEAT_UNAVAILABLE",409,"One or more seats were already booked.");
        }
        const schedule=await executor.query<{operator_id:string}>("SELECT operator_id FROM bus_schedules WHERE id=$1",[scheduleId]);
        if(!schedule.rowCount) throw new BusinessError("NOT_FOUND",404,"Schedule not found.");
        const fareResult=await executor.query<{seat_id:string;fare_minor:number}>(
          "SELECT bs.id AS seat_id,bs.fare_minor FROM bus_seats bs JOIN seat_holds h ON h.seat_id=bs.id WHERE h.hold_token=ANY($1)",
          [body.holdTokens],
        );
        const fareBySeat=new Map(fareResult.rows.map((row)=>[row.seat_id,Number(row.fare_minor)]));
        const subtotal=holds.rows.reduce((sum,hold)=>sum+(fareBySeat.get(hold.seat_id)??0),0);
        const bookingNumber=`BUS-${Date.now()}-${Math.floor(Math.random()*100000)}`;
        const booking=await executor.query<{id:string}>(
          "INSERT INTO bus_bookings (schedule_id,customer_id,operator_id,booking_number,status,payment_status,subtotal_minor,payable_minor) VALUES ($1,$2,$3,$4,'pending','pending',$5,$5) RETURNING id",
          [scheduleId,user.id,schedule.rows[0]!.operator_id,bookingNumber,subtotal],
        );
        const operatorBusiness=await executor.query<{business_id:string}>("SELECT business_id FROM bus_operators WHERE id=$1",[schedule.rows[0]!.operator_id]);
        await postAutoEntry(executor,{businessId:operatorBusiness.rows[0]!.business_id,key:`bus:${bookingNumber}`,description:`Bus booking ${bookingNumber}`,entryDate:todayInIndia(),lines:[
          {account:"receivable",debitMinor:subtotal},
          {account:"busIncome",creditMinor:subtotal},
        ]});
        for(const passenger of body.passengers){
          const hold=holds.rows.find((item)=>item.seat_id===passenger.seatId);
          if(!hold) throw new BusinessError("INVALID_BOOKING",422,"Passenger seat is not included in the held seats.");
          await executor.query(
            "INSERT INTO bus_booking_seats (booking_id,seat_id,fare_minor) VALUES ($1,$2,$3)",
            [booking.rows[0]!.id,passenger.seatId,fareBySeat.get(passenger.seatId)??0],
          );
          await executor.query(
            "INSERT INTO bus_passengers (booking_id,seat_id,full_name,age,gender,phone,boarding_stop_id,dropping_stop_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
            [booking.rows[0]!.id,passenger.seatId,passenger.fullName,passenger.age??null,passenger.gender??null,passenger.phone??null,passenger.boardingStopId??null,passenger.droppingStopId??null],
          );
        }
        await executor.query("UPDATE seat_holds SET status='converted' WHERE hold_token=ANY($1)",[body.holdTokens]);
        await executor.query("INSERT INTO bus_booking_history (booking_id,from_status,to_status,changed_by) VALUES ($1,'pending','pending',$2)",[booking.rows[0]!.id,user.id]);
        return {id:booking.rows[0]!.id,bookingNumber,subtotal};
      });
      response.status(201).json({data:result});
    }catch(error){next(error);}
  });

  app.get("/api/v1/bus-bookings", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const result=await businessDatabase().query(
        "SELECT * FROM bus_bookings WHERE customer_id=$1 ORDER BY created_at DESC",
        [user.id],
      );
      response.json({data:{items:result.rows}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/hotels", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({
        businessId:z.string().uuid(),name:z.string().min(1).max(160),propertyType:z.string().min(1).max(80),
        description:z.string().max(5000).nullable().optional(),address:z.string().max(500).nullable().optional(),
        city:z.string().max(160).nullable().optional(),state:z.string().max(160).nullable().optional(),
        country:z.string().max(160).nullable().optional(),postalCode:z.string().max(20).nullable().optional(),
        latitude:z.number().nullable().optional(),longitude:z.number().nullable().optional(),
        facilities:z.array(z.string().max(80)).default([]),houseRules:z.string().max(2000).nullable().optional(),
        cancellationPolicy:z.string().max(2000).nullable().optional(),checkInTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
        checkOutTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
      }).strict().parse(request.body);
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[body.businessId]);
      if(!owned.rowCount||String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
      const result=await businessDatabase().query<{id:string}>(
        `INSERT INTO hotels (business_id,name,property_type,description,address,city,state,country,postal_code,latitude,longitude,check_in_time,check_out_time,facilities,house_rules,cancellation_policy,status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'draft') RETURNING id`,
        [body.businessId,body.name,body.propertyType,body.description??null,body.address??null,body.city??null,body.state??null,body.country??null,body.postalCode??null,body.latitude??null,body.longitude??null,body.checkInTime??null,body.checkOutTime??null,JSON.stringify(body.facilities),body.houseRules??null,body.cancellationPolicy??null],
      );
      response.status(201).json({data:{id:result.rows[0]!.id,status:"draft"}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/hotels/:hotelId/room-types", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({
        name:z.string().min(1).max(160),description:z.string().max(5000).nullable().optional(),
        capacityAdults:z.number().int().min(1).max(20).default(2),capacityChildren:z.number().int().min(0).max(20).default(0),
        bedType:z.string().max(80).nullable().optional(),amenities:z.array(z.string().max(80)).default([]),
        totalRooms:z.number().int().min(0).max(10000),
      }).strict().parse(request.body);
      const hotel=await businessDatabase().query<{business_id:string}>("SELECT business_id FROM hotels WHERE id=$1",[request.params.hotelId]);
      if(!hotel.rowCount) throw new BusinessError("NOT_FOUND",404,"Hotel not found.");
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[hotel.rows[0]!.business_id]);
      if(!owned.rowCount||String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this hotel.");
      const result=await businessDatabase().query<{id:string}>(
        "INSERT INTO hotel_room_types (hotel_id,name,description,capacity_adults,capacity_children,bed_type,amenities,total_rooms) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
        [request.params.hotelId,body.name,body.description??null,body.capacityAdults,body.capacityChildren,body.bedType??null,JSON.stringify(body.amenities),body.totalRooms],
      );
      response.status(201).json({data:{id:result.rows[0]!.id}});
    }catch(error){next(error);}
  });

  app.put("/api/v1/hotel-room-types/:roomTypeId/inventory", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({stayDate:z.string().date(),totalRooms:z.number().int().min(0).max(10000),blockedRooms:z.number().int().min(0).default(0)}).strict().parse(request.body);
      const room=await businessDatabase().query<{hotel_id:string}>("SELECT hotel_id FROM hotel_room_types WHERE id=$1",[request.params.roomTypeId]);
      if(!room.rowCount) throw new BusinessError("NOT_FOUND",404,"Room type not found.");
      const hotel=await businessDatabase().query<{business_id:string}>("SELECT business_id FROM hotels WHERE id=$1",[room.rows[0]!.hotel_id]);
      if(!hotel.rowCount) throw new BusinessError("NOT_FOUND",404,"Hotel not found.");
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[hotel.rows[0]!.business_id]);
      if(!owned.rowCount||String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this room inventory.");
      if(body.blockedRooms>body.totalRooms) throw new BusinessError("INVALID_INVENTORY",422,"Blocked rooms cannot exceed total rooms.");
      await businessDatabase().query(
        "INSERT INTO hotel_room_inventory (room_type_id,stay_date,total_rooms,blocked_rooms) VALUES ($1,$2,$3,$4) ON CONFLICT (room_type_id,stay_date) DO UPDATE SET total_rooms=EXCLUDED.total_rooms,blocked_rooms=EXCLUDED.blocked_rooms",
        [request.params.roomTypeId,body.stayDate,body.totalRooms,body.blockedRooms],
      );
      response.status(204).end();
    }catch(error){next(error);}
  });

  app.put("/api/v1/hotel-room-types/:roomTypeId/rates", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({stayDate:z.string().date(),basePriceMinor:z.number().int().nonnegative(),extraAdultMinor:z.number().int().nonnegative().default(0),extraChildMinor:z.number().int().nonnegative().default(0),mealPlan:z.enum(["room_only","breakfast","breakfast_dinner","full_board"]).default("room_only"),mealPriceMinor:z.number().int().nonnegative().default(0)}).strict().parse(request.body);
      const room=await businessDatabase().query<{hotel_id:string}>("SELECT hotel_id FROM hotel_room_types WHERE id=$1",[request.params.roomTypeId]);
      if(!room.rowCount) throw new BusinessError("NOT_FOUND",404,"Room type not found.");
      const hotel=await businessDatabase().query<{business_id:string}>("SELECT business_id FROM hotels WHERE id=$1",[room.rows[0]!.hotel_id]);
      if(!hotel.rowCount) throw new BusinessError("NOT_FOUND",404,"Hotel not found.");
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[hotel.rows[0]!.business_id]);
      if(!owned.rowCount||String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this room rate.");
      await businessDatabase().query(
        "INSERT INTO hotel_room_rates (room_type_id,stay_date,base_price_minor,extra_adult_minor,extra_child_minor,meal_plan,meal_price_minor) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (room_type_id,stay_date,meal_plan) DO UPDATE SET base_price_minor=EXCLUDED.base_price_minor,extra_adult_minor=EXCLUDED.extra_adult_minor,extra_child_minor=EXCLUDED.extra_child_minor,meal_price_minor=EXCLUDED.meal_price_minor",
        [request.params.roomTypeId,body.stayDate,body.basePriceMinor,body.extraAdultMinor,body.extraChildMinor,body.mealPlan,body.mealPriceMinor],
      );
      response.status(204).end();
    }catch(error){next(error);}
  });

  app.post("/api/v1/hotel-room-types/:roomTypeId/holds", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      if(!user.roles.some((role)=>role.key==="customer")) throw new AuthError("ACCESS_DENIED",403,"Customer account required.");
      const body=z.object({checkIn:z.string().date(),checkOut:z.string().date(),rooms:z.number().int().min(1).max(20),adults:z.number().int().min(1).max(100).default(1),children:z.number().int().min(0).max(100).default(0),mealPlan:z.enum(["room_only","breakfast","breakfast_dinner","full_board"]).default("room_only")}).strict().parse(request.body);
      if(body.checkOut<=body.checkIn) throw new BusinessError("INVALID_DATES",422,"Check-out must be after check-in.");
      const db=businessDatabase();
      const room=await db.query<{id:string;hotel_id:string;capacity_adults:number;capacity_children:number;total_rooms:number;active:boolean}>(
        "SELECT id,hotel_id,capacity_adults,capacity_children,total_rooms,active FROM hotel_room_types WHERE id=$1",
        [request.params.roomTypeId],
      );
      if(!room.rowCount||!room.rows[0]!.active) throw new BusinessError("NOT_AVAILABLE",409,"Room type is unavailable.");
      if(body.adults+body.children>room.rows[0]!.capacity_adults+room.rows[0]!.capacity_children) throw new BusinessError("GUEST_LIMIT",422,"Guest count exceeds room capacity.");
      const start=new Date(`${body.checkIn}T00:00:00Z`);
      const end=new Date(`${body.checkOut}T00:00:00Z`);
      let subtotal=0;
      const holdToken=randomUUID();
      await db.transaction(async(executor)=>{
        await releaseExpiredHotelHolds(executor);
        for(let cursor=new Date(start);cursor<end;cursor=new Date(cursor.getTime()+86400000)){
          const date=cursor.toISOString().slice(0,10);
          const inventory=await executor.query<{total_rooms:number;blocked_rooms:number;held_rooms:number;confirmed_rooms:number}>(
            "SELECT total_rooms,blocked_rooms,held_rooms,confirmed_rooms FROM hotel_room_inventory WHERE room_type_id=$1 AND stay_date=$2",
            [room.rows[0]!.id,date],
          );
          if(!inventory.rowCount) throw new BusinessError("NO_INVENTORY",409,"Inventory is not configured for every stay night.");
          const available=inventory.rows[0]!.total_rooms-inventory.rows[0]!.blocked_rooms-inventory.rows[0]!.held_rooms-inventory.rows[0]!.confirmed_rooms;
          if(available<body.rooms) throw new BusinessError("ROOM_UNAVAILABLE",409,"Not enough rooms are available for every stay night.");
          const rate=await executor.query<{base_price_minor:number;extra_adult_minor:number;extra_child_minor:number;meal_price_minor:number}>(
            "SELECT base_price_minor,extra_adult_minor,extra_child_minor,meal_price_minor FROM hotel_room_rates WHERE room_type_id=$1 AND stay_date=$2 AND meal_plan=$3",
            [room.rows[0]!.id,date,body.mealPlan],
          );
          if(!rate.rowCount) throw new BusinessError("RATE_MISSING",409,"A rate is not configured for every stay night.");
          await executor.query(
            "UPDATE hotel_room_inventory SET held_rooms=held_rooms+$1 WHERE room_type_id=$2 AND stay_date=$3",
            [body.rooms,room.rows[0]!.id,date],
          );
          subtotal+=(Number(rate.rows[0]!.base_price_minor)+Number(rate.rows[0]!.meal_price_minor)+Math.max(0,body.adults-room.rows[0]!.capacity_adults)*Number(rate.rows[0]!.extra_adult_minor)+Math.max(0,body.children-room.rows[0]!.capacity_children)*Number(rate.rows[0]!.extra_child_minor))*body.rooms;
        }
        await executor.query(
          "INSERT INTO hotel_room_holds (room_type_id,customer_id,hold_token,check_in,check_out,rooms,expires_at,status,adults,children,meal_plan) VALUES ($1,$2,$3,$4,$5,$6,now()+interval '10 minutes','held',$7,$8,$9)",
          [room.rows[0]!.id,user.id,holdToken,body.checkIn,body.checkOut,body.rooms,body.adults,body.children,body.mealPlan],
        );
      });
      response.status(201).json({data:{holdToken,expiresInSeconds:600,subtotalMinor:subtotal}});
    }catch(error){next(error);}
  });

  app.get("/api/v1/hotels", async (request,response,next)=>{
    try{
      const city=typeof request.query.city==="string"?request.query.city.trim():undefined;
      const result=await businessDatabase().query(
        "SELECT h.*,b.name AS business_name FROM hotels h JOIN businesses b ON b.id=h.business_id WHERE h.status IN ('approved','active') AND ($1::text IS NULL OR h.city ILIKE $1)",
        [city?`%${city}%`:null],
      );
      response.json({data:{items:result.rows}});
    }catch(error){next(error);}
  });

  app.get("/api/v1/crm/customer/me", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const profile=await businessDatabase().query(
        "SELECT p.*, w.available_minor AS cashback_available, l.points AS loyalty_points, l.tier FROM crm_customer_profiles p LEFT JOIN reward_cashback_wallets w ON w.customer_id=p.customer_id LEFT JOIN loyalty_accounts l ON l.customer_id=p.customer_id WHERE p.customer_id=$1",
        [user.id],
      );
      if(!profile.rowCount){
        await businessDatabase().query("INSERT INTO crm_customer_profiles (customer_id) VALUES ($1) ON CONFLICT (customer_id) DO NOTHING",[user.id]);
        await businessDatabase().query("INSERT INTO reward_cashback_wallets (customer_id) VALUES ($1) ON CONFLICT (customer_id) DO NOTHING",[user.id]);
        await businessDatabase().query("INSERT INTO loyalty_accounts (customer_id) VALUES ($1) ON CONFLICT (customer_id) DO NOTHING",[user.id]);
      }
      const result=await businessDatabase().query(
        `SELECT u.id,u.full_name,u.phone_e164 AS phone,u.email,u.status,p.category,p.preferred_channel,p.marketing_consent,p.location,
                COALESCE(w.available_minor,0) AS cashback_available,COALESCE(l.points,0) AS loyalty_points,COALESCE(l.tier,'basic') AS loyalty_tier
         FROM users u LEFT JOIN crm_customer_profiles p ON p.customer_id=u.id
         LEFT JOIN reward_cashback_wallets w ON w.customer_id=u.id LEFT JOIN loyalty_accounts l ON l.customer_id=u.id
         WHERE u.id=$1`,
        [user.id],
      );
      response.json({data:result.rows[0]});
    }catch(error){next(error);}
  });

  app.post("/api/v1/crm/rewards/cashback", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      if(!user.roles.some((role)=>role.key==="super_admin")) throw new AuthError("ACCESS_DENIED",403,"Super Admin access is required.");
      const body=z.object({customerId:z.string().uuid(),tenantId:z.string().uuid().nullable().optional(),sourceType:z.string().min(1).max(80),sourceReference:z.string().min(1).max(160),amountMinor:z.number().int().positive(),kind:z.enum(["earn","redeem","reverse","expire","adjust"]).default("earn"),expiresAt:z.string().datetime({offset:true}).nullable().optional(),idempotencyKey:z.string().min(1).max(160)}).strict().parse(request.body);
      const db=businessDatabase();
      await db.transaction(async(executor)=>{
        const wallet=await executor.query<{id:string}>("INSERT INTO reward_cashback_wallets (customer_id) VALUES ($1) ON CONFLICT (customer_id) DO UPDATE SET updated_at=now() RETURNING id",[body.customerId]);
        const existing=await executor.query("SELECT id FROM reward_cashback_ledger WHERE source_type=$1 AND source_reference=$2 AND kind=$3 AND idempotency_key=$4",[body.sourceType,body.sourceReference,body.kind,body.idempotencyKey]);
        if(existing.rowCount) throw new BusinessError("IDEMPOTENCY_CONFLICT",409,"This cashback transaction was already recorded.");
        if(body.kind==="redeem"){
          const walletRow=await executor.query<{available_minor:number}>("SELECT available_minor FROM reward_cashback_wallets WHERE id=$1",[wallet.rows[0]!.id]);
          if(walletRow.rows[0]!.available_minor<body.amountMinor) throw new BusinessError("INSUFFICIENT_CASHBACK",409,"Insufficient cashback balance.");
        }
        await executor.query(
          "INSERT INTO reward_cashback_ledger (wallet_id,tenant_id,source_type,source_reference,kind,amount_minor,expires_at,idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
          [wallet.rows[0]!.id,body.tenantId??null,body.sourceType,body.sourceReference,body.kind,body.amountMinor,body.expiresAt??null,body.idempotencyKey],
        );
        const delta=body.kind==="earn"||body.kind==="adjust"?body.amountMinor:(-body.amountMinor);
        await executor.query("UPDATE reward_cashback_wallets SET available_minor=GREATEST(0,available_minor+$1),updated_at=now() WHERE id=$2",[delta,wallet.rows[0]!.id]);
      });
      response.status(201).json({data:{status:"recorded"}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/crm/rewards/loyalty", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      if(!user.roles.some((role)=>role.key==="super_admin")) throw new AuthError("ACCESS_DENIED",403,"Super Admin access is required.");
      const body=z.object({customerId:z.string().uuid(),tenantId:z.string().uuid().nullable().optional(),sourceType:z.string().min(1).max(80),sourceReference:z.string().min(1).max(160),points:z.number().int().positive(),kind:z.enum(["earn","redeem","reverse","expire","adjust"]).default("earn"),expiresAt:z.string().datetime({offset:true}).nullable().optional(),idempotencyKey:z.string().min(1).max(160)}).strict().parse(request.body);
      const db=businessDatabase();
      await db.transaction(async(executor)=>{
        const account=await executor.query<{id:string}>("INSERT INTO loyalty_accounts (customer_id) VALUES ($1) ON CONFLICT (customer_id) DO UPDATE SET updated_at=now() RETURNING id",[body.customerId]);
        const existing=await executor.query("SELECT id FROM loyalty_ledger WHERE source_type=$1 AND source_reference=$2 AND kind=$3 AND idempotency_key=$4",[body.sourceType,body.sourceReference,body.kind,body.idempotencyKey]);
        if(existing.rowCount) throw new BusinessError("IDEMPOTENCY_CONFLICT",409,"This loyalty transaction was already recorded.");
        if(body.kind==="redeem"){
          const accountRow=await executor.query<{points:number}>("SELECT points FROM loyalty_accounts WHERE id=$1",[account.rows[0]!.id]);
          if(accountRow.rows[0]!.points<body.points) throw new BusinessError("INSUFFICIENT_LOYALTY",409,"Insufficient loyalty points.");
        }
        await executor.query(
          "INSERT INTO loyalty_ledger (account_id,tenant_id,source_type,source_reference,kind,points,expires_at,idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
          [account.rows[0]!.id,body.tenantId??null,body.sourceType,body.sourceReference,body.kind,body.points,body.expiresAt??null,body.idempotencyKey],
        );
        const delta=body.kind==="earn"||body.kind==="adjust"?body.points:-body.points;
        await executor.query("UPDATE loyalty_accounts SET points=GREATEST(0,points+$1),updated_at=now() WHERE id=$2",[delta,account.rows[0]!.id]);
      });
      response.status(201).json({data:{status:"recorded"}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/crm/coupons", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({tenantId:z.string().uuid().nullable().optional(),code:z.string().min(1).max(40).regex(/^[A-Z0-9_-]+$/i),name:z.string().min(1).max(160),description:z.string().max(1000).nullable().optional(),discountType:z.enum(["percent","fixed"]),discountValue:z.number().int().positive(),maxDiscountMinor:z.number().int().positive().nullable().optional(),minimumOrderMinor:z.number().int().nonnegative().default(0),startsAt:z.string().datetime({offset:true}).nullable().optional(),expiresAt:z.string().datetime({offset:true}).nullable().optional(),usageLimit:z.number().int().positive().nullable().optional(),perCustomerLimit:z.number().int().positive().nullable().optional(),eligibility:z.record(z.string(),z.unknown()).default({})}).strict().parse(request.body);
      if(body.tenantId){
        const membership=user.roles.some((role)=>role.tenantId===body.tenantId);
        if(!membership&&!user.roles.some((role)=>role.key==="super_admin")) throw new AuthError("ACCESS_DENIED",403,"You do not manage this tenant.");
      }else if(!user.roles.some((role)=>role.key==="super_admin")){
        throw new AuthError("ACCESS_DENIED",403,"Platform coupons require Super Admin access.");
      }
      const result=await businessDatabase().query<{id:string}>(
        "INSERT INTO crm_coupons (tenant_id,code,name,description,discount_type,discount_value,max_discount_minor,minimum_order_minor,starts_at,expires_at,usage_limit,per_customer_limit,eligibility) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id",
        [body.tenantId??null,body.code.toUpperCase(),body.name,body.description??null,body.discountType,body.discountValue,body.maxDiscountMinor??null,body.minimumOrderMinor,body.startsAt??null,body.expiresAt??null,body.usageLimit??null,body.perCustomerLimit??null,JSON.stringify(body.eligibility)],
      );
      response.status(201).json({data:{id:result.rows[0]!.id}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/crm/coupons/:couponId/validate", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({orderMinor:z.number().int().nonnegative(),tenantId:z.string().uuid().nullable().optional()}).strict().parse(request.body);
      const coupon=await businessDatabase().query<{id:string;tenant_id:string|null;discount_type:"percent"|"fixed";discount_value:number;max_discount_minor:number|null;minimum_order_minor:number;starts_at:string|null;expires_at:string|null;usage_limit:number|null;per_customer_limit:number|null;status:string}>(
        "SELECT * FROM crm_coupons WHERE id=$1",[request.params.couponId],
      );
      if(!coupon.rowCount) throw new BusinessError("COUPON_NOT_FOUND",404,"Coupon not found.");
      const row=coupon.rows[0]!;
      if(row.status!=="active") throw new BusinessError("COUPON_UNAVAILABLE",409,"Coupon is not active.");
      if(row.tenant_id&&row.tenant_id!==body.tenantId) throw new BusinessError("COUPON_NOT_APPLICABLE",422,"Coupon is not applicable to this business.");
      if(row.starts_at&&new Date(row.starts_at)>new Date()) throw new BusinessError("COUPON_NOT_STARTED",409,"Coupon is not active yet.");
      if(row.expires_at&&new Date(row.expires_at)<=new Date()) throw new BusinessError("COUPON_EXPIRED",409,"Coupon has expired.");
      if(body.orderMinor<row.minimum_order_minor) throw new BusinessError("MINIMUM_ORDER_NOT_MET",422,"Minimum order value is not met.");
      if(row.usage_limit){
        const usage=await businessDatabase().query("SELECT id FROM crm_coupon_redemptions WHERE coupon_id=$1",[row.id]);
        if((usage.rowCount??0)>=row.usage_limit) throw new BusinessError("COUPON_USAGE_LIMIT",409,"Coupon usage limit has been reached.");
      }
      if(row.per_customer_limit){
        const usage=await businessDatabase().query("SELECT id FROM crm_coupon_redemptions WHERE coupon_id=$1 AND customer_id=$2",[row.id,user.id]);
        if((usage.rowCount??0)>=row.per_customer_limit) throw new BusinessError("COUPON_CUSTOMER_LIMIT",409,"Customer usage limit has been reached.");
      }
      let discount=row.discount_type==="fixed"?row.discount_value:Math.round(body.orderMinor*row.discount_value/100);
      if(row.max_discount_minor) discount=Math.min(discount,row.max_discount_minor);
      response.json({data:{discountMinor:discount,payableMinor:Math.max(0,body.orderMinor-discount)}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/crm/tickets", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({tenantId:z.string().uuid().nullable().optional(),category:z.string().min(1).max(80),description:z.string().min(1).max(5000),priority:z.enum(["low","normal","high","urgent"]).default("normal")}).strict().parse(request.body);
      const ticketNumber=`CRM-${Date.now()}-${Math.floor(Math.random()*100000)}`;
      const result=await businessDatabase().query<{id:string}>(
        "INSERT INTO crm_support_tickets (tenant_id,customer_id,ticket_number,category,description,priority) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
        [body.tenantId??null,user.id,ticketNumber,body.category,body.description,body.priority],
      );
      response.status(201).json({data:{id:result.rows[0]!.id,ticketNumber,status:"open"}});
    }catch(error){next(error);}
  });

  app.get("/api/v1/crm/tickets", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const tenantId=typeof request.query.tenantId==="string"?request.query.tenantId:undefined;
      let result;
      if(tenantId){
        if(!user.roles.some((role)=>role.tenantId===tenantId)&&!user.roles.some((role)=>role.key==="super_admin")) throw new AuthError("ACCESS_DENIED",403,"You do not access this tenant.");
        result=await businessDatabase().query("SELECT id,ticket_number,customer_id,category,priority,status,created_at FROM crm_support_tickets WHERE tenant_id=$1 ORDER BY created_at DESC",[tenantId]);
      }else{
        result=await businessDatabase().query("SELECT id,ticket_number,category,priority,status,created_at FROM crm_support_tickets WHERE customer_id=$1 ORDER BY created_at DESC",[user.id]);
      }
      response.json({data:{items:result.rows}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/crm/reviews", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({tenantId:z.string().uuid().nullable().optional(),targetType:z.enum(["product","service","provider","hotel","bus_operator"]),targetId:z.string().uuid(),sourceType:z.string().min(1).max(80),sourceReference:z.string().min(1).max(160),rating:z.number().int().min(1).max(5),feedback:z.string().max(5000).nullable().optional()}).strict().parse(request.body);
      const result=await businessDatabase().query<{id:string}>(
        "INSERT INTO crm_reviews (customer_id,tenant_id,target_type,target_id,source_type,source_reference,rating,feedback,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pending') RETURNING id",
        [user.id,body.tenantId??null,body.targetType,body.targetId,body.sourceType,body.sourceReference,body.rating,body.feedback??null],
      );
      response.status(201).json({data:{id:result.rows[0]!.id,status:"pending"}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/billing/customer-invoices", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({
        businessId:z.string().uuid(),customerId:z.string().uuid().nullable().optional(),
        sourceType:z.enum(["order","service_booking","bus_booking","hotel_reservation"]),
        sourceReference:z.string().min(1).max(160),invoiceNumber:z.string().min(1).max(80),
        subtotalMinor:z.number().int().nonnegative(),discountMinor:z.number().int().nonnegative().default(0),
        cashbackMinor:z.number().int().nonnegative().default(0),taxPercent:z.number().min(0).max(100).default(0),
        cgstMinor:z.number().int().nonnegative().default(0),sgstMinor:z.number().int().nonnegative().default(0),
        igstMinor:z.number().int().nonnegative().default(0),additionalChargesMinor:z.number().int().nonnegative().default(0),
        grandTotalMinor:z.number().int().nonnegative(),
      }).strict().parse(request.body);
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[body.businessId]);
      if(!owned.rowCount||String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
      const taxable=Math.max(0,body.subtotalMinor-body.discountMinor-body.cashbackMinor);
      if(body.grandTotalMinor!==taxable+body.cgstMinor+body.sgstMinor+body.igstMinor+body.additionalChargesMinor) throw new BusinessError("INVALID_INVOICE_TOTAL",422,"The invoice total does not add up. Check the amounts and GST."); 
      const taxSnapshot={taxPercent:body.taxPercent,cgstMinor:body.cgstMinor,sgstMinor:body.sgstMinor,igstMinor:body.igstMinor,calculatedAt:new Date().toISOString()};
      const result=await businessDatabase().query<{id:string}>(
        `INSERT INTO customer_invoices
         (business_id,customer_id,source_type,source_reference,invoice_number,subtotal_minor,discount_minor,cashback_minor,taxable_minor,cgst_minor,sgst_minor,igst_minor,additional_charges_minor,grand_total_minor,tax_snapshot)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
        [body.businessId,body.customerId??null,body.sourceType,body.sourceReference,body.invoiceNumber,body.subtotalMinor,body.discountMinor,body.cashbackMinor,taxable,body.cgstMinor,body.sgstMinor,body.igstMinor,body.additionalChargesMinor,body.grandTotalMinor,JSON.stringify(taxSnapshot)],
      );
      await postAutoEntry(businessDatabase(),{businessId:body.businessId,key:`invoice:${result.rows[0]!.id}`,description:`Invoice ${body.invoiceNumber}`,entryDate:todayInIndia(),lines:[
        {account:"receivable",debitMinor:body.grandTotalMinor},
        {account:"serviceIncome",creditMinor:taxable+body.additionalChargesMinor},
        {account:"gstPayable",creditMinor:body.cgstMinor+body.sgstMinor+body.igstMinor},
      ]});
      response.status(201).json({data:{id:result.rows[0]!.id,status:"unpaid"}});
    }catch(error){next(error);}
  });

  app.get("/api/v1/billing/customer-invoices", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const businessId=typeof request.query.businessId==="string"?request.query.businessId:undefined;
      let result;
      if(businessId){
        const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[businessId]);
        if(!owned.rowCount||String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
        result=await businessDatabase().query("SELECT * FROM customer_invoices WHERE business_id=$1 ORDER BY invoice_date DESC,created_at DESC",[businessId]);
      }else{
        result=await businessDatabase().query("SELECT * FROM customer_invoices WHERE customer_id=$1 ORDER BY invoice_date DESC,created_at DESC",[user.id]);
      }
      response.json({data:{items:result.rows}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/billing/subscription-invoices", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      if(!user.roles.some((role)=>role.key==="super_admin")) throw new AuthError("ACCESS_DENIED",403,"Super Admin access is required.");
      const body=z.object({businessId:z.string().uuid(),subscriptionId:z.string().uuid().nullable().optional(),invoiceNumber:z.string().min(1).max(80),billingCycle:z.string().max(40).nullable().optional(),amountMinor:z.number().int().positive(),taxMinor:z.number().int().nonnegative().default(0),dueDate:z.string().date().nullable().optional()}).strict().parse(request.body);
      const taxSnapshot={taxMinor:body.taxMinor,calculatedAt:new Date().toISOString()};
      const result=await businessDatabase().query<{id:string}>(
        "INSERT INTO oss_subscription_invoices (business_id,subscription_id,invoice_number,billing_cycle,amount_minor,tax_minor,grand_total_minor,due_date,tax_snapshot) VALUES ($1,$2,$3,$4,$5,$6,$5+$6,$7,$8) RETURNING id",
        [body.businessId,body.subscriptionId??null,body.invoiceNumber,body.billingCycle??null,body.amountMinor,body.taxMinor,body.dueDate??null,JSON.stringify(taxSnapshot)],
      );
      response.status(201).json({data:{id:result.rows[0]!.id,status:"unpaid"}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/billing/payments", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({invoiceKind:z.enum(["customer","subscription"]),invoiceId:z.string().uuid(),provider:z.string().min(1).max(80),providerReference:z.string().max(160).nullable().optional(),idempotencyKey:z.string().min(1).max(160),amountMinor:z.number().int().positive(),currency:z.string().length(3).default("INR"),status:z.enum(["pending","processing","paid","partially_paid","failed","cancelled","refunded","partially_refunded"]).default("pending")}).strict().parse(request.body);
      await businessDatabase().query(
        "INSERT INTO billing_payment_transactions (invoice_kind,invoice_id,provider,provider_reference,idempotency_key,amount_minor,currency,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
        [body.invoiceKind,body.invoiceId,body.provider,body.providerReference??null,body.idempotencyKey,body.amountMinor,body.currency,body.status],
      );
      if(body.invoiceKind==="customer"&&body.status==="paid"){
        await businessDatabase().query("UPDATE customer_invoices SET paid_minor=paid_minor+$1,status='paid',updated_at=now() WHERE id=$2",[body.amountMinor,body.invoiceId]);
      }
      response.status(201).json({data:{status:body.status}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/billing/refunds", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({invoiceKind:z.enum(["customer","subscription"]),invoiceId:z.string().uuid(),paymentId:z.string().uuid().nullable().optional(),amountMinor:z.number().int().positive(),reason:z.string().max(1000).nullable().optional(),idempotencyKey:z.string().min(1).max(160),providerReference:z.string().max(160).nullable().optional()}).strict().parse(request.body);
      await businessDatabase().query(
        "INSERT INTO billing_refunds (invoice_kind,invoice_id,payment_id,amount_minor,reason,status,idempotency_key,provider_reference) VALUES ($1,$2,$3,$4,$5,'pending',$6,$7)",
        [body.invoiceKind,body.invoiceId,body.paymentId??null,body.amountMinor,body.reason??null,body.idempotencyKey,body.providerReference??null],
      );
      response.status(201).json({data:{status:"pending"}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/billing/commissions", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      if(!user.roles.some((role)=>role.key==="super_admin")) throw new AuthError("ACCESS_DENIED",403,"Super Admin access is required.");
      const body=z.object({businessId:z.string().uuid(),sourceType:z.string().min(1).max(80),sourceReference:z.string().min(1).max(160),grossMinor:z.number().int().nonnegative(),commissionMinor:z.number().int().nonnegative(),taxMinor:z.number().int().nonnegative().default(0),vendorPayableMinor:z.number().int().nonnegative(),idempotencyKey:z.string().min(1).max(160)}).strict().parse(request.body);
      await businessDatabase().query(
        "INSERT INTO billing_commissions (business_id,source_type,source_reference,gross_minor,commission_minor,tax_minor,vendor_payable_minor,idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
        [body.businessId,body.sourceType,body.sourceReference,body.grossMinor,body.commissionMinor,body.taxMinor,body.vendorPayableMinor,body.idempotencyKey],
      );
      response.status(201).json({data:{status:"pending"}});
    }catch(error){next(error);}
  });

  app.get("/api/v1/billing/admin/summary", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      if(!user.roles.some((role)=>role.key==="super_admin")) throw new AuthError("ACCESS_DENIED",403,"Super Admin access is required.");
      const [subscriptions,payments,commissions,refunds]=await Promise.all([
        businessDatabase().query("SELECT COALESCE(SUM(grand_total_minor) FILTER (WHERE status='paid'),0) AS collected FROM oss_subscription_invoices"),
        businessDatabase().query("SELECT COALESCE(SUM(amount_minor) FILTER (WHERE status='paid'),0) AS collected FROM billing_payment_transactions"),
        businessDatabase().query("SELECT COALESCE(SUM(commission_minor),0) AS commission FROM billing_commissions"),
        businessDatabase().query("SELECT COALESCE(SUM(amount_minor),0) AS refunded FROM billing_refunds WHERE status='processed'"),
      ]);
      response.json({data:{subscriptionCollected:subscriptions.rows[0],paymentCollected:payments.rows[0],platformCommission:commissions.rows[0],processedRefunds:refunds.rows[0]}});
    }catch(error){next(error);}
  });

  app.get("/api/v1/mobile/business/dashboard", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const businessId=typeof request.query.businessId==="string"?request.query.businessId:undefined;
      if(!businessId) throw new BusinessError("VALIDATION_FAILED",422,"businessId is required.");
      const owner=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[businessId]);
      const hasTenantRole=user.roles.some((role)=>role.tenantId===businessId&&role.key==="business_owner");
      if(!owner.rowCount||(!hasTenantRole&&String(owner.rows[0]!.owner_user_id)!==String(user.id))) {
        throw new AuthError("ACCESS_DENIED",403,"You do not have access to this business.");
      }
      const [business,products,orders,invoices,appointments,subscriptions,lowStock]=await Promise.all([
        businessDatabase().query("SELECT id,name,status,requested_subdomain,created_at FROM businesses WHERE id=$1",[businessId]),
        businessDatabase().query("SELECT COUNT(*)::int AS count FROM products WHERE business_id=$1",[businessId]),
        businessDatabase().query("SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE status='pending')::int AS pending FROM orders WHERE business_id=$1",[businessId]),
        businessDatabase().query("SELECT COALESCE(SUM(grand_total_minor),0) AS billed,COALESCE(SUM(paid_minor),0) AS paid FROM customer_invoices WHERE business_id=$1",[businessId]),
        businessDatabase().query("SELECT COUNT(*)::int AS count FROM service_appointments WHERE business_id=$1",[businessId]),
        businessDatabase().query("SELECT status,expires_at FROM subscriptions WHERE business_id=$1 ORDER BY created_at DESC LIMIT 1",[businessId]),
        businessDatabase().query("SELECT COUNT(*)::int AS count FROM products WHERE business_id=$1 AND stock_quantity<=low_stock_threshold AND status!='archived'",[businessId]),
      ]);
      response.json({data:{
        business:business.rows[0]??null,
        products:products.rows[0],
        orders:orders.rows[0],
        invoices:invoices.rows[0],
        serviceAppointments:appointments.rows[0],
        subscription:subscriptions.rows[0]??null,
        lowStock:lowStock.rows[0],
      }});
    }catch(error){next(error);}
  });

  app.post("/api/v1/affiliates/register", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({
        address:z.string().max(500).nullable().optional(),profileImagePath:z.string().max(500).nullable().optional(),
        referralSource:z.string().max(160).nullable().optional(),bankAccountNumber:z.string().regex(/^\d{6,18}$/).nullable().optional(),
        ifsc:z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/i).nullable().optional(),pan:z.string().regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/i).nullable().optional(),
        termsAccepted:z.literal(true),
      }).strict().parse(request.body);
      let code=body.referralSource?`AFF-${body.referralSource.replace(/[^A-Z0-9]/gi,"").slice(0,8).toUpperCase()}-${Math.floor(Math.random()*10000).toString().padStart(4,"0")}`:`AFF-${Math.floor(10000+Math.random()*89999)}`;
      const result=await businessDatabase().query<{id:string}>(
        `INSERT INTO affiliates (user_id,affiliate_code,status,address,profile_image_path,referral_source,encrypted_bank_details,bank_last_four,ifsc,pan,terms_accepted_at)
         VALUES ($1,$2,'pending_verification',$3,$4,$5,$6,$7,$8,$9,now())
         ON CONFLICT (user_id) DO UPDATE SET address=EXCLUDED.address,profile_image_path=EXCLUDED.profile_image_path,
         referral_source=EXCLUDED.referral_source,encrypted_bank_details=EXCLUDED.encrypted_bank_details,
         bank_last_four=EXCLUDED.bank_last_four,ifsc=EXCLUDED.ifsc,pan=EXCLUDED.pan,terms_accepted_at=now(),updated_at=now()
         RETURNING id`,
        [user.id,code,body.address??null,body.profileImagePath??null,body.referralSource??null,
          body.bankAccountNumber?encryptBankValue(body.bankAccountNumber,config.bankEncryptionKey):null,
          body.bankAccountNumber?.slice(-4)??null,body.ifsc?.toUpperCase()??null,body.pan?.toUpperCase()??null],
      );
      await businessDatabase().query(
        "INSERT INTO user_role_assignments (user_id, role_id) SELECT $1, id FROM roles WHERE role_key = 'affiliate_partner' ON CONFLICT DO NOTHING",
        [user.id],
      );
      response.status(201).json({data:{id:result.rows[0]!.id,status:"pending_verification",affiliateCode:code}});
    }catch(error){next(error);}
  });

  app.patch("/api/v1/admin/affiliates/:affiliateId/status", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      if(!user.roles.some((role)=>role.key==="super_admin")) throw new AuthError("ACCESS_DENIED",403,"Super Admin access is required.");
      const body=z.object({status:z.enum(["pending_verification","pending_approval","active","suspended","rejected","blocked"]),reason:z.string().max(1000).nullable().optional()}).strict().parse(request.body);
      await businessDatabase().query(
        "UPDATE affiliates SET status=$2,approved_by=$3,approved_at=CASE WHEN $2='active' THEN now() ELSE approved_at END,updated_at=now() WHERE id=$1",
        [request.params.affiliateId,body.status,user.id],
      );
      await businessDatabase().query(
        "INSERT INTO accounting_audit (business_id,actor_id,action,reference_id,detail) VALUES (NULL,$1,'affiliate.status',$2,$3)",
        [user.id,request.params.affiliateId,JSON.stringify({status:body.status,reason:body.reason??null})],
      ).catch(()=>undefined);
      response.status(204).end();
    }catch(error){next(error);}
  });

  app.post("/api/v1/affiliates/capture-referral", async (request,response,next)=>{
    try{
      const body=z.object({affiliateCode:z.string().min(1).max(40),referralType:z.enum(["customer","business","vendor","subscription"]),referredUserId:z.string().uuid().nullable().optional(),referredBusinessId:z.string().uuid().nullable().optional(),source:z.string().max(160).nullable().optional()}).strict().parse(request.body);
      const affiliate=await businessDatabase().query<{id:string;status:string}>("SELECT id,status FROM affiliates WHERE affiliate_code=$1",[body.affiliateCode]);
      if(!affiliate.rowCount||affiliate.rows[0]!.status!=="active") throw new BusinessError("INVALID_AFFILIATE",409,"Affiliate code is missing or inactive.");
      if(!body.referredUserId&&!body.referredBusinessId) throw new BusinessError("REFERRAL_TARGET_REQUIRED",422,"A referred user or business is required.");
      await businessDatabase().query(
        "INSERT INTO affiliate_referrals (affiliate_id,referred_user_id,referred_business_id,referral_type,status,source) VALUES ($1,$2,$3,$4,'registered',$5) ON CONFLICT DO NOTHING",
        [affiliate.rows[0]!.id,body.referredUserId??null,body.referredBusinessId??null,body.referralType,body.source??null],
      );
      response.status(201).json({data:{status:"registered"}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/admin/affiliate-commissions", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      if(!user.roles.some((role)=>role.key==="super_admin")) throw new AuthError("ACCESS_DENIED",403,"Super Admin access is required.");
      const body=z.object({affiliateCode:z.string().min(1).max(40),referralId:z.string().uuid(),sourceType:z.string().min(1).max(80),sourceReference:z.string().min(1).max(160),amountMinor:z.number().int().nonnegative(),ruleSnapshot:z.record(z.string(),z.unknown()).default({})}).strict().parse(request.body);
      const affiliate=await businessDatabase().query<{id:string;status:string}>("SELECT id,status FROM affiliates WHERE affiliate_code=$1",[body.affiliateCode]);
      if(!affiliate.rowCount||affiliate.rows[0]!.status!=="active") throw new BusinessError("INVALID_AFFILIATE",409,"Affiliate is not active.");
      const referral=await businessDatabase().query<{id:string;affiliate_id:string}>("SELECT id,affiliate_id FROM affiliate_referrals WHERE id=$1",[body.referralId]);
      if(!referral.rowCount||referral.rows[0]!.affiliate_id!==affiliate.rows[0]!.id) throw new BusinessError("REFERRAL_NOT_FOUND",404,"Referral is not linked to this affiliate.");
      const result=await businessDatabase().query<{id:string}>(
        "INSERT INTO affiliate_commissions (affiliate_id,referral_id,source_type,source_reference,amount_minor,status,rule_snapshot) VALUES ($1,$2,$3,$4,$5,'pending',$6) RETURNING id",
        [affiliate.rows[0]!.id,body.referralId,body.sourceType,body.sourceReference,body.amountMinor,JSON.stringify(body.ruleSnapshot)],
      );
      await businessDatabase().query(
        "INSERT INTO affiliate_commission_ledger (affiliate_id,commission_id,kind,amount_minor,debit_or_credit,description,idempotency_key) VALUES ($1,$2,'pending',$3,'credit','Affiliate commission pending',$4)",
        [affiliate.rows[0]!.id,result.rows[0]!.id,body.amountMinor,`commission-pending:${body.sourceType}:${body.sourceReference}`],
      );
      response.status(201).json({data:{id:result.rows[0]!.id,status:"pending"}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/admin/affiliate-commissions/:commissionId/status", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      if(!user.roles.some((role)=>role.key==="super_admin")) throw new AuthError("ACCESS_DENIED",403,"Super Admin access is required.");
      const body=z.object({status:z.enum(["eligible","under_review","approved","payable","reversed","rejected"]),reason:z.string().max(1000).nullable().optional()}).strict().parse(request.body);
      const commission=await businessDatabase().query<{id:string;affiliate_id:string;amount_minor:number;source_type:string;source_reference:string}>("SELECT id,affiliate_id,amount_minor,source_type,source_reference FROM affiliate_commissions WHERE id=$1",[request.params.commissionId]);
      if(!commission.rowCount) throw new BusinessError("NOT_FOUND",404,"Commission not found.");
      await businessDatabase().transaction(async(executor)=>{
        await executor.query("UPDATE affiliate_commissions SET status=$2,approval_reason=$3,approved_at=CASE WHEN $2='approved' THEN now() ELSE approved_at END WHERE id=$1",[request.params.commissionId,body.status,body.reason??null]);
        await executor.query(
          "INSERT INTO affiliate_commission_ledger (affiliate_id,commission_id,kind,amount_minor,debit_or_credit,description,idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7)",
          [commission.rows[0]!.affiliate_id,commission.rows[0]!.id,body.status==="reversed"?"reversed":body.status==="rejected"?"reversed":body.status,commission.rows[0]!.amount_minor,
            body.status==="reversed"||body.status==="rejected"?"debit":"credit",body.reason??`Commission ${body.status}`,`commission:${body.status}:${commission.rows[0]!.source_type}:${commission.rows[0]!.source_reference}`],
        );
      });
      response.status(204).end();
    }catch(error){next(error);}
  });

  app.post("/api/v1/affiliates/payout-requests", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({amountMinor:z.number().int().positive(),minimumCheckMinor:z.number().int().positive().default(100000)}).strict().parse(request.body);
      const affiliate=await businessDatabase().query<{id:string;status:string}>("SELECT id,status FROM affiliates WHERE user_id=$1",[user.id]);
      if(!affiliate.rowCount||affiliate.rows[0]!.status!=="active") throw new BusinessError("AFFILIATE_INACTIVE",403,"Affiliate account is not active.");
      if(body.amountMinor<body.minimumCheckMinor) throw new BusinessError("MINIMUM_PAYOUT",422,"Amount is below the configured minimum payout.");
      const payable=await businessDatabase().query<{amount:number}>(
        `SELECT COALESCE(SUM(amount_minor) FILTER (WHERE status='payable'),0) - COALESCE(SUM(amount_minor) FILTER (WHERE status='paid'),0) AS amount FROM affiliate_commissions WHERE affiliate_id=$1`,
        [affiliate.rows[0]!.id],
      );
      if(Number(payable.rows[0]!.amount)<body.amountMinor) throw new BusinessError("INSUFFICIENT_PAYOUT_BALANCE",409,"Insufficient payable commission balance.");
      const payout=await businessDatabase().query<{id:string}>(
        "INSERT INTO affiliate_payouts (affiliate_id,amount_minor,status,minimum_check_minor) VALUES ($1,$2,'requested',$3) RETURNING id",
        [affiliate.rows[0]!.id,body.amountMinor,body.minimumCheckMinor],
      );
      await businessDatabase().query("INSERT INTO affiliate_payout_requests (payout_id,affiliate_id,status) VALUES ($1,$2,'requested')",[payout.rows[0]!.id,affiliate.rows[0]!.id]);
      response.status(201).json({data:{id:payout.rows[0]!.id,status:"requested"}});
    }catch(error){next(error);}
  });

  app.get("/api/v1/affiliates/dashboard", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const affiliate=await businessDatabase().query<{id:string;affiliate_code:string;status:string}>("SELECT id,affiliate_code,status FROM affiliates WHERE user_id=$1",[user.id]);
      if(!affiliate.rowCount) throw new BusinessError("NOT_FOUND",404,"Affiliate account not found.");
      const stats=await businessDatabase().query(
        `SELECT COUNT(*)::int AS referral_count,
                COALESCE(SUM(amount_minor) FILTER (WHERE status='approved'),0) AS approved_amount,
                COALESCE(SUM(amount_minor) FILTER (WHERE status='payable'),0) AS payable_amount,
                COALESCE(SUM(amount_minor) FILTER (WHERE status='paid'),0) AS paid_amount,
                COALESCE(SUM(amount_minor) FILTER (WHERE status='reversed'),0) AS reversed_amount
         FROM affiliate_commissions WHERE affiliate_id=$1`,
        [affiliate.rows[0]!.id],
      );
      response.json({data:{affiliate:affiliate.rows[0],performance:stats.rows[0]}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/orders/checkout", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      if(!user.roles.some((role)=>role.key==="customer")) throw new AuthError("ACCESS_DENIED",403,"Customer account required.");
      const body=z.object({businessId:z.string().uuid(),addressId:z.string().uuid(),paymentMethod:z.enum(["cod","online"]),couponCode:z.string().max(80).nullable().optional()}).strict().parse(request.body);
      const db=businessDatabase();
      const address=await db.query<{pin_code:string;address_line1:string;address_line2:string|null;city:string;state:string;latitude:string|null;longitude:string|null}>(
        "SELECT pin_code,address_line1,address_line2,city,state,latitude,longitude FROM customer_addresses WHERE id=$1 AND customer_id=$2",[body.addressId,user.id]);
      if(!address.rowCount) throw new BusinessError("ACCESS_DENIED",403,"Delivery address not found.");
      await assertPinCodeServiceable(db,body.businessId,address.rows[0]!.pin_code);
      const deliveryAddress=[address.rows[0]!.address_line1,address.rows[0]!.address_line2,address.rows[0]!.city,address.rows[0]!.state,address.rows[0]!.pin_code]
        .filter(Boolean).join(", ");
      const pickup=await db.query<{line:string}>(
        "SELECT concat_ws(', ',door_number,street,area,city,state,pin_code) AS line FROM business_addresses WHERE business_id=$1 ORDER BY is_registered DESC, created_at LIMIT 1",[body.businessId]);
      const cart=await db.query<{id:string}>("SELECT id FROM carts WHERE customer_id=$1 AND business_id=$2",[user.id,body.businessId]);
      if(!cart.rowCount) throw new BusinessError("CART_EMPTY",409,"Cart is empty.");
      if(body.paymentMethod==="online") throw new BusinessError("PAYMENT_GATEWAY_NOT_CONFIGURED",503,"Online payment gateway is not configured.");
      const items=await db.query<{product_id:string;variant_id:string|null;quantity:number;regular_price_minor:number;sale_price_minor:number|null;tax_percent:number;stock_quantity:number;status:string;variant_stock:number|null;variant_active:boolean|null;variant_price:number|null}>(
        `SELECT ci.product_id,ci.variant_id,ci.quantity,p.regular_price_minor,p.sale_price_minor,p.tax_percent,p.stock_quantity,p.status,
                pv.stock_quantity AS variant_stock,pv.active AS variant_active,pv.price_minor AS variant_price
         FROM cart_items ci JOIN products p ON p.id=ci.product_id LEFT JOIN product_variants pv ON pv.id=ci.variant_id
         WHERE ci.cart_id=$1`,
        [cart.rows[0]!.id],
      );
      if(!items.rowCount) throw new BusinessError("CART_EMPTY",409,"Cart is empty.");
      for(const item of items.rows){
        const stock=item.variant_id?item.variant_stock:item.stock_quantity;
        if(item.status!=="active" || (item.variant_id && !item.variant_active) || stock===null || stock<item.quantity) throw new BusinessError("OUT_OF_STOCK",409,"Cart contents changed or are out of stock.");
      }
      // A variant's own price wins over the product price; sale price applies to the product price only.
      const unitPriceOf=(item:{variant_price:number|null;sale_price_minor:number|null;regular_price_minor:number})=>Number(item.variant_price??item.sale_price_minor??item.regular_price_minor);
      const subtotal=items.rows.reduce((sum,item)=>sum+unitPriceOf(item)*item.quantity,0);
      const orderNumber=`OSS-${Date.now()}-${Math.floor(Math.random()*1000)}`;
      const couponCode=body.couponCode?.trim().toUpperCase()||null;
      const discountMinor=couponCode?await couponDiscountFor(db,{code:couponCode,businessId:body.businessId,customerId:user.id,subtotalMinor:subtotal}):0;
      // GST is charged on what the customer pays after the coupon, so each line's share of the discount comes off before its tax.
      const lineDiscounts=allocateDiscount(items.rows.map((item)=>unitPriceOf(item)*item.quantity),discountMinor);
      const lineTaxes=items.rows.map((item,index)=>Math.round((unitPriceOf(item)*item.quantity-lineDiscounts[index]!)*Number(item.tax_percent)/100));
      const taxMinor=lineTaxes.reduce((sum,tax)=>sum+tax,0);
      // Orders on a business's own subdomain carry no platform fee. Orders on the OSS platform carry 3%, paid by the owner.
      const channel=isSubdomainHost(request.hostname)?"subdomain":"oss";
      const customerRow=address.rows[0]!;
      const deliveryFee=await deliveryFeeFor(db,{businessId:body.businessId,pinCode:customerRow.pin_code,
        customer:customerRow.latitude!==null&&customerRow.longitude!==null?{latitude:Number(customerRow.latitude),longitude:Number(customerRow.longitude)}:null});
      const platformFeeMinor=channel==="oss"?Math.round(subtotal*PRODUCT_PLATFORM_FEE_PERCENT/100):0;
      const result=await db.transaction(async(executor)=>{
        const order=await executor.query<{id:string}>(
          `INSERT INTO orders (business_id,customer_id,address_id,order_number,status,payment_status,subtotal_minor,tax_minor,payable_minor,coupon_code,discount_minor,channel,platform_fee_minor,delivery_fee_minor)
           VALUES ($1,$2,$3,$4,'pending','pending',$5::bigint,$6::bigint,$5::bigint+$6::bigint-$7::bigint+$11::bigint,$8,$7::bigint,$9,$10::bigint,$11::bigint) RETURNING id`,
          [body.businessId,user.id,body.addressId,orderNumber,subtotal,taxMinor,discountMinor,couponCode,channel,platformFeeMinor,deliveryFee],
        );
        if(couponCode&&discountMinor>0){
          const coupon=await executor.query<{id:string}>("SELECT id FROM crm_coupons WHERE code=$1",[couponCode]);
          await executor.query(
            "INSERT INTO crm_coupon_redemptions (coupon_id,customer_id,source_type,source_reference,discount_minor) VALUES ($1,$2,'order',$3,$4)",
            [coupon.rows[0]!.id,user.id,orderNumber,discountMinor],
          );
        }
        for(const [index,item] of items.rows.entries()){
          const price=unitPriceOf(item);
          const itemTax=lineTaxes[index]!;
          await executor.query(
            "INSERT INTO order_items(order_id,product_id,variant_id,product_name,sku,unit_price_minor,quantity,tax_minor,line_total_minor) SELECT $1,$2,$3,p.name,p.sku,$4::bigint,$5::integer,$6::bigint,$4::bigint*$5::integer FROM products p WHERE p.id=$2",
            [order.rows[0]!.id,item.product_id,item.variant_id,price,item.quantity,itemTax],
          );
          if(item.variant_id){
            const updated=await executor.query("UPDATE product_variants SET stock_quantity=stock_quantity-$1 WHERE id=$2 AND stock_quantity >= $1",[item.quantity,item.variant_id]);
            if(!updated.rowCount) throw new BusinessError("OUT_OF_STOCK",409,"Stock changed while checkout was in progress.");
          }else{
            const updated=await executor.query("UPDATE products SET stock_quantity=stock_quantity-$1 WHERE id=$2 AND stock_quantity >= $1",[item.quantity,item.product_id]);
            if(!updated.rowCount) throw new BusinessError("OUT_OF_STOCK",409,"Stock changed while checkout was in progress.");
          }
        }
        const storeLocation=await executor.query<{latitude:string|null;longitude:string|null}>("SELECT latitude,longitude FROM businesses WHERE id=$1",[body.businessId]);
        const pointOf=(latitude:string|null,longitude:string|null)=>latitude===null||longitude===null?null:{latitude:Number(latitude),longitude:Number(longitude)};
        await addOrderToRoute(executor,{
          businessId:body.businessId,orderId:order.rows[0]!.id,pinCode:address.rows[0]!.pin_code,
          pickupAddress:pickup.rows[0]?.line??null,deliveryAddress,codMinor:body.paymentMethod==="cod"?subtotal+taxMinor+deliveryFee:0,
          pickup:pointOf(storeLocation.rows[0]?.latitude??null,storeLocation.rows[0]?.longitude??null),
          drop:pointOf(address.rows[0]!.latitude,address.rows[0]!.longitude),
        });
        await executor.query("DELETE FROM cart_items WHERE cart_id=$1",[cart.rows[0]!.id]);
        await notifyBusinessOwner(executor,body.businessId,{kind:"order.new",title:`New order ${orderNumber}`,body:`Cash on delivery: ₹${((subtotal+taxMinor-discountMinor)/100).toFixed(2)}`,link:"/business"});
        return order.rows[0]!;
      });
      response.status(201).json({data:{id:result.id,orderNumber,status:"pending"}});
    }catch(error){next(error);}
  });

  app.get("/api/v1/orders", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const tenantId=typeof request.query.businessId==="string"?request.query.businessId:undefined;
      let result;
      const role=tenantId?await businessRoleFor(businessDatabase(),user,tenantId):null;
      if(role){
        // The owner and their staff see the business's orders. Staff see nothing outside this business.
        result=await businessDatabase().query("SELECT * FROM orders WHERE business_id=$1 ORDER BY created_at DESC",[tenantId]);
      }else if(user.roles.some((role)=>role.key==="business_owner")){
        if(!tenantId) throw new BusinessError("VALIDATION_FAILED",422,"businessId is required.");
        throw new BusinessError("ACCESS_DENIED",403,"You do not own this business.");
      }else{
        result=await businessDatabase().query("SELECT * FROM orders WHERE customer_id=$1 ORDER BY created_at DESC",[user.id]);
      }
      response.json({data:{items:result.rows}});
    }catch(error){next(error);}
  });

  // Production keeps uploads in the site's data folder, because the release folder is replaced on every deploy.
  const privateUploadDirectory = path.resolve(
    process.env.OSS_PRIVATE_DOCUMENTS_DIR ?? path.join(process.cwd(), ".private-business-documents"),
  );
  mkdirSync(privateUploadDirectory, { recursive: true });
  const documentUpload = multer({
    storage: multer.diskStorage({
      destination: (_request, _file, callback) => callback(null, privateUploadDirectory),
      filename: (_request, file, callback) => callback(null, `${randomUUID()}-${file.originalname.replace(/[^a-zA-Z0-9_.-]/g, "_")}`),
    }),
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    fileFilter: (_request, file, callback) => {
      if (!["application/pdf","image/jpeg","image/png"].includes(file.mimetype)) {
        callback(new BusinessError("INVALID_DOCUMENT_TYPE", 422, "Only PDF, JPG and PNG documents are accepted."));
        return;
      }
      callback(null, true);
    },
  });

  app.post(
    "/api/v1/business/registrations/:businessId/documents",
    documentUpload.single("document"),
    async (request, response, next) => {
      try {
        const user = await authenticatedUser(request, auth, config);
        requireBusinessOwner(user);
        if (!request.file) throw new BusinessError("DOCUMENT_REQUIRED", 422, "A document file is required.");
        const owned = await businessDatabase().query("SELECT id FROM businesses WHERE id=$1 AND owner_user_id=$2", [request.params.businessId, user.id]);
        if (!owned.rowCount) throw new BusinessError("ACCESS_DENIED", 403, "You do not own this business.");
        const documentType = typeof request.body.documentType === "string" ? request.body.documentType : "";
        if (!documentType) throw new BusinessError("DOCUMENT_TYPE_REQUIRED", 422, "Document type is required.");
        const result = await businessDatabase().query<{ id: string }>(
          `INSERT INTO business_documents
           (business_id,document_type,original_name,storage_path,mime_type,size_bytes,uploaded_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
          [request.params.businessId, documentType, request.file.originalname, request.file.path,
            request.file.mimetype, request.file.size, user.id],
        );
        response.status(201).json({ data: { id: result.rows[0]!.id, documentType, reviewStatus: "pending" } });
      } catch (error) {
        next(error);
      }
    },
  );

  app.get("/api/v1/admin/businesses", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      if (!user.roles.some((role) => role.key === "super_admin" || role.key === "oss_employee")) {
        throw new AuthError("ACCESS_DENIED", 403, "Super Admin or OSS employee access is required.");
      }
      const db = businessDatabase();
      const result = await db.query(
        `SELECT b.id,b.name,b.business_kind,b.status,b.requested_subdomain,b.created_at,
                c.name AS category_name,u.id AS owner_user_id,u.full_name AS owner_name,u.phone_e164 AS owner_phone,u.email AS owner_email
         FROM businesses b JOIN business_categories c ON c.id=b.category_id
         JOIN users u ON u.id=b.owner_user_id ORDER BY b.created_at DESC LIMIT 200`,
      );
      response.json({ data: { items: result.rows } });
    } catch (error) {
      next(error);
    }
  });

  app.patch("/api/v1/admin/businesses/:businessId/status", async (request, response, next) => {
    try {
      const user = await authenticatedUser(request, auth, config);
      if (!user.roles.some((role) => role.key === "super_admin" || role.key === "oss_employee")) {
        throw new AuthError("ACCESS_DENIED", 403, "Super Admin or OSS employee access is required.");
      }
      const body = z.object({
        status: z.enum(["pending_admin_approval","active","rejected","suspended","expired"]),
        reason: z.string().max(1000).nullable().optional(),
      }).strict().parse(request.body);
      const db = businessDatabase();
      const current = await db.query<{ status: string }>("SELECT status FROM businesses WHERE id=$1", [request.params.businessId]);
      if (!current.rowCount) throw new BusinessError("NOT_FOUND", 404, "Business not found.");
      if (body.status === "active") {
        const paid = await db.query(
          "SELECT 1 FROM subscriptions s JOIN subscription_transactions t ON t.subscription_id=s.id WHERE s.business_id=$1 AND t.status='successful'",
          [request.params.businessId],
        );
        if (!paid.rowCount) throw new BusinessError("PAYMENT_REQUIRED", 409, "A successful verified payment is required for activation.");
      }
      await db.transaction(async (executor) => {
        await executor.query("UPDATE businesses SET status=$2,updated_at=now() WHERE id=$1", [request.params.businessId, body.status]);
        await executor.query(
          "INSERT INTO business_status_history (business_id,from_status,to_status,changed_by,reason) VALUES ($1,$2,$3,$4,$5)",
          [request.params.businessId,current.rows[0]!.status,body.status,user.id,body.reason ?? null],
        );
        await executor.query(
          "INSERT INTO business_approval_history (business_id,action,actor_id,reason) VALUES ($1,$2,$3,$4)",
          [request.params.businessId, body.status === "rejected" ? "rejected" : body.status === "suspended" ? "suspended" : body.status === "active" ? "approved" : "correction_requested", user.id, body.reason ?? null],
        );
        await executor.query(
          "INSERT INTO platform_audit_logs (actor_id,action,target_type,target_id,previous_value,new_value,reason) VALUES ($1,'business.status_change','business',$2,$3,$4,$5)",
          [user.id,request.params.businessId,JSON.stringify({status:current.rows[0]!.status}),JSON.stringify({status:body.status}),body.reason??null],
        );
      });
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/v1/admin/mobile/dashboard", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      if(!user.roles.some((role)=>role.key==="super_admin")) throw new AuthError("ACCESS_DENIED",403,"Super Admin access is required.");
      const db=businessDatabase();
      const [
        businesses,customers,employees,affiliates,products,orders,
        subscriptions,subscriptionRevenue,commissions,affiliateLiabilities,
        tickets,incidents,
      ]=await Promise.all([
        db.query("SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE status='active')::int AS active,COUNT(*) FILTER (WHERE status='pending_admin_approval')::int AS pending,COUNT(*) FILTER (WHERE status='suspended')::int AS suspended FROM businesses"),
        db.query("SELECT COUNT(*)::int AS total FROM users u JOIN user_role_assignments ura ON ura.user_id=u.id JOIN roles r ON r.id=ura.role_id WHERE r.role_key='customer' AND ura.revoked_at IS NULL"),
        db.query("SELECT COUNT(*)::int AS total FROM user_role_assignments ura JOIN roles r ON r.id=ura.role_id WHERE r.role_key IN ('oss_employee','crm_executive','finance_admin') AND ura.revoked_at IS NULL"),
        db.query("SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE status='active')::int AS active,COUNT(*) FILTER (WHERE status='pending_verification' OR status='pending_approval')::int AS pending FROM affiliates"),
        db.query("SELECT COUNT(*)::int AS total FROM products"),
        db.query("SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE status='pending')::int AS pending FROM orders"),
        db.query("SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE status='expired')::int AS expired,COUNT(*) FILTER (WHERE status='active')::int AS active FROM subscriptions"),
        db.query("SELECT COALESCE(SUM(grand_total_minor) FILTER (WHERE status='paid'),0) AS collected FROM oss_subscription_invoices"),
        db.query("SELECT COALESCE(SUM(commission_minor),0) AS total FROM billing_commissions"),
        db.query("SELECT COALESCE(SUM(commission_minor) FILTER (WHERE status IN ('pending','payable')),0) AS payable FROM billing_commissions"),
        db.query("SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE status IN ('open','assigned','in_progress','waiting_for_customer'))::int AS pending FROM crm_support_tickets"),
        db.query("SELECT COUNT(*)::int AS open_count FROM platform_incidents WHERE resolved_at IS NULL"),
      ]);
      const [orderStatus,dailyActivity]=await Promise.all([
        db.query("SELECT status,COUNT(*)::int AS count FROM orders GROUP BY status ORDER BY count DESC"),
        db.query("SELECT d::date AS day,COALESCE(o.count,0)::int AS orders,COALESCE(b.count,0)::int AS businesses FROM generate_series(CURRENT_DATE-13,CURRENT_DATE,INTERVAL '1 day') d LEFT JOIN (SELECT created_at::date AS day,COUNT(*)::int AS count FROM orders GROUP BY 1) o ON o.day=d::date LEFT JOIN (SELECT created_at::date AS day,COUNT(*)::int AS count FROM businesses GROUP BY 1) b ON b.day=d::date ORDER BY d"),
      ]);
      response.json({data:{
        businesses:businesses.rows[0],
        customers:customers.rows[0],
        employees:employees.rows[0],
        affiliates:affiliates.rows[0],
        products:products.rows[0],
        orders:orders.rows[0],
        subscriptions:subscriptions.rows[0],
        subscriptionRevenue:subscriptionRevenue.rows[0],
        platformCommissions:commissions.rows[0],
        affiliatePayableLiabilities:affiliateLiabilities.rows[0],
        support:tickets.rows[0],
        systemIncidents:incidents.rows[0],
        orderStatus:orderStatus.rows,
        dailyActivity:dailyActivity.rows,
        generatedAt:new Date().toISOString(),
      }});
    }catch(error){next(error);}
  });

  app.get("/api/v1/admin/mobile/audit-logs", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      if(!user.roles.some((role)=>role.key==="super_admin")) throw new AuthError("ACCESS_DENIED",403,"Super Admin access is required.");
      const result=await businessDatabase().query(
        "SELECT id,actor_id,action,target_type,target_id,previous_value,new_value,reason,trace_id,created_at FROM platform_audit_logs ORDER BY created_at DESC LIMIT 200",
      );
      response.json({data:{items:result.rows}});
    }catch(error){next(error);}
  });

  app.get("/api/v1/admin/mobile/support", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      if(!user.roles.some((role)=>role.key==="super_admin")) throw new AuthError("ACCESS_DENIED",403,"Super Admin access is required.");
      const result=await businessDatabase().query(
        "SELECT id,ticket_number,tenant_id,customer_id,category,description,priority,assigned_to,status,created_at,updated_at,resolved_at FROM crm_support_tickets ORDER BY created_at DESC LIMIT 200",
      );
      response.json({data:{items:result.rows}});
    }catch(error){next(error);}
  });

  app.get("/api/v1/admin/mobile/system-health", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      if(!user.roles.some((role)=>role.key==="super_admin")) throw new AuthError("ACCESS_DENIED",403,"Super Admin access is required.");
      await businessDatabase().query("SELECT 1");
      const incidents=await businessDatabase().query("SELECT severity,source,title,detail,created_at FROM platform_incidents WHERE resolved_at IS NULL ORDER BY created_at DESC LIMIT 50");
      response.json({data:{api:"healthy",database:"connected",incidents:incidents.rows,checkedAt:new Date().toISOString()}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/delivery/profile", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      if(!user.roles.some((role)=>role.key==="delivery_boy")) throw new AuthError("ACCESS_DENIED",403,"Delivery Boy role is required.");
      const body=z.object({
        fullName:z.string().min(1).max(160),phone:z.string().max(40).nullable().optional(),
        email:z.string().email().nullable().optional(),address:z.string().max(500).nullable().optional(),
        vehicleType:z.string().max(80).nullable().optional(),vehicleRegistration:z.string().max(40).nullable().optional(),
        licenceNumber:z.string().max(40).nullable().optional(),emergencyContact:z.string().max(40).nullable().optional(),
        profilePhotoPath:z.string().max(500).nullable().optional(),
      }).strict().parse(request.body);
      const result=await businessDatabase().query<{id:string}>(
        `INSERT INTO delivery_profiles (user_id,full_name,phone,email,address,vehicle_type,vehicle_registration,licence_number,emergency_contact,profile_photo_path)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (user_id) DO UPDATE SET full_name=EXCLUDED.full_name,phone=EXCLUDED.phone,email=EXCLUDED.email,
         address=EXCLUDED.address,vehicle_type=EXCLUDED.vehicle_type,vehicle_registration=EXCLUDED.vehicle_registration,
         licence_number=EXCLUDED.licence_number,emergency_contact=EXCLUDED.emergency_contact,
         profile_photo_path=EXCLUDED.profile_photo_path,updated_at=now() RETURNING id`,
        [user.id,body.fullName,body.phone??null,body.email??null,body.address??null,body.vehicleType??null,body.vehicleRegistration?.toUpperCase()??null,body.licenceNumber??null,body.emergencyContact??null,body.profilePhotoPath??null],
      );
      response.status(201).json({data:{id:result.rows[0]!.id,approvalStatus:"pending"}});
    }catch(error){next(error);}
  });

  app.patch("/api/v1/delivery/availability", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({availability:z.enum(["online","offline","busy"]) }).strict().parse(request.body);
      const profile=await businessDatabase().query<{id:string;approval_status:string}>("SELECT id,approval_status FROM delivery_profiles WHERE user_id=$1",[user.id]);
      if(!profile.rowCount) throw new BusinessError("PROFILE_REQUIRED",404,"Delivery profile not found.");
      if(profile.rows[0]!.approval_status!=="approved"&&body.availability==="online") throw new BusinessError("NOT_APPROVED",403,"Delivery profile is not approved.");
      await businessDatabase().query("UPDATE delivery_profiles SET availability_status=$2,updated_at=now() WHERE id=$1",[profile.rows[0]!.id,body.availability]);
      response.status(204).end();
    }catch(error){next(error);}
  });

  app.post("/api/v1/delivery/assignments/:assignmentId/accept", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      if(!user.roles.some((role)=>role.key==="delivery_boy")) throw new AuthError("ACCESS_DENIED",403,"Delivery Boy role is required.");
      const profile=await businessDatabase().query<{id:string;approval_status:string;availability_status:string}>("SELECT id,approval_status,availability_status FROM delivery_profiles WHERE user_id=$1",[user.id]);
      if(!profile.rowCount||profile.rows[0]!.approval_status!=="approved") throw new BusinessError("NOT_APPROVED",403,"Delivery profile is not approved.");
      if(profile.rows[0]!.availability_status==="offline") throw new BusinessError("OFFLINE",409,"Set availability online before accepting assignments.");
      const db=businessDatabase();
      await db.transaction(async(executor)=>{
        const assignment=await executor.query<{id:string;status:string;delivery_profile_id:string|null;assignment_expires_at:string|null}>(
          "SELECT id,status,delivery_profile_id,assignment_expires_at FROM delivery_assignments WHERE id=$1",
          [request.params.assignmentId],
        );
        if(!assignment.rowCount) throw new BusinessError("NOT_FOUND",404,"Assignment not found.");
        const row=assignment.rows[0]!;
        if(row.status!=="assigned") throw new BusinessError("ASSIGNMENT_NOT_AVAILABLE",409,"Assignment is no longer available.");
        if(row.assignment_expires_at&&new Date(row.assignment_expires_at)<=new Date()) throw new BusinessError("ASSIGNMENT_EXPIRED",409,"Assignment has expired.");
        if(row.delivery_profile_id&&row.delivery_profile_id!==profile.rows[0]!.id) throw new BusinessError("ASSIGNMENT_NOT_AVAILABLE",409,"Assignment belongs to another delivery partner.");
        const updated=await executor.query(
          "UPDATE delivery_assignments SET delivery_profile_id=$2,status='accepted',accepted_at=now(),updated_at=now() WHERE id=$1 AND status='assigned'",
          [request.params.assignmentId,profile.rows[0]!.id],
        );
        if(!updated.rowCount) throw new BusinessError("ASSIGNMENT_NOT_AVAILABLE",409,"Assignment was accepted by another delivery partner.");
        await executor.query("UPDATE delivery_profiles SET availability_status='busy',updated_at=now() WHERE id=$1",[profile.rows[0]!.id]);
        await executor.query(
          "INSERT INTO delivery_status_history (assignment_id,from_status,to_status,changed_by,note) VALUES ($1,'assigned','accepted',$2,'Assignment accepted')",
          [request.params.assignmentId,user.id],
        );
      });
      response.status(204).end();
    }catch(error){next(error);}
  });

  app.patch("/api/v1/delivery/assignments/:assignmentId/status", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({status:z.enum(["reaching_pickup","arrived_pickup","picked_up","on_the_way","reaching_customer","delivered","failed","cancelled","returned"]),deliveryOtp:z.string().max(8).nullable().optional(),note:z.string().max(1000).nullable().optional()}).strict().parse(request.body);
      const profile=await businessDatabase().query<{id:string}>("SELECT id FROM delivery_profiles WHERE user_id=$1",[user.id]);
      if(!profile.rowCount) throw new BusinessError("PROFILE_REQUIRED",404,"Delivery profile not found.");
      const assignment=await businessDatabase().query<{status:string;delivery_profile_id:string|null}>("SELECT status,delivery_profile_id FROM delivery_assignments WHERE id=$1",[request.params.assignmentId]);
      if(!assignment.rowCount||assignment.rows[0]!.delivery_profile_id!==profile.rows[0]!.id) throw new BusinessError("ACCESS_DENIED",403,"Assignment does not belong to you.");
      const allowed:Record<string,string[]>={
        accepted:["reaching_pickup","failed","cancelled"],
        reaching_pickup:["arrived_pickup","failed","cancelled"],
        arrived_pickup:["picked_up","failed","cancelled"],
        picked_up:["on_the_way","failed","cancelled","returned"],
        on_the_way:["reaching_customer","failed","cancelled","returned"],
        reaching_customer:["delivered","failed","cancelled","returned"],
      };
      if(!(allowed[assignment.rows[0]!.status]??[]).includes(body.status)) throw new BusinessError("INVALID_STATUS_TRANSITION",409,"This delivery status transition is not allowed.");
      if(body.status==="delivered"&&body.deliveryOtp&&body.deliveryOtp.length<4) throw new BusinessError("INVALID_DELIVERY_OTP",422,"A valid delivery OTP is required.");
      await businessDatabase().transaction(async(executor)=>{
        await executor.query("UPDATE delivery_assignments SET status=$2,delivered_at=CASE WHEN $2='delivered' THEN now() ELSE delivered_at END,updated_at=now() WHERE id=$1",[request.params.assignmentId,body.status]);
        await executor.query("INSERT INTO delivery_status_history (assignment_id,from_status,to_status,changed_by,note) VALUES ($1,$2,$3,$4,$5)",[request.params.assignmentId,assignment.rows[0]!.status,body.status,user.id,body.note??null]);
        if(body.status==="delivered"){
          // Cash on delivery is collected at the door, so the order is paid when it is delivered.
          const order=await executor.query<{id:string;business_id:string;order_number:string;subtotal_minor:string;discount_minor:string;tax_minor:string;payable_minor:string;platform_fee_minor:string;delivery_fee_minor:string}>(
            `UPDATE orders SET status='delivered',payment_status='paid'
             WHERE id=(SELECT order_id FROM delivery_assignments WHERE id=$1) AND status<>'delivered'
             RETURNING id,business_id,order_number,subtotal_minor,discount_minor,tax_minor,payable_minor,platform_fee_minor,delivery_fee_minor`,
            [request.params.assignmentId],
          );
          if(order.rowCount){
            const row=order.rows[0]!;
            // The delivery boy holds the cash until they hand it in to OSS (see cod-ledger-routes).
            await executor.query(
              "INSERT INTO cod_ledger_entries (delivery_user_id,kind,order_id,amount_minor) VALUES ($1,'collected',$2,$3) ON CONFLICT DO NOTHING",
              [user.id,row.id,Number(row.payable_minor)],
            );
            // OSS owes the business its sale plus tax, less any discount it funds and the platform fee. The delivery boy is owed the delivery charge.
            const businessShare=Number(row.subtotal_minor)-Number(row.discount_minor)+Number(row.tax_minor)-Number(row.platform_fee_minor);
            await executor.query(
              "INSERT INTO oss_payouts (payee_type,payee_business_id,source_type,source_id,amount_minor) VALUES ('business',$1,'order',$2,$3) ON CONFLICT DO NOTHING",
              [row.business_id,row.id,businessShare],
            );
            // The OSS platform fee on main-site orders is OSS commission. Subdomain orders carry no fee, so nothing is written for them.
            if(Number(row.platform_fee_minor)>0){
              await executor.query(
                `INSERT INTO billing_commissions (business_id,source_type,source_reference,gross_minor,commission_minor,tax_minor,vendor_payable_minor,idempotency_key)
                 VALUES ($1,'order',$2,$3,$4,0,$5,$6) ON CONFLICT DO NOTHING`,
                [row.business_id,row.order_number,Number(row.subtotal_minor)-Number(row.discount_minor),Number(row.platform_fee_minor),businessShare,`order-commission:${row.order_number}`],
              );
            }
            if(Number(row.delivery_fee_minor)>0){
              await executor.query(
                "INSERT INTO oss_payouts (payee_type,payee_business_id,payee_user_id,source_type,source_id,amount_minor) VALUES ('delivery',$1,$2,'order',$3,$4) ON CONFLICT DO NOTHING",
                [row.business_id,user.id,row.id,Number(row.delivery_fee_minor)],
              );
            }
            await postAutoEntry(executor,{businessId:row.business_id,key:`order:${row.order_number}`,description:`Order ${row.order_number} delivered`,entryDate:todayInIndia(),lines:[
              {account:"cash",debitMinor:Number(row.payable_minor)},
              {account:"shopSales",creditMinor:Number(row.subtotal_minor)-Number(row.discount_minor)},
              {account:"gstPayable",creditMinor:Number(row.tax_minor)},
            ]});
          }
        }
        if(isTerminalAssignmentStatus(body.status)){
          await releaseAgentIfIdle(executor,profile.rows[0]!.id);
          const route=await executor.query<{route_id:string|null}>("SELECT route_id FROM delivery_assignments WHERE id=$1",[request.params.assignmentId]);
          if(route.rows[0]?.route_id) await completeRouteIfDone(executor,route.rows[0].route_id);
        }
      });
      response.status(204).end();
    }catch(error){next(error);}
  });

  app.post("/api/v1/delivery/assignments/:assignmentId/location", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180),accuracyM:z.number().positive().nullable().optional()}).strict().parse(request.body);
      const profile=await businessDatabase().query<{id:string}>("SELECT id FROM delivery_profiles WHERE user_id=$1",[user.id]);
      if(!profile.rowCount) throw new BusinessError("PROFILE_REQUIRED",404,"Delivery profile not found.");
      const owned=await businessDatabase().query("SELECT id FROM delivery_assignments WHERE id=$1 AND delivery_profile_id=$2",[request.params.assignmentId,profile.rows[0]!.id]);
      if(!owned.rowCount) throw new AuthError("ACCESS_DENIED",403,"Assignment does not belong to you.");
      await businessDatabase().query(
        "INSERT INTO delivery_location_updates (assignment_id,delivery_profile_id,latitude,longitude,accuracy_m) VALUES ($1,$2,$3,$4,$5)",
        [request.params.assignmentId,profile.rows[0]!.id,body.latitude,body.longitude,body.accuracyM??null],
      );
      response.status(201).json({data:{status:"recorded"}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/delivery/assignments/:assignmentId/cod", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({expectedMinor:z.number().int().nonnegative(),collectedMinor:z.number().int().nonnegative(),collectionReference:z.string().max(160).nullable().optional()}).strict().parse(request.body);
      const profile=await businessDatabase().query<{id:string}>("SELECT id FROM delivery_profiles WHERE user_id=$1",[user.id]);
      if(!profile.rowCount) throw new BusinessError("PROFILE_REQUIRED",404,"Delivery profile not found.");
      const owned=await businessDatabase().query("SELECT id FROM delivery_assignments WHERE id=$1 AND delivery_profile_id=$2",[request.params.assignmentId,profile.rows[0]!.id]);
      if(!owned.rowCount) throw new AuthError("ACCESS_DENIED",403,"Assignment does not belong to you.");
      await businessDatabase().query(
        "INSERT INTO delivery_cod_records (assignment_id,expected_minor,collected_minor,status,collection_reference) VALUES ($1,$2,$3,'collected',$4)",
        [request.params.assignmentId,body.expectedMinor,body.collectedMinor,body.collectionReference??null],
      );
      response.status(201).json({data:{status:"collected"}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/fleet/vehicles", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({
        businessId:z.string().uuid(),name:z.string().min(1).max(160),registrationNumber:z.string().min(1).max(40),
        category:z.string().min(1).max(80),vehicleType:z.string().max(80).nullable().optional(),
        manufacturer:z.string().max(80).nullable().optional(),model:z.string().max(80).nullable().optional(),
        manufacturingYear:z.number().int().min(1900).max(2100).nullable().optional(),
        seatingCapacity:z.number().int().positive().nullable().optional(),loadCapacity:z.number().positive().nullable().optional(),
        fuelType:z.string().max(40).nullable().optional(),ownershipType:z.string().max(40).nullable().optional(),
        purchaseDate:z.string().date().nullable().optional(),
      }).strict().parse(request.body);
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[body.businessId]);
      if(!owned.rowCount||String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new AuthError("ACCESS_DENIED",403,"You do not own this business.");
      const result=await businessDatabase().query<{id:string}>(
        "INSERT INTO fleet_vehicles (business_id,name,registration_number,category,vehicle_type,manufacturer,model,manufacturing_year,seating_capacity,load_capacity,fuel_type,ownership_type,purchase_date) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id",
        [body.businessId,body.name,body.registrationNumber.toUpperCase(),body.category,body.vehicleType??null,body.manufacturer??null,body.model??null,body.manufacturingYear??null,body.seatingCapacity??null,body.loadCapacity??null,body.fuelType??null,body.ownershipType??null,body.purchaseDate??null],
      );
      response.status(201).json({data:{id:result.rows[0]!.id,status:"available"}});
    }catch(error){next(error);}
  });

  app.get("/api/v1/fleet/vehicles", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const businessId=typeof request.query.businessId==="string"?request.query.businessId:undefined;
      if(!businessId) throw new BusinessError("VALIDATION_FAILED",422,"businessId is required.");
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[businessId]);
      if(!owned.rowCount||String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new AuthError("ACCESS_DENIED",403,"You do not own this business.");
      const result=await businessDatabase().query("SELECT * FROM fleet_vehicles WHERE business_id=$1 ORDER BY name",[businessId]);
      response.json({data:{items:result.rows}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/fleet/drivers", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({
        businessId:z.string().uuid(),fullName:z.string().min(1).max(160),phone:z.string().max(40).nullable().optional(),
        email:z.string().email().nullable().optional(),licenceNumber:z.string().max(40).nullable().optional(),
        licenceCategory:z.string().max(40).nullable().optional(),licenceExpiry:z.string().date().nullable().optional(),
        userId:z.string().uuid().nullable().optional(),
      }).strict().parse(request.body);
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[body.businessId]);
      if(!owned.rowCount||String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new AuthError("ACCESS_DENIED",403,"You do not own this business.");
      const result=await businessDatabase().query<{id:string}>(
        "INSERT INTO fleet_drivers (business_id,user_id,full_name,phone,email,licence_number,licence_category,licence_expiry) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
        [body.businessId,body.userId??null,body.fullName,body.phone??null,body.email??null,body.licenceNumber??null,body.licenceCategory??null,body.licenceExpiry??null],
      );
      response.status(201).json({data:{id:result.rows[0]!.id,status:"active"}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/fleet/trips", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({
        businessId:z.string().uuid(),vehicleId:z.string().uuid(),driverId:z.string().uuid(),
        tripCategory:z.string().min(1).max(80),pickupLocation:z.string().min(1).max(500),
        destinationLocation:z.string().min(1).max(500),scheduledStart:z.string().datetime({offset:true}),
        expectedEnd:z.string().datetime({offset:true}),purpose:z.string().max(1000).nullable().optional(),
      }).strict().parse(request.body);
      const db=businessDatabase();
      const owned=await db.query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[body.businessId]);
      if(!owned.rowCount||String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new AuthError("ACCESS_DENIED",403,"You do not own this business.");
      const vehicle=await db.query<{status:string}>("SELECT status FROM fleet_vehicles WHERE id=$1 AND business_id=$2",[body.vehicleId,body.businessId]);
      if(!vehicle.rowCount) throw new BusinessError("NOT_FOUND",404,"Vehicle not found.");
      if(vehicle.rows[0]!.status==="maintenance"||vehicle.rows[0]!.status==="inactive") throw new BusinessError("VEHICLE_UNAVAILABLE",409,"Vehicle is unavailable.");
      const driver=await db.query<{employment_status:string;identity_status:string;licence_expiry:string|null}>("SELECT employment_status,identity_status,licence_expiry FROM fleet_drivers WHERE id=$1 AND business_id=$2",[body.driverId,body.businessId]);
      if(!driver.rowCount) throw new BusinessError("NOT_FOUND",404,"Driver not found.");
      if(driver.rows[0]!.employment_status!=="active"||driver.rows[0]!.identity_status!=="verified") throw new BusinessError("DRIVER_UNAVAILABLE",409,"Driver is unavailable.");
      if(driver.rows[0]!.licence_expiry&&new Date(`${driver.rows[0]!.licence_expiry}T00:00:00Z`)<=new Date()) throw new BusinessError("LICENCE_EXPIRED",409,"Driver licence is expired.");
      if(new Date(body.expectedEnd)<=new Date(body.scheduledStart)) throw new BusinessError("INVALID_TRIP_TIME",422,"Expected end must be after scheduled start.");
      const vehicleConflict=await db.query(
        "SELECT id FROM fleet_trips WHERE vehicle_id=$1 AND status NOT IN ('completed','cancelled','failed') AND scheduled_start<$2 AND expected_end>$3",
        [body.vehicleId,body.expectedEnd,body.scheduledStart],
      );
      if(vehicleConflict.rowCount) throw new BusinessError("VEHICLE_CONFLICT",409,"Vehicle has an overlapping trip.");
      const driverConflict=await db.query(
        "SELECT id FROM fleet_trips WHERE driver_id=$1 AND status NOT IN ('completed','cancelled','failed') AND scheduled_start<$2 AND expected_end>$3",
        [body.driverId,body.expectedEnd,body.scheduledStart],
      );
      if(driverConflict.rowCount) throw new BusinessError("DRIVER_CONFLICT",409,"Driver has an overlapping trip.");
      const result=await db.transaction(async(executor)=>{
        const trip=await executor.query<{id:string}>(
          "INSERT INTO fleet_trips (business_id,vehicle_id,driver_id,trip_category,pickup_location,destination_location,scheduled_start,expected_end,purpose,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'scheduled') RETURNING id",
          [body.businessId,body.vehicleId,body.driverId,body.tripCategory,body.pickupLocation,body.destinationLocation,body.scheduledStart,body.expectedEnd,body.purpose??null],
        );
        await executor.query("UPDATE fleet_vehicles SET status='assigned',updated_at=now() WHERE id=$1",[body.vehicleId]);
        await executor.query("UPDATE fleet_drivers SET availability_status='assigned',updated_at=now() WHERE id=$1",[body.driverId]);
        await executor.query(
          "INSERT INTO fleet_assignments (business_id,vehicle_id,driver_id,starts_at,ends_at,status) VALUES ($1,$2,$3,$4,$5,'active')",
          [body.businessId,body.vehicleId,body.driverId,body.scheduledStart,body.expectedEnd],
        );
        await executor.query("INSERT INTO fleet_trip_history (trip_id,from_status,to_status,changed_by,note) VALUES ($1,NULL,'scheduled',$2,'Trip scheduled')",[trip.rows[0]!.id,user.id]);
        return trip.rows[0]!;
      });
      response.status(201).json({data:{id:result.id,status:"scheduled"}});
    }catch(error){next(error);}
  });

  app.patch("/api/v1/fleet/trips/:tripId/status", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({status:z.enum(["assigned","accepted","started","in_progress","completed","cancelled","failed"]),note:z.string().max(1000).nullable().optional()}).strict().parse(request.body);
      const trip=await businessDatabase().query<{status:string;business_id:string;vehicle_id:string;driver_id:string}>("SELECT status,business_id,vehicle_id,driver_id FROM fleet_trips WHERE id=$1",[request.params.tripId]);
      if(!trip.rowCount) throw new BusinessError("NOT_FOUND",404,"Trip not found.");
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[trip.rows[0]!.business_id]);
      if(!owned.rowCount||String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new AuthError("ACCESS_DENIED",403,"You do not own this trip.");
      const allowed:Record<string,string[]>={
        scheduled:["assigned","accepted","cancelled","failed"],
        assigned:["accepted","cancelled","failed"],
        accepted:["started","cancelled","failed"],
        started:["in_progress","cancelled","failed"],
        in_progress:["completed","cancelled","failed"],
      };
      if(!(allowed[trip.rows[0]!.status]??[]).includes(body.status)) throw new BusinessError("INVALID_STATUS_TRANSITION",409,"This trip status transition is not allowed.");
      await businessDatabase().transaction(async(executor)=>{
        await executor.query("UPDATE fleet_trips SET status=$2,actual_start=CASE WHEN $2='started' THEN COALESCE(actual_start,now()) ELSE actual_start END,actual_end=CASE WHEN $2 IN ('completed','cancelled','failed') THEN now() ELSE actual_end END,updated_at=now() WHERE id=$1",[request.params.tripId,body.status]);
        await executor.query("INSERT INTO fleet_trip_history (trip_id,from_status,to_status,changed_by,note) VALUES ($1,$2,$3,$4,$5)",[request.params.tripId,trip.rows[0]!.status,body.status,user.id,body.note??null]);
        if(body.status==="completed"||body.status==="cancelled"||body.status==="failed"){
          await executor.query("UPDATE fleet_vehicles SET status='available',updated_at=now() WHERE id=$1",[trip.rows[0]!.vehicle_id]);
          await executor.query("UPDATE fleet_drivers SET availability_status='available',updated_at=now() WHERE id=$1",[trip.rows[0]!.driver_id]);
          await executor.query("UPDATE fleet_assignments SET status='completed',ends_at=now() WHERE business_id=$1 AND vehicle_id=$2 AND driver_id=$3 AND status='active'",[trip.rows[0]!.business_id,trip.rows[0]!.vehicle_id,trip.rows[0]!.driver_id]);
        }
      });
      response.status(204).end();
    }catch(error){next(error);}
  });

  app.get("/api/v1/maps/provider-status", async (_request,response,next)=>{
    try{
      const result=await businessDatabase().query("SELECT provider,status,billing_status,configured_at,updated_at FROM maps_provider_config");
      response.json({data:{items:result.rows,externalRequestsAvailable:false}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/tracking/sessions", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({
        tenantId:z.string().uuid().nullable().optional(),vehicleId:z.string().uuid().nullable().optional(),
        deliveryAssignmentId:z.string().uuid().nullable().optional(),tripId:z.string().uuid().nullable().optional(),
        expiresAt:z.string().datetime({offset:true}).nullable().optional(),
      }).strict().parse(request.body);
      if(body.tenantId&&!user.roles.some((role)=>role.tenantId===body.tenantId)&&!user.roles.some((role)=>role.key==="super_admin")){
        throw new AuthError("ACCESS_DENIED",403,"You do not have access to this tenant.");
      }
      const result=await businessDatabase().query<{id:string}>(
        "INSERT INTO location_tracking_sessions (tenant_id,user_id,vehicle_id,delivery_assignment_id,trip_id,status,expires_at) VALUES ($1,$2,$3,$4,$5,'active',$6) RETURNING id",
        [body.tenantId??null,user.id,body.vehicleId??null,body.deliveryAssignmentId??null,body.tripId??null,body.expiresAt??null],
      );
      response.status(201).json({data:{id:result.rows[0]!.id,status:"active"}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/tracking/sessions/:sessionId/location", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({
        latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180),
        accuracyM:z.number().min(0).nullable().optional(),heading:z.number().nullable().optional(),
        speedMps:z.number().min(0).nullable().optional(),capturedAt:z.string().datetime({offset:true}),
        idempotencyKey:z.string().min(1).max(160),
      }).strict().parse(request.body);
      const session=await businessDatabase().query<{id:string;user_id:string;tenant_id:string|null;status:string;expires_at:string|null}>(
        "SELECT id,user_id,tenant_id,status,expires_at FROM location_tracking_sessions WHERE id=$1",
        [request.params.sessionId],
      );
      if(!session.rowCount) throw new BusinessError("NOT_FOUND",404,"Tracking session not found.");
      const row=session.rows[0]!;
      if(String(row.user_id)!==String(user.id)&&!user.roles.some((role)=>role.key==="super_admin")) throw new AuthError("ACCESS_DENIED",403,"Tracking session does not belong to you.");
      if(row.status!=="active"||(row.expires_at&&new Date(row.expires_at)<=new Date())) throw new BusinessError("SESSION_INACTIVE",409,"Tracking session is inactive or expired.");
      const captured=new Date(body.capturedAt);
      if(Number.isNaN(captured.getTime())||Math.abs(Date.now()-captured.getTime())>300000) throw new BusinessError("STALE_LOCATION",422,"Location update is stale.");
      await businessDatabase().query(
        "INSERT INTO location_updates (tracking_session_id,tenant_id,latitude,longitude,accuracy_m,heading,speed_mps,captured_at,source,idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'android',$9)",
        [row.id,row.tenant_id,body.latitude,body.longitude,body.accuracyM??null,body.heading??null,body.speedMps??null,captured.toISOString(),body.idempotencyKey],
      );
      response.status(201).json({data:{status:"recorded"}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/tracking/sessions/:sessionId/stop", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const session=await businessDatabase().query<{user_id:string}>("SELECT user_id FROM location_tracking_sessions WHERE id=$1",[request.params.sessionId]);
      if(!session.rowCount) throw new BusinessError("NOT_FOUND",404,"Tracking session not found.");
      if(String(session.rows[0]!.user_id)!==String(user.id)&&!user.roles.some((role)=>role.key==="super_admin")) throw new AuthError("ACCESS_DENIED",403,"Tracking session does not belong to you.");
      await businessDatabase().query("UPDATE location_tracking_sessions SET status='stopped',stopped_at=now() WHERE id=$1",[request.params.sessionId]);
      response.status(204).end();
    }catch(error){next(error);}
  });

  app.post("/api/v1/geofences", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({tenantId:z.string().uuid(),name:z.string().min(1).max(160),shapeType:z.enum(["circle","polygon"]),latitude:z.number().min(-90).max(90).nullable().optional(),longitude:z.number().min(-180).max(180).nullable().optional(),radiusM:z.number().positive().nullable().optional(),polygon:z.array(z.object({latitude:z.number(),longitude:z.number()})).nullable().optional()}).strict().parse(request.body);
      if(!user.roles.some((role)=>role.tenantId===body.tenantId)&&!user.roles.some((role)=>role.key==="super_admin")) throw new AuthError("ACCESS_DENIED",403,"You do not manage this tenant.");
      if(body.shapeType==="circle"&&(!body.latitude||!body.longitude||!body.radiusM)) throw new BusinessError("INVALID_GEOFENCE",422,"Circle geofence requires latitude, longitude and radius.");
      if(body.shapeType==="polygon"&&(!body.polygon||body.polygon.length<3)) throw new BusinessError("INVALID_GEOFENCE",422,"Polygon geofence requires at least three points.");
      const result=await businessDatabase().query<{id:string}>(
        "INSERT INTO geofences (tenant_id,name,shape_type,latitude,longitude,radius_m,polygon) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id",
        [body.tenantId,body.name,body.shapeType,body.latitude??null,body.longitude??null,body.radiusM??null,body.polygon?JSON.stringify(body.polygon):null],
      );
      response.status(201).json({data:{id:result.rows[0]!.id}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/geofences/:geofenceId/events", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({trackingSessionId:z.string().uuid(),eventType:z.enum(["enter","exit"]),latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180),occurredAt:z.string().datetime({offset:true}),idempotencyKey:z.string().min(1).max(160)}).strict().parse(request.body);
      const geofence=await businessDatabase().query<{tenant_id:string|null}>("SELECT tenant_id FROM geofences WHERE id=$1",[request.params.geofenceId]);
      if(!geofence.rowCount) throw new BusinessError("NOT_FOUND",404,"Geofence not found.");
      if(geofence.rows[0]!.tenant_id&&!user.roles.some((role)=>role.tenantId===geofence.rows[0]!.tenant_id)&&!user.roles.some((role)=>role.key==="super_admin")) throw new AuthError("ACCESS_DENIED",403,"You do not manage this geofence.");
      await businessDatabase().query(
        "INSERT INTO geofence_events (geofence_id,tracking_session_id,event_type,latitude,longitude,occurred_at,idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7)",
        [request.params.geofenceId,body.trackingSessionId,body.eventType,body.latitude,body.longitude,body.occurredAt,body.idempotencyKey],
      );
      response.status(201).json({data:{status:"recorded"}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/gst/profile", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({
        businessId:z.string().uuid(),legalName:z.string().min(1).max(160),tradeName:z.string().max(160).nullable().optional(),
        gstin:z.string().regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i).nullable().optional(),
        pan:z.string().regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/i).nullable().optional(),
        constitution:z.string().max(80).nullable().optional(),registrationType:z.string().max(80).nullable().optional(),
        registrationDate:z.string().date().nullable().optional(),stateName:z.string().max(80).nullable().optional(),
        stateCode:z.string().regex(/^[0-9]{1,2}$/).nullable().optional(),billingAddress:z.string().max(1000).nullable().optional(),
        placeOfBusiness:z.string().max(1000).nullable().optional(),
      }).strict().parse(request.body);
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[body.businessId]);
      if(!owned.rowCount||String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new AuthError("ACCESS_DENIED",403,"You do not own this business.");
      if(body.gstin&&body.gstin.slice(0,2)!==body.stateCode) throw new BusinessError("GSTIN_STATE_MISMATCH",422,"GSTIN state code must match the profile state code.");
      if(body.pan&&body.gstin&&body.gstin.slice(2,12)!==body.pan) throw new BusinessError("GSTIN_PAN_MISMATCH",422,"GSTIN PAN portion must match PAN.");
      const result=await businessDatabase().query<{id:string}>(
        `INSERT INTO gst_profiles (business_id,legal_name,trade_name,gstin,pan,constitution,registration_type,registration_date,state_name,state_code,billing_address,place_of_business)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (business_id) DO UPDATE SET legal_name=EXCLUDED.legal_name,trade_name=EXCLUDED.trade_name,gstin=EXCLUDED.gstin,
         pan=EXCLUDED.pan,constitution=EXCLUDED.constitution,registration_type=EXCLUDED.registration_type,
         registration_date=EXCLUDED.registration_date,state_name=EXCLUDED.state_name,state_code=EXCLUDED.state_code,
         billing_address=EXCLUDED.billing_address,place_of_business=EXCLUDED.place_of_business,updated_at=now() RETURNING id`,
        [body.businessId,body.legalName,body.tradeName??null,body.gstin?.toUpperCase()??null,body.pan?.toUpperCase()??null,body.constitution??null,body.registrationType??null,body.registrationDate??null,body.stateName??null,body.stateCode??null,body.billingAddress??null,body.placeOfBusiness??null],
      );
      response.status(201).json({data:{id:result.rows[0]!.id,verificationStatus:"pending"}});
    }catch(error){next(error);}
  });

  app.get("/api/v1/gst/profile", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const businessId=typeof request.query.businessId==="string"?request.query.businessId:undefined;
      if(!businessId) throw new BusinessError("VALIDATION_FAILED",422,"businessId is required.");
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[businessId]);
      if(!owned.rowCount||String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new AuthError("ACCESS_DENIED",403,"You do not own this business.");
      const result=await businessDatabase().query("SELECT id,business_id,legal_name,trade_name,gstin,pan,constitution,registration_type,registration_status,registration_date,state_name,state_code,billing_address,place_of_business,verification_status,verified_at FROM gst_profiles WHERE business_id=$1",[businessId]);
      response.json({data:result.rows[0]??null});
    }catch(error){next(error);}
  });

  app.post("/api/v1/gst/rules", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({
        businessId:z.string().uuid().nullable().optional(),code:z.string().min(1).max(40),
        hsnSac:z.string().max(20).nullable().optional(),classification:z.enum(["taxable","exempt","zero_rated","nil_rated"]),
        gstPercent:z.number().min(0).max(100),cessPercent:z.number().min(0).max(100).default(0),
        pricingMode:z.enum(["exclusive","inclusive"]).default("exclusive"),effectiveFrom:z.string().date(),effectiveTo:z.string().date().nullable().optional(),
      }).strict().parse(request.body);
      if(body.businessId){
        const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[body.businessId]);
        if(!owned.rowCount||String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new AuthError("ACCESS_DENIED",403,"You do not own this business.");
      }else if(!user.roles.some((role)=>role.key==="super_admin")){
        throw new AuthError("ACCESS_DENIED",403,"Platform tax rules require Super Admin access.");
      }
      if(body.effectiveTo&&body.effectiveTo<body.effectiveFrom) throw new BusinessError("INVALID_TAX_PERIOD",422,"Effective-to date must be after effective-from.");
      const result=await businessDatabase().query<{id:string}>(
        "INSERT INTO gst_tax_rules (business_id,code,hsn_sac,classification,gst_percent,cess_percent,pricing_mode,effective_from,effective_to) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id",
        [body.businessId??null,body.code,body.hsnSac??null,body.classification,body.gstPercent,body.cessPercent,body.pricingMode,body.effectiveFrom,body.effectiveTo??null],
      );
      response.status(201).json({data:{id:result.rows[0]!.id}});
    }catch(error){next(error);}
  });

  app.post("/api/v1/gst/calculate", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      const body=z.object({
        businessId:z.string().uuid(),sourceType:z.enum(["order","service_booking","bus_booking","hotel_reservation","subscription_invoice"]),
        sourceReference:z.string().min(1).max(160),taxRuleCode:z.string().min(1).max(40),
        supplierStateCode:z.string().regex(/^[0-9]{1,2}$/),customerStateCode:z.string().regex(/^[0-9]{1,2}$/),
        taxableMinor:z.number().int().nonnegative(),placeOfSupply:z.string().max(160).nullable().optional(),
        transactionDate:z.string().date().default(new Date().toISOString().slice(0,10)),
      }).strict().parse(request.body);
      const owned=await businessDatabase().query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[body.businessId]);
      if(!owned.rowCount||String(owned.rows[0]!.owner_user_id)!==String(user.id)) throw new AuthError("ACCESS_DENIED",403,"You do not own this business.");
      const rule=await businessDatabase().query<{id:string;classification:string;gst_percent:string;cess_percent:string;pricing_mode:string;hsn_sac:string|null}>(
        "SELECT id,classification,gst_percent,cess_percent,pricing_mode,hsn_sac FROM gst_tax_rules WHERE (business_id=$1 OR business_id IS NULL) AND code=$2 AND effective_from<=CAST($3 AS date) AND (effective_to IS NULL OR effective_to>=CAST($3 AS date)) AND active=true ORDER BY business_id NULLS LAST,effective_from DESC LIMIT 1",
        [body.businessId,body.taxRuleCode,body.transactionDate],
      );
      if(!rule.rowCount) throw new BusinessError("TAX_RULE_NOT_FOUND",404,"A configured tax rule was not found.");
      const row=rule.rows[0]!;
      const gstPercent=Number(row.gst_percent);
      const cessPercent=Number(row.cess_percent);
      let taxable=body.taxableMinor;
      if(row.pricing_mode==="inclusive"&&gstPercent>0){
        taxable=Math.round(body.taxableMinor*100/(100+gstPercent));
      }
      const gstMinor=Math.round(taxable*gstPercent/100);
      const cessMinor=Math.round(taxable*cessPercent/100);
      const igst=body.supplierStateCode!==body.customerStateCode;
      const cgstMinor=igst?0:Math.floor(gstMinor/2);
      const sgstMinor=igst?0:gstMinor-cgstMinor;
      const igstMinor=igst?gstMinor:0;
      const snapshot={ruleId:row.id,classification:row.classification,hsnSac:row.hsn_sac,gstPercent,cessPercent,pricingMode:row.pricing_mode,snapshotAt:new Date().toISOString()};
      await businessDatabase().query(
        `INSERT INTO gst_calculation_snapshots
         (business_id,source_type,source_reference,place_of_supply,supplier_state_code,customer_state_code,pricing_mode,taxable_minor,cgst_minor,sgst_minor,igst_minor,cess_minor,total_tax_minor,rule_snapshot)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         ON CONFLICT (business_id,source_type,source_reference) DO NOTHING`,
        [body.businessId,body.sourceType,body.sourceReference,body.placeOfSupply??null,body.supplierStateCode,body.customerStateCode,row.pricing_mode,taxable,cgstMinor,sgstMinor,igstMinor,cessMinor,gstMinor+cessMinor,JSON.stringify(snapshot)],
      );
      response.json({data:{taxableMinor:taxable,cgstMinor,sgstMinor,igstMinor,cessMinor,totalTaxMinor:gstMinor+cessMinor}});
    }catch(error){next(error);}
  });

  app.get("/api/v1/gst/integrations", async (request,response,next)=>{
    try{
      const user=await authenticatedUser(request,auth,config);
      if(!user.roles.some((role)=>role.key==="super_admin")) throw new AuthError("ACCESS_DENIED",403,"Super Admin access is required.");
      const result=await businessDatabase().query("SELECT id,business_id,provider,integration_type,status,environment,last_request_at,last_error,created_at FROM gst_external_integrations ORDER BY created_at DESC");
      response.json({data:{items:result.rows,externalFilingConfigured:false,einvoiceConfigured:false,ewayBillConfigured:false}});
    }catch(error){next(error);}
  });

  app.use("/api", (request, response) => {
    response.status(404).json({
      type: "about:blank",
      title: "Not found",
      status: 404,
      code: "NOT_FOUND",
      detail: "The requested API resource does not exist.",
      traceId: requestContext(request).traceId,
    });
  });

  app.use(errorHandler(config));
  return app;
}

async function authenticatedUser(request: Request, auth: AuthService, config: AppConfig): Promise<PublicUser> {
  const user = await auth.currentUser(tokenFromRequest(request, cookieName(config.environment, "access")));
  requestContext(request).authUser = user;
  return user;
}

function requirePermission(user: PublicUser, permission: string, tenantId?: string): void {
  if (!hasPermission(user, permission, tenantId)) {
    throw new AuthError("ACCESS_DENIED", 403, "You do not have permission to perform this action.");
  }
}

function redirectPath(user: PublicUser): string {
  if (user.roles.some((role) => role.key === "super_admin")) return "/admin";
  if (user.roles.some((role) => role.key === "crm_executive")) return "/crm";
  if (user.roles.some((role) => role.key === "business_owner")) return "/business";
  if (user.roles.some((role) => role.key === "vendor")) return "/vendor";
  if (user.roles.some((role) => role.key === "oss_employee")) return "/employee";
  if (user.roles.some((role) => role.key === "affiliate_partner")) return "/affiliate";
  if (user.roles.some((role) => role.key === "delivery_boy" || role.key === "fleet_manager")) {
    return "/transport";
  }
  return "/shop";
}
