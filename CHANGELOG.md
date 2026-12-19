# Changelog

All notable OSS project changes are recorded here. This changelog describes the files and code actually changed in this workspace; planned architecture is not a shipped feature.

## [0.2.0] - 2026-12-19

### Added

- Added Sprint 20 audit artifacts for architecture, database, APIs, RBAC, security, testing, deployment and known issues.
- Updated package version to `0.2.0`.
- Recorded actual Sprints 1–19 status without claiming live provider or production completion.

### Verified

- `npm test`: 25 tests passed, 0 failed.
- `npm run build:api`: passed.
- `npm run build`: passed.

### Blocked / incomplete

- Live PostgreSQL and migrations.
- Live OTP/payment/Maps/GST/push provider integrations.
- Android SDK/APK/emulator verification.
- Production deployment, DNS/SSL and monitoring.

## [0.1.9] - 2026-12-17

### Added

- Added `0019_gst_compliance.sql` for tenant GST profiles, effective-dated tax rules, calculation snapshots, transaction registers, return periods, external integrations and compliance reminders.
- Added GST profile/rule/calculate APIs with GSTIN/PAN/state validation.
- Added IGST versus CGST/SGST calculation and immutable calculation snapshots.
- Added external GST integration status API reporting no active filing/e-invoice/eway provider.

### Tests

- `npm test`: 25 tests passed, 0 failed.
- `npm run build:api`: passed.
- `npm run build`: passed.

### Blocked / incomplete

- External GSTIN verification/GSP/e-invoice/eway/filing providers.
- GSTR report preparation, statutory filing and reconciliation.
- Invoice PDF statutory integration and verified tax rules by a qualified compliance owner.

## [0.1.8] - 2026-12-17

### Added

- Added `0018_maps_tracking.sql` for Maps provider status, tracking sessions, location updates, geofences, geofence events, tracking access and route requests.
- Added tracking session/start/stop/location and geofence APIs.
- Added stale location rejection and location idempotency protection.
- Added centralized Android tracking endpoint constants.

### Tests

- `npm test`: 24 tests passed, 0 failed.
- `npm run build:api`: passed.
- `npm run build`: passed.

### Blocked / incomplete

- Google Maps credentials/API requests and route/geocoding verification.
- Live Android GPS/background tracking and emulator/device testing.
- Customer tracking links, live map UI, route optimization and geofence geometry display.
- Live location history and retention enforcement.

## [0.1.7] - 2026-12-17

### Added

- Added `0017_fleet.sql` for vehicles, vehicle documents, drivers, assignments, trips, stops, history, fuel, maintenance and expenses.
- Added tenant-owned vehicle/driver/trip APIs.
- Added vehicle/driver overlap prevention and trip status transition validation.
- Added `/fleet` web fleet foundation.
- Added PGlite coverage for overlapping fleet trips.

### Tests

- `npm test`: 23 tests passed, 0 failed.
- `npm run build:api`: passed.
- `npm run build`: passed.

### Blocked / incomplete

- Fuel and maintenance workflows, expense approvals, document expiry reminders and fleet reports.
- Live maps/routes and next-sprint tracking services.
- Android fleet UI and live vehicle/document integration.
- No live PostgreSQL or provider credentials.

## [0.1.6] - 2026-12-17

### Added

- Added `0016_delivery.sql` for delivery profiles, documents, assignments, status history, location updates, verification, COD records and earnings.
- Added delivery profile/availability, transactional assignment acceptance, status transition, location and COD APIs.
- Added `android-delivery-boy/` native Kotlin/Jetpack Compose scaffold with secure session storage and location/notification declarations.
- Added PGlite coverage preventing two delivery partners from accepting the same assignment.

### Tests

- `npm test`: 22 tests passed, 0 failed.
- `npm run build:api`: passed.
- `npm run build`: passed.

### Blocked / incomplete

- OTP verification UI, map provider, push notifications, proof-of-delivery, COD reconciliation and payout provider integration.
- Android SDK/Java/Gradle/emulator unavailable; no APK/AAB was generated.
- Live PostgreSQL, location privacy testing and notification/push provider credentials remain unavailable.

