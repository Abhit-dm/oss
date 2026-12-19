# OSS Architecture Foundation

**Status:** The authentication API, initial PostgreSQL schema, scoped role/permission checks and protected web routes are implemented as a Sprint 2 foundation. The broader platform architecture, commerce modules and integrations remain proposed; production OTP delivery and live database deployment are blocked.

## Existing-system boundary

The customer marketplace remains a React 19 / TypeScript 5.9 / Vite 7 prototype with local sample catalogue and page state. Sprint 2 has since added a Node.js/TypeScript Express auth API and an additive PostgreSQL authentication migration under `server/`; they have not been connected to a supplied/shared production database. No Android/iOS app, production OTP provider, commerce API, or deployment setup is present. See [the audit](../OSS_SYSTEM_ANALYSIS.md) for the original workspace audit and [authentication details](./authentication.md) for the current implementation.

## Proposed logical architecture

Start with a modular backend/API and one authoritative transactional data service, not separate client databases or premature independently deployed services. Web and Android clients call the same authenticated API. A future iOS client can use the same versioned contracts. The backend, not a hidden menu or client-side check, enforces identity, role, tenant scope, validation and business rules.

```mermaid
flowchart LR
  Web["OSS web: marketplace and portals"]
  Admin["Android: OSS Admin"]
  Owner["Android: Business Owner"]
  Delivery["Android: Delivery"]
  IOS["Future iOS clients"]
  Edge["TLS, routing, request limits"]
  API["Versioned OSS API"]
  Identity["Identity, OTP, sessions, roles"]
  Modules["Business modules: tenants, catalogue, bookings, orders, CRM, finance, logistics"]
  DB[("One authoritative relational database")]
  Files["Private object/file storage"]
  Jobs["Background jobs and notifications"]
  Adapters["Provider adapters: SMS, payments, maps, email"]
  Vendors["Tenant website host / verified subdomains"]
  Obs["Structured logs, metrics, traces, audit"]

  Web --> Edge
  Admin --> Edge
  Owner --> Edge
  Delivery --> Edge
  IOS -. "future; same contract" .-> Edge
  Vendors --> Edge
  Edge --> API
  API --> Identity
  API --> Modules
  Modules --> DB
  API --> Files
  Modules --> Jobs
  Jobs --> Adapters
  API --> Obs
  Modules --> Obs
  Identity --> DB
```

### Boundaries

- **Web:** retain the current marketplace as the public customer-web starting point. Add feature modules and portal routes only after roles, pages and business workflows are approved.
- **Android:** three planned client surfaces (Admin, Business Owner, Delivery Boy). No Android framework is selected or present; discover any existing app before choosing a stack.
- **Backend:** the current Express API owns the implemented identity, session, role/permission and employee operations. Future business state remains unimplemented; keep a single source of truth and split deployment only when justified.
- **API:** authentication and tenant employee endpoints currently use `/api/v1`. Future modules should follow the shared API standards. Clients never receive database credentials or connect directly to the database.
- **Database:** PostgreSQL is selected for the new auth service and an additive migration exists. No shared/live database was supplied; the broader platform data model remains proposed.
- **Files:** private object storage behind an authorized API; tenant-scoped access, content validation, size/type controls, malware scanning where required, retention and signed short-lived download URLs.
- **Notifications and integrations:** provider adapters with secrets held server-side; asynchronous work for retries and callbacks. Provider absence/failure must remain an explicit error or pending state, not a success-shaped response.
- **Admin / business dashboards:** distinct permissioned views over the same API and data model; a visible frontend route is not an authorization boundary.
- **Operations:** structured logs, trace/request IDs, metrics, alerting, audit events, backup/restore and documented rollback.

## Multi-tenant and role foundation

### Tenant identity and isolation

