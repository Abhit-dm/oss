# Sprint 2 Authentication and Authorization

**Release:** `0.0.2`  
**Status:** Implemented foundation; end-to-end production acceptance remains blocked.  
**Decision:** Node.js + TypeScript API with PostgreSQL. No prior backend or database repository was supplied. The OTP provider is not selected.

## Architecture

```mermaid
flowchart LR
  Web["React web client"]
  API["Express 5 /api/v1"]
  Auth["OTP, sessions, RBAC services"]
  DB[("PostgreSQL")]
  OTP["Development OTP provider (test only)"]
  Future["Android clients (not present)"]

  Web --> API
  Future -. "shared API; integration blocked" .-> API
  API --> Auth
  Auth --> DB
  Auth --> OTP
```

The backend owns identity, role grants, permission evaluation, tenant scope and session lifecycle. The web client stores no access or refresh token in JavaScript storage; the API issues `HttpOnly`, `SameSite=Strict` cookies. The request middleware recognizes a bearer `Authorization` header, but session tokens are currently delivered only as cookies. Native bearer-token issuance, refresh and secure storage have not been implemented or tested.

## Registration and account creation

- Public self-registration is limited to **Customer**. The requested role is not accepted from public input; the server assigns the customer role only after OTP verification.
- Super Admin, OSS Employee, CRM Executive, Business Owner, Vendor, Affiliate Partner, Delivery Boy and Fleet Manager accounts are invitation-only through the permission-protected `POST /api/v1/admin/users` API. A Super Admin can create a Business Owner and associated tenant, or associate tenant roles with an existing tenant.
- Business Owners create tenant-scoped employee accounts through `POST /api/v1/tenants/{tenantId}/employees`. Employees remain pending and have no access until their invite OTP is verified.
- Mobile numbers must be normalized E.164 values. Email addresses are lowercased and unique case-insensitively. Phone numbers are unique.
- Account roles and permissions are stored separately. Role assignments can be global or tenant-scoped. The application rejects access unless the authenticated user has the required scope and permission.

## OTP lifecycle

1. `POST /api/v1/auth/otp/start` starts a login or customer-registration challenge; staff/admin invites are created by authorized APIs.
2. The API validates/normalizes the mobile number, binds the challenge to phone and purpose, stores an HMAC of the code, and enforces a resend cooldown plus hashed phone/IP request limits in PostgreSQL.
3. Development/testing uses the fixed code `1234`. The provider is only available when `NODE_ENV=development` or `test`; the API exposes `testCode` only for an eligible account in those environments.
4. `POST /api/v1/auth/otp/verify` checks expiry and attempt limits, compares the HMAC in constant time, consumes the challenge atomically and creates the account/session only after successful verification.
5. A correct but expired, replayed, excessive-attempt or unavailable-account challenge grants no access. A successful challenge cannot be reused.

The development provider does not send an SMS. It returns the test code only in its development/test workflow. Production has **no provider adapter configured**. `loadConfig()` rejects production startup and the development provider itself rejects production, so `1234` cannot be used in a production process. Do not remove these guards until an approved production provider, secrets, delivery failure behavior and provider tests are supplied.

### Local development setup

1. Start a PostgreSQL instance and create a local development database.
2. Copy `.env.example` to `.env`; set the local `DATABASE_URL` and replace `OTP_HASH_SECRET` with a random value of at least 32 characters. `.env` is ignored by Git.
3. Run `npm run db:migrate`.
4. Run `npm run api` and `npm run dev` in separate terminals. Vite proxies `/api` to the local API at `127.0.0.1:3001`.
5. Use the sign-in/create-account form. The API response displays `1234` only for eligible development/test challenges.

For the first local Super Admin, set `OSS_BOOTSTRAP_CONFIRM=true`, `OSS_BOOTSTRAP_ADMIN_NAME` and `OSS_BOOTSTRAP_ADMIN_PHONE` in the development environment, then run `npm run auth:bootstrap-admin`. This command is development-only, refuses to create a second administrator, creates a pending account and prints the test challenge. Verify that challenge against `/api/v1/auth/otp/verify`; the account remains inaccessible before verification. Do not use this command as a production bootstrap mechanism.

## Session lifecycle