## [0.1.5] - 2026-12-17

### Added

- Added `0015_super_admin.sql` for platform audit and incident records.
- Added Super Admin mobile dashboard, audit-log, support-list and system-health APIs.
- Added platform audit entries to sensitive business status changes.
- Added `android-super-admin/` native Kotlin/Jetpack Compose scaffold with secure local session storage.
- Added PGlite authorization coverage for the Super Admin dashboard and Super Admin-only health/audit routes.

### Tests

- `npm test`: 21 tests passed, 0 failed.
- `npm run build:api`: passed.
- `npm run build`: passed.

### Blocked / incomplete

- Android SDK/Java/Gradle/emulator tooling was unavailable; no APK/AAB was generated.
- OTP/login UI, complete dashboard navigation, support actions, finance modules and push notifications remain incomplete.
- No live PostgreSQL, monitoring provider or Android device test was available.

## [0.1.4] - 2026-12-17

### Added

- Added `android-business-owner/` native Kotlin/Jetpack Compose project.
- Added Retrofit/Moshi/OkHttp centralized API foundation and EncryptedSharedPreferences session storage.
- Added `/api/v1/mobile/business/dashboard` for real tenant-owned business, product, order, invoice, appointment and subscription summaries.

### Tests

- `npm test`: 20 tests passed, 0 failed.
- `npm run build:api`: passed.
- `npm run build`: passed.

### Blocked / incomplete

- Android SDK, Java/Gradle and emulator/device tooling were not available.
- No APK/AAB or emulator test was generated or claimed.
- OTP/login, dashboard UI integration, push notifications and complete Android modules remain implementation work.

## [0.1.3] - 2026-12-17

### Added

- Added `0013_affiliate.sql` for affiliate profiles, referrals, clicks, commission rules/commissions/ledger, payouts, fraud flags and campaigns.
- Added affiliate registration/status, referral capture, duplicate-safe commission and payout-request APIs.
- Added `/affiliate` web dashboard foundation.
- Added PGlite coverage for duplicate affiliate commission prevention.

### Tests

- `npm test`: 19 tests passed, 0 failed.
- `npm run build:api`: passed.
- `npm run build`: passed.

### Blocked / incomplete

- Verified payout provider confirmation and actual payment transfer.
- Fraud/commission/campaign management UIs.
- Notification delivery providers.
- Live PostgreSQL and Android integration.

## [0.1.2] - 2026-12-17

### Added

- Added `0012_billing.sql` for tax categories, customer invoices, OSS subscription invoices, payments, refunds, credit/debit notes, commissions, vendor payables and financial ledger structures.
- Added customer invoice, subscription invoice, payment, refund, commission and Super Admin billing-summary APIs.
- Added `/billing` web invoice foundation.
- Added PGlite coverage for customer invoice creation and duplicate payment idempotency.

### Tests

- `npm test`: 18 tests passed, 0 failed.
- `npm run build:api`: passed.
- `npm run build`: passed.

### Blocked / incomplete

- GST statutory calculation rules and historical PDF rendering.
- Payment provider signatures/webhooks/reconciliation and real refunds.
- Credit/debit-note business workflows and complete ledger posting.
- Vendor and affiliate payable payout execution.
- Android billing integration and live PostgreSQL verification.

## [0.1.1] - 2026-12-17

### Added

- Added `0011_crm_rewards.sql` for CRM profiles, segments, follow-ups, cashback/loyalty ledgers, coupons/redemptions, support tickets/messages, reviews and campaigns.
- Added customer profile, Super Admin reward, coupon validation, support ticket and review APIs.
- Added `/customer` CRM wallet/loyalty web foundation.
- Added PGlite coverage for duplicate cashback prevention and expired-coupon rejection.

### Tests

- `npm test`: 17 tests passed, 0 failed.
- `npm run build:api`: passed.
- `npm run build`: passed.

### Blocked / incomplete