- A tenant is a business account boundary with a stable immutable `tenant_id`; a business profile represents that tenant. A business may own multiple verified websites/domains.
- Tenant-owned data carries `tenant_id` and is filtered/authorized on every server request. Where supported, reinforce this with database row-level policies and composite foreign keys (including tenant key in relationships) so cross-tenant references cannot be accidentally joined.
- Resolve tenant context from a verified domain or an authorized membership selection, then compare it to the authenticated user’s server-side grants. Never trust a client-supplied tenant ID alone.
- Global OSS employee/admin grants and tenant-scoped business grants are separate scopes. Record grantor, scope, lifecycle and audit history. Deny by default.
- Cross-tenant administration is an explicit, audited permission; it is not inherited by a vendor, customer, driver or ordinary employee.
- Use a single shared backend/data service for all clients; do not create web-specific or Android-specific copies of tenant databases.

### Role catalogue and ownership

Roles describe responsibilities; permissions describe permitted actions. The authentication migration seeds the nine requested role keys and baseline permissions, with scoped grants stored separately. A user can have multiple scoped role assignments. Avoid creating separate role names for each portal/page when a permission/scope difference suffices. See [authentication.md](./authentication.md) for actual seeded scopes and current API checks.

| Role | Scope and responsibility |
|---|---|
| Super Admin | Global OSS platform administration; restricted, strongly authenticated and audited. |
| OSS Employee | Global or assigned operational scope; only explicitly granted platform tasks. |
| CRM Executive | OSS employee specialization; CRM permissions, not an unrelated tenant role by default. |
| Business Owner | Tenant owner-level management, subscriptions, staff, settings and approved tenant data. |
| Vendor | Tenant-scoped catalog/order operations; can be a business-owner grant or separate least-privilege staff assignment. |
| Customer | Own profile and own order/booking records only. |
| Affiliate Partner | Own referral and attributable commission records only. |
| Delivery Boy | Assigned deliveries and minimum customer/address details needed for fulfillment. |
| Fleet Manager | Assigned fleet/dispatch scope; access to vehicle/driver and delivery information needed for operations. |

### Permission model

Use explicit permission keys such as `products.read`, `products.write`, `orders.read`, `orders.update_status`, `bookings.read`, `crm.read`, `employees.manage`, `payments.read`, `reports.export`, `settings.manage`, `deliveries.assign` and `fleet.manage`. A permission grants an operation only within its explicit scope. Re-check scope on every read/write, including exports, file downloads, background jobs and webhook handlers. Document protected fields, ownership, escalation and revocation behavior before implementation.

## Database relationship proposal

This remains a conceptual ER model for commerce, payments, logistics and other future modules. Authentication, users, roles, permissions, tenants, employee profiles, OTP challenges, sessions and audit records are represented in the existing Sprint 2 migration. Payment and invoice relationships require finance/legal policy approval before implementation.

```mermaid
erDiagram
  USERS ||--o{ USER_ROLE_ASSIGNMENTS : receives
  ROLES ||--o{ USER_ROLE_ASSIGNMENTS : grants
  ROLES ||--o{ ROLE_PERMISSIONS : contains
  PERMISSIONS ||--o{ ROLE_PERMISSIONS : included_in
  USERS ||--o{ OTP_CHALLENGES : verifies
  TENANTS ||--o{ USER_ROLE_ASSIGNMENTS : scopes
  TENANTS ||--o| BUSINESSES : describes
  TENANTS ||--o{ EMPLOYEE_PROFILES : employs
  USERS ||--o| EMPLOYEE_PROFILES : has
  TENANTS ||--o{ VENDOR_PROFILES : operates
  TENANTS ||--o{ SUBSCRIPTIONS : subscribes
  TENANTS ||--o{ WEBSITES : publishes
  TENANTS ||--o{ PRODUCTS : lists
  TENANTS ||--o{ SERVICES : offers
  USERS ||--o{ ORDERS : places
  TENANTS ||--o{ ORDERS : receives
  ORDERS ||--|{ ORDER_ITEMS : contains
  PRODUCTS ||--o{ ORDER_ITEMS : ordered_as
  USERS ||--o{ BOOKINGS : makes
  TENANTS ||--o{ BOOKINGS : fulfills
  ORDERS ||--o{ PAYMENTS : paid_by
  ORDERS ||--o{ INVOICES : invoiced_as
  TENANTS ||--o{ DRIVER_PROFILES : assigns
  TENANTS ||--o{ VEHICLES : owns_or_leases
  ORDERS ||--o{ DELIVERIES : fulfilled_by
  DRIVER_PROFILES ||--o{ DELIVERIES : assigned
  VEHICLES ||--o{ DELIVERIES : uses
  USERS ||--o| AFFILIATE_PROFILES : represents
  TENANTS ||--o{ INTEGRATIONS : configures
```