- Access and refresh values are random opaque tokens. Only SHA-256 token hashes are persisted.
- The browser receives access and refresh cookies marked `HttpOnly` and `SameSite=Strict`; production cookie names also use the `__Host-` prefix and `Secure`.
- Access sessions expire after 15 minutes by default. Refresh sessions rotate both tokens and expire after 30 days by default. Reuse of the previous refresh token fails.
- Logout revokes the session and expires both cookies. Account suspension/deactivation revokes all sessions.
- The API checks account status on session reads and verification. Suspended, disabled, pending and unverified users cannot use protected APIs.

## Roles and permission model

| Role | Scope / seed behavior |
|---|---|
| Super Admin | Global; seeded with all permission keys; account creation is controlled. |
| OSS Employee | Global; no module permissions by default; Super Admin must grant them. |
| CRM Executive | Global CRM/customer permissions. |
| Business Owner | Tenant-scoped; dashboard, employees, catalogue, orders, services, bookings and website management. |
| Vendor / Business Employee | Tenant-scoped; no default module access; owner grants a narrow allowlist. |
| Customer | Own public marketplace, orders and bookings. |
| Affiliate Partner | Own affiliate dashboard. |
| Delivery Boy | Assigned deliveries only. |
| Fleet Manager | Tenant-scoped fleet and delivery management. |

Permission checks run in API handlers for employee and privileged-account operations; the portal route check is only a UI convenience. Tenant IDs from URLs are treated as selectors and are checked against the session’s tenant grants. Business Owners may only manage employees in their own tenant and may assign only the supported employee allowlist: dashboard, products, inventory, orders, services and bookings. Payment, reports, settings and employee-management permissions cannot be delegated through this route.

## API inventory

All routes are under `/api/v1`. Success payloads use `{ "data": ... }`; errors use a traceable Problem Details-style envelope.

| Method and path | Behavior |
|---|---|
| `GET /health` | API health check. |
| `POST /auth/otp/start` | Start login or Customer registration OTP. |
| `POST /auth/otp/verify` | Verify challenge, create Customer account if registering, and issue session cookies. |
| `POST /auth/refresh` | Rotate session tokens. |
| `POST /auth/logout` | Revoke session and clear cookies. |
| `GET /auth/me` | Return current user, roles, permissions and role-derived redirect path. |
| `GET /auth/permissions?tenantId=...` | Return permissions for the global or authorized tenant scope. |
| `POST /admin/users` | Super Admin invitation for privileged roles. |
| `PATCH /admin/users/{userId}/permissions` | Super Admin assigns global module permissions. |
| `PATCH /admin/users/{userId}/status` | Super Admin activates verified users or suspends/disables users. |
| `GET /tenants/{tenantId}/employees` | List employees in an authorized business (maximum 100). |
| `POST /tenants/{tenantId}/employees` | Business Owner creates a pending employee invitation. |
| `PATCH /tenants/{tenantId}/employees/{userId}` | Business Owner updates employee profile fields. |
| `PATCH /tenants/{tenantId}/employees/{userId}/permissions` | Business Owner updates allowlisted tenant permissions. |
| `PATCH /tenants/{tenantId}/employees/{userId}/status` | Business Owner activates/deactivates a verified employee membership. |

There is no password login or password reset in this OTP-only implementation. API examples and provider webhook contracts remain future work.

## Database and migration

`server/migrations/0001_authentication.sql` is an additive initial migration for this new backend. It creates users, tenants, roles, permissions, role assignments, scoped permission grants, employee profiles, OTP challenges, persistent rate-limit buckets, sessions, audit events and migration tracking. It seeds the nine requested role keys and baseline permissions. It does not modify or delete existing marketplace data.

The migration has been executed in tests with PGlite, an embedded PostgreSQL-compatible test engine. No PostgreSQL server or production database was supplied, so the migration has **not** been applied to a real project database. Back up the target database and review the migration before applying it to any shared environment. Rollback is a restore/forward-repair operation; the migration must not be reversed against user data by dropping these tables.

## Known blockers and exclusions

- Production API startup is intentionally blocked until an approved real OTP provider adapter is implemented and tested.
- No Android project was supplied. Native token acquisition/storage and all Android app builds remain blocked.
- The API uses PostgreSQL, but no real PostgreSQL server was available for migration/driver integration tests.
- No web Super Admin/employee-management screens, role-permission editor, dashboard modules or business workflows were created. The portal routes show only verified identity and current grants, not fake dashboard content.
- There is no production deployment, TLS termination, secrets manager, SMS sandbox, monitoring or backup/restore environment in this workspace.
- Global permission administration currently applies to a single selected account; multi-role account editing, tenant member invitation lifecycle beyond the current APIs, session listing/revocation UI and native PKCE token issuance remain pending.