- Segmentation UI, campaign delivery, communication providers, follow-up dashboards, review moderation, Android and live PostgreSQL.
- Cashback and loyalty creation APIs are Super Admin-only; Business Owner and policy configuration UI remain pending.
- No provider-confirmed messages or fake campaign delivery are implemented.

## [0.1.0] - 2026-12-17

### Added

- Added `0010_hotel_booking.sql` for hotels, property media, room types, daily inventory, date-based room rates, room holds and reservation records.
- Added tenant hotel/room/rate/inventory APIs and public approved-hotel discovery foundation.
- Added `/hotels` web search foundation.
- Added PGlite coverage proving the last room cannot be held twice across multiple stay nights.

### Tests

- `npm test`: 16 tests passed, 0 failed.
- `npm run build:api`: passed.
- `npm run build`: passed.

### Blocked / incomplete

- Complete property approval/media/room-allocation workflows.
- Reservation confirmation, check-in/out, guest/cancellation/refund and review workflows.
- Payment gateway integration and accounting settlement.
- Live PostgreSQL and Android integration.

## [0.0.9] - 2026-12-17

### Added

- Added `0009_bus_transport.sql` for bus operators, buses, seats, routes, route stops, schedules, temporary holds, bookings, passengers and booking history.
- Added bus operator/bus/seat/route/schedule APIs, public schedule search and seat availability APIs.
- Added 10-minute seat-hold API and booking confirmation foundation with passenger data.
- Added `/buses` web search foundation.
- Added PGlite coverage for active seat-hold conflicts.

### Tests

- `npm test`: 15 tests passed, 0 failed.
- `npm run build:api`: passed.
- `npm run build`: passed.

### Blocked / incomplete

- Complete operator approval/document workflow.
- Recurring schedules and route stop timing UI.
- Ticket PDF, cancellation/refund, passenger manifests and reports.
- Payment gateway integration.
- Live PostgreSQL and Android integration.

## [0.0.8] - 2026-12-17

### Added

- Added `0008_service_booking.sql` for service categories, services, providers, assignments, schedules, blocked times and appointments.
- Added tenant-owned service/provider/schedule APIs and active service discovery.
- Added provider-assignment and time-zone-aware UTC slot validation.
- Added overlap and double-booking prevention for pending/confirmed appointments.
- Added `/services` web discovery foundation.

### Tests

- `npm test`: 14 tests passed, 0 failed.
- `npm run build:api`: passed.
- `npm run build`: passed.
- Targeted provider schedule/double-booking test passed.

### Blocked / incomplete

- Packages/add-ons, holidays, advanced pricing, customer appointment management, payments, cancellation/refund, reviews, notifications and Android.
- Live PostgreSQL and production scheduling validation.

## [0.0.7] - 2026-12-17

### Added

- Added `0007_accounting.sql` for tenant chart of accounts, journal entries/lines, audit records, suppliers, purchases, expenses and financial periods.
- Added accounting account/supplier APIs, balanced journal creation/posting and posted trial-balance API.
- Added PGlite accounting tests for unbalanced-journal rejection and balanced posting.

### Tests

- 13 tests in suite: 12 baseline plus accounting pass when accounting test rerun separately; final combined run should be reverified.
- API and web builds pass.

### Blocked / incomplete

- Complete purchase receipt, expense approval/receipt, customer/supplier payments, cash/bank, GST, P&L/balance sheet/cash flow and export workflows.
- Live PostgreSQL and Android accounting integration.
- Sprint 6 sales-accounting integration is not implemented.

## [0.0.6] - 2026-12-17

### Added

- Added `0006_ecommerce.sql` for tenant product/category/variant/image, inventory, cart/address, order, payment, coupon and invoice foundations.
- Added tenant-owned product create/list/update/archive APIs and public active-product marketplace/detail APIs.
- Added single-vendor cart and COD/server-validated checkout foundations, stock checks and concurrent stock guards.
- Added customer/vendor order listing APIs and a `/marketplace` web route.

### Tests

- `npm test`: 12 tests passed, 0 failed.
- `npm run build:api`: passed.
- `npm run build`: passed.

### Blockers