### Proposed entity inventory

All names are illustrative; normalize fields and relationships with approved workflows and data-retention requirements.

| Domain | Entities and important constraints |
|---|---|
| Identity | `users` (normalized unique phone; status), `otp_challenges` (purpose, keyed code hash, expiry, attempt count, resend time, consumed time), `roles`, `permissions`, `role_permissions`, `user_role_assignments` (global or tenant scope), `sessions`/refresh-token records, audit events. |
| Tenant/business | `tenants`, `businesses`, `vendor_profiles`, `employee_profiles`, tenant memberships and approval state. A tenant boundary is immutable on owned records. |
| Subscription / website | `subscriptions` and provider references/status; `websites`/domains with unique normalized hostname, verification/TLS state and owning tenant. |
| Commerce / services | `products`, `services`, `orders`, `order_items`, `bookings`, status-event history; tenant-scoped references and currency/amount snapshots. |
| Money | `payments`, `invoices`, refunds, ledger entries and settlements only after an approved accounting model; idempotent provider references and immutable audit trail. |
| Logistics | `driver_profiles`, `vehicles`, `deliveries`, assignments and append-only tracking/status events with least-privilege personal data access. |
| Affiliates / integrations | `affiliate_profiles`, referrals/attribution, commission policy snapshots, tenant/provider integration metadata. Secrets live in a secrets manager, not these rows or client code. |
| Files / notifications | Metadata rows for private objects and notifications/outbox jobs; enforce ownership, retention and delivery idempotency. |

### Migration plan

1. Inventory source systems, owners, data shapes and legal retention; identify sensitive data and decide what must not be migrated.
2. Agree database engine, tenant key strategy, schema ownership, migration tool, encryption/backups, retention and restore objectives before writing a migration.
3. Create additive, reversible schema changes and indexes; enforce tenant-scoped references. Avoid destructive alterations or data deletion.
4. Review migrations, test against an isolated copy/fixture, capture pre-migration backup and define rollback/forward-repair steps.
5. Migrate by explicit mapping and idempotent batches; validate counts, constraints and tenant boundaries. Do not merge unknown source accounts automatically.
6. Roll out behind compatible API contracts, monitor, and retain reconciliation evidence. Apply production changes only through an approved release pipeline.

## Platform compatibility

- Keep APIs, permissions and business rules platform-neutral and versioned. Do not place authorization or order rules only in web/mobile code.
- Web sessions should use secure transport and appropriately protected cookies/tokens; mobile sessions should use platform secure storage (Android Keystore; future iOS Keychain). Token rotation, revocation and expiry policy must be common and server-enforced.
- Keep camera, push, maps, file picker, deep links, biometrics and OS permissions behind client adapters; request only permissions needed by the current action.
- Share OpenAPI contracts and generated/validated client types where practical; do not share database libraries with mobile clients.
- For future iOS, validate API compatibility, push/deep-link behavior, accessibility, secure storage and app-store privacy requirements in a later authorized sprint. No iOS code or testing in Sprint 2.

## Vendor subdomains

Future tenant websites should resolve verified hostnames to a tenant record, require unique normalized domain ownership, provision TLS, and fetch tenant-scoped published content from the same API/data services. Host headers are untrusted input: validate exact domain ownership, reject unknown hosts, prevent arbitrary tenant selection and keep origin/cache keys tenant-aware. Wildcard DNS/TLS is a possible hosting design, not configured here.

## Decisions requiring approval

- Actual backend/mobile repositories and the intended Android framework.
- Database engine, hosting, identity/session standard and API runtime.
- Tenant ownership, business/vendor distinction, moderation and access matrix.
- OTP/SMS, payments, maps, delivery, storage, email and travel provider contracts.
- Geography, data residency, privacy/retention, KYC, tax, refund and financial rules.
- Domain ownership, subdomain operations, support/incident response, backup and recovery targets.