- No live PostgreSQL target or payment gateway/sandbox.
- Online payment is fail-closed; no fake payment success is implemented.
- Complete variants/images/categories/coupons/invoices/notifications/reporting and Android integrations remain incomplete.
- Vendor subdomain/live website foundations are not production-qualified.

## [0.0.5] - 2026-12-17

### Added

- Added ten distinct website template definitions/renderers for fashion, grocery, electronics, jewellery, restaurant, beauty, healthcare, events, home services and professional services.
- Added a web template/gallery and responsive preview-builder route at `/website-builder`.
- Added website/template, draft and publishing database structures and APIs.
- Added Sprint 4 domain foundation structures for reserved hostnames, DNS and TLS status.
- Added PGlite coverage for the ten-template catalog.

### Tests

- `npm test`: 11 tests passed, 0 failed.
- `npm run build:api`: passed.
- `npm run build`: passed.

### Honest blockers

- Sprint 4 is not production-qualified: no DNS provider, wildcard/domain routing, certificate issuance or live browser domain test was supplied.
- Sprint 5 tenant-bound builder persistence/UI, media library, pages/SEO, published tenant rendering and Android integration are incomplete.
- No live PostgreSQL or Android project is available.

## [0.0.3] - 2026-12-17

### Added

- Added `0002_business_registration.sql` for centrally managed business categories, business and profile/address/bank/document/subdomain records, registration steps/status history, subscription plans/subscriptions/transactions/webhook events and audit records.
- Added business category and plan APIs, owner draft/create/update/submit APIs, bank-detail storage with AES-256-GCM encryption, private multipart document upload metadata/storage, no-gateway payment fail-safe and Super Admin business list/status APIs.
- Added the initial OSS business plan with ₹999 represented as 99,900 minor units (INR); billing cycle and plan fields are database-managed and not hardcoded across frontend/backend.
- Added a web business registration entry point and multi-step registration UI.
- Added PGlite business registration coverage.

### Changed

- Set package version to `0.0.3`.
- Extended API startup to provide the database to business routes.
- Added `multer` for validated private document uploads.

### Tests

- Fresh `npm test`: 10 tests passed, 0 failed.
- `npm run build:api`: passed.
- `npm run build`: passed.

### External blockers

- No live PostgreSQL target or PostgreSQL CLI/container tooling in the workspace.
- No approved payment gateway or sandbox credentials; payment initiation intentionally returns a clear 503 and creates no success.
- No Android project/source/toolchain.
- Production OTP/SMS provider remains unconfigured.

Sprint 3 is not production-complete or accepted without these external integrations and end-to-end live verification.

## [0.0.2] - 2026-12-15

### 2026-12-17 verification

- Re-ran `npm test`: 9 tests passed, 0 failed.
- Re-ran `npm run build:api`: passed.
- Re-ran `npm run build`: passed.
- Confirmed no PostgreSQL CLI/container tooling or Android project source is available in the accessible workspace.
- Sprint 2 remains unaccepted for production OTP, live PostgreSQL, Android and deployment acceptance.

### Added

- Added a Node.js/TypeScript Express API with OTP registration/login, one-time development/test challenges, session rotation/revocation, server-side roles/permissions, tenant-scoped employee operations and controlled privileged-account invitations.
- Added an additive PostgreSQL authentication/RBAC/tenant migration and a development-only Super Admin bootstrap.
- Added PGlite-backed API and authentication tests covering OTP lifecycle, session behavior, HTTP contracts, privileged invitations and tenant/permission boundaries.
- Added web OTP sign-in and Customer registration, cookie-based API session handling, role-protected routes and access-denied behavior.
- Documented the authentication API and updated API standards, setup, sprint tracker and testing/acceptance report.

### Changed

- Updated package version and scripts to `0.0.2`; added API, migration and test tooling.
- Replaced the browser-local demo sign-in with centralized API authentication.
- Configured Vite to proxy `/api` during local development and ignored API build output.
- Kept production API startup fail-closed because no production OTP provider has been selected or implemented.

### Files

- Added API: `server/app.ts`, `server/auth-service.ts`, `server/auth-types.ts`, `server/bootstrap-admin.ts`, `server/config.ts`, `server/database.ts`, `server/errors.ts`, `server/index.ts`, `server/migrate.ts`, `server/otp-provider.ts`, `server/postgres-auth-repository.ts`.
- Added database and test support: `server/migrations/0001_authentication.sql`, `server/tsconfig.json`, `server/tsconfig.tests.json`, `server/tests/auth.test.ts`, `server/tests/admin-routes.test.ts`, `server/tests/http-contract.test.ts`, `server/tests/tenant-access.test.ts`, `server/tests/harness.ts`, `.env.example`.
- Added/updated documentation: `docs/authentication.md`, `docs/api-standards.md`, `docs/testing-report.md`, `README.md`, `CHANGELOG.md`.
- Updated web/config: `src/App.tsx`, `src/AuthExperience.tsx`, `src/auth-api.ts`, `src/main.tsx`, `src/index.css`, `vite.config.ts`, `.gitignore`, `package.json`, `package-lock.json`.

### Database and API

- Added `0001_authentication.sql` for the new authentication backend. It is additive and has only been exercised in PGlite tests; it has not been applied to a supplied/shared PostgreSQL database.
- Added versioned `/api/v1` authentication, permission and tenant-scoped employee endpoints. See [docs/authentication.md](./docs/authentication.md).
- No existing database records were migrated or deleted.

### Tests

- `npm test` — passed, 9 tests and 0 failures.
- `npm run build:api` — passed.
- `npm run build` — passed.
- A real PostgreSQL server, production OTP provider, and Android projects were unavailable; corresponding integration/build tests were not run.

### Bugs and fixes

- Fixed tenant-scoped employee profile/status SQL parameter bindings exposed by integration tests.

### Blockers and remaining work

- Production startup remains intentionally blocked until an approved production OTP provider adapter is implemented and tested.
- Real PostgreSQL migration/driver verification, Android integration/builds, complete admin/employee management UI, and end-to-end live database web smoke remain outstanding.
- No Git metadata is present; no branch, commit or release tag was created.

## [0.0.1] - 2026-12-15

### Added

- Documented the evidence-limited audit, shared-platform architecture proposal, tenant/role boundaries, database ER model and migration approach.
- Documented API conventions, OTP security requirements, web/mobile workflows, design-system/navigation direction, iOS future constraints and testing blockers.
- Added a root project README with accurate setup instructions, a feature completion tracker and a sprint roadmap.
- Added `docs/architecture.md`, `docs/api-standards.md`, `docs/workflows.md`, `docs/design-system.md` and `docs/testing-report.md`.

### Changed

- Set the npm package version to `0.0.1` to align the workspace metadata with the Sprint 1 release version.
- Updated `README.md` with the accessible-workspace audit, actual technology stack, workflow states, tracker, setup and AI developer instructions.

### Files

- Added: `docs/architecture.md`, `docs/api-standards.md`, `docs/workflows.md`, `docs/design-system.md`, `docs/testing-report.md`.
- Updated: `README.md`, `CHANGELOG.md`, `package.json`, `package-lock.json`.
- No application source files were changed.

### Database and API

- No database schema, migration or API endpoint was created or changed.

### Tests

- `npm run build` — passed (TypeScript build and Vite production build).
- Local Vite server — started successfully; HTTP 200 verified and browser rendering previously verified.
- Existing sample sign-in — browser interaction reached the local demo success state; this is not server authentication.
- No backend, API, database, OTP, role, Android or iOS tests could run because those projects are absent.

### Bugs and fixes

- No application bugs were changed or claimed as fixed in this documentation/versioning sprint.

### Blockers and remaining work

- No Git repository metadata is present; no branch, commit or `v0.0.1` Git tag was created.
- Sprint 1 production acceptance remains blocked pending access to the actual backend, database, Android app, providers and deployment environments.
- See [docs/testing-report.md](./docs/testing-report.md) and the [README tracker](./README.md#feature-completion-tracker).

