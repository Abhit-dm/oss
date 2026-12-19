# ONE STOP SOLUTIONS (OSS)

**Current release:** `0.2.0` — Final Integration and Production Readiness Audit  
**Sprint status:** Sprint 20 performs evidence-based integration/testing/security/documentation verification across Sprints 1–19. It does not claim external-provider, live database, production Android or deployment acceptance. Sprint 4–19 production acceptance remains incomplete.  
**Product status:** Responsive customer marketplace prototype plus a Node.js/TypeScript authentication API foundation. This is not a production commerce or operations platform.

## Project overview

OSS is intended to become a multi-tenant business platform with a customer marketplace, vendor websites, business and operations portals, and mobile applications. All clients are planned to use one authorized backend and shared data services. The accessible workspace currently contains only the customer-facing React prototype described below; the wider platform is an architecture plan, not an existing system.

Planned business models include business subscriptions, vendor storefronts, local product commerce, service discovery and booking, delivery/fleet operations, affiliate referrals, and future travel bookings. Each flow depends on confirmed business rules and authorized providers.

**Current scope:** existing web marketplace, centralized OTP/authentication API, PostgreSQL migration, RBAC/tenant foundations and role-protected web routes. Android architecture remains API-compatible, but no Android source was supplied. iOS is future-only. No production SMS provider, payment, booking, vendor website, or mobile application is implemented.

### Existing project audit

The audit is limited to this workspace; see [OSS_SYSTEM_ANALYSIS.md](./OSS_SYSTEM_ANALYSIS.md) for the evidence and gaps.

| Area | Observed state | Reusable starting point / required work |
|---|---|---|
| Web | React 19, TypeScript 5.9, Vite 7 single-page customer marketplace | Keep the current customer flows; split the large `src/App.tsx` into typed features before adding substantial web modules. |
| Design | Responsive custom CSS in `src/index.css`; Lucide icons; Tailwind dependency installed | Existing visual language, buttons, dialogs, cards and responsive patterns can inform a shared design system. |
| Backend / API | Node.js + TypeScript + Express API under `server/`, `/api/v1`; PostgreSQL driver | Auth endpoints, role checks and employee APIs exist. Real PostgreSQL deployment and production provider are not configured. |
| Database / migrations | PostgreSQL schema in `server/migrations/0001_authentication.sql`; no live database supplied | Review and apply only after backup/approval; PGlite is used for automated DB tests. |
| Authentication | OTP-based login/Customer registration; server sessions and scoped permission model | Development/test OTP only; production startup deliberately fails until a genuine OTP adapter is selected and implemented. |
| Android / iOS | No native app source or mobile build configuration | Android API integration and secure native token acquisition remain blocked. iOS remains future-only. |
| Payments, maps, notifications, storage | No provider integration found | Select authorized providers and keep credentials server-side behind adapters. |
| Deployment / environments | No deployment or CI configuration found | Agree environments, secret management, observability, backups and rollback. |
| Existing web workflows | Local catalogue/search, category discovery, cart subtotal, sample checkout preview, saved finds, location selection, OTP authentication UI and local forms | Preserve prototype disclosures. No order, payment, submission or delivery data is persisted or sent. |

### Technology stack (observed, not proposed)

| Concern | Actual workspace technology |
|---|---|
| Web UI | React 19, TypeScript 5.9, Vite 7 |
| Backend / API | Node.js, TypeScript, Express 5, Zod validation, Helmet |
| Database | PostgreSQL via `pg`; PGlite for isolated PostgreSQL-compatible tests |
| Styling / icons | Custom CSS; Tailwind CSS 4 and `lucide-react` |
| Mobile | None in this workspace |
| Authentication | OTP-only server authentication; opaque sessions in HttpOnly cookies for web |
| Payments / maps / notifications / file storage | None |
| OTP delivery provider | None; development provider only, with no SMS delivery |
| Deployment / hosting | Not configured |

Potential future choices are documented as proposals in [docs/architecture.md](./docs/architecture.md); they are not current dependencies or approved provider selections.

## Repository structure

```text
.
├── docs/                    Architecture, workflow, API, design and test documentation
├── server/
│   ├── migrations/           Additive PostgreSQL schema
│   ├── tests/                PGlite-backed API and auth tests
│   └── *.ts                  Express API, auth services, config and migration runner
├── src/
│   ├── App.tsx               Marketplace prototype and protected portal routes
│   ├── AuthExperience.tsx    OTP sign-in and customer registration UI
│   ├── auth-api.ts           Web client for the centralized API
│   ├── index.css             Existing responsive visual styles
│   └── main.tsx              React/Vite entry point
├── index.html                Web page metadata and root mount point
├── package.json              Web/API dependencies and dev/build/test/migration scripts
├── vite.config.ts            Vite, React and Tailwind plugin configuration
├── OSS_SYSTEM_ANALYSIS.md    Evidence-limited existing-system audit
├── CHANGELOG.md              Sprint release notes
└── README.md                 Project documentation and living progress tracker
```

The authentication API is in `server/`; schema changes are in `server/migrations/`. There is still no Android project. Keep provider/database secrets out of web code and source control.

## Architecture and API direction

The implementation now provides the first modular API foundation for identity/access, invitations, scoped permissions and employee management. Future web and Android clients must use this same API; clients must never connect directly to the database. Commerce, booking, payment, delivery, notification, file, CRM and reporting modules remain plans.

The target architecture and ER diagram are in [docs/architecture.md](./docs/architecture.md). Implemented authentication, API endpoints, database tables and known blockers are in [docs/authentication.md](./docs/authentication.md). General API conventions are in [docs/api-standards.md](./docs/api-standards.md).

## Workflows: current vs planned

| Workflow | Current implementation | Target state |
|---|---|---|
| Registration / OTP | Customer registration and invited-role OTP verification; dev/test only | Add an approved production OTP provider and end-to-end delivery tests. |
| Login / role routing | Server OTP, rotating sessions, protected role routes | Native client integration and complete portal screens remain pending. |
| Business registration / subscription | Super Admin may invite a Business Owner and create a tenant; no public workflow | Complete business verification, subscription and payment workflows in authorized sprints. |
| Vendor website / subdomain | Not implemented | Provision a verified tenant domain/subdomain and render tenant content through the shared platform. |
| Product management / orders | Static sample products and local cart/preview | Tenant-scoped catalogue and persisted orders, inventory and status events. |
| Service booking / travel | Informational movie/financial cards; no live bookings | Provider-authorized service and future bus/hotel booking integrations with separate booking rules. |
| Delivery / fleet | No workflow | Assign drivers/vehicles and track delivery events through authorized services. |
| Payments / invoices | No payment is collected; sample subtotal only | Provider-backed payment, invoice, ledger, reconciliation, refund and settlement flows. |
| CRM / affiliate referrals | Not implemented | Permissioned records, attributed referral events, and auditable workflows. |

See [docs/workflows.md](./docs/workflows.md) for marketplace workflow boundaries and [docs/authentication.md](./docs/authentication.md) for the implemented OTP/session contract. Prior prototype interactions remain local and non-transactional (decision-1796635972147-nwuyhq, cite:135dd5; decision-27f1a405-e678-4541-9ace-d1490b8d684f, cite:079dce).

## Development setup

### Requirements

- Node.js 22.12 or newer and npm.
- PostgreSQL for local API development. Automated API tests use PGlite and do not require a separate PostgreSQL server.

### Install and run web + API

```powershell
npm ci
Copy-Item .env.example .env
# Edit .env: set DATABASE_URL and a random OTP_HASH_SECRET (at least 32 characters).
npm run db:migrate
npm run build
npm run build:api
npm test
```

Create a local database and update `.env` before running the migration. Start `npm run api` in one terminal and `npm run dev` in another; Vite proxies `/api` to the local API. `npm run build` builds the web client; `npm run build:api` compiles the API and type-checks its tests; `npm test` runs the PostgreSQL-compatible API integration suite. There is no iOS or Android build.

To preview the production web bundle after building, run `npm run preview`.

### Environment and test accounts

The app reads API/database/provider configuration from `.env`; do not commit real credentials. Use only a local development database and synthetic test identities.

**Development/testing OTP:** with `NODE_ENV=development` or `test` and `OTP_PROVIDER=development`, the API displays the fixed code `1234` only for eligible OTP challenges. Expiry, attempt limits, resend cooldown and hashed phone/IP request limits are enforced server-side. The development provider does not send an SMS. Production startup is intentionally blocked until a genuine provider adapter is approved and configured; `1234` cannot run in production. Full environment/bootstrap instructions are in [docs/authentication.md](./docs/authentication.md).

### Android

No Android project, framework, SDK settings, signing setup or test accounts exist here. Central API authentication exists, but native token issuance/storage and app integration are not implemented or tested. Do not claim Android Sprint 2 acceptance.

## Design system and navigation

The current page has a responsive customer header, category/product/service cards, forms, dialogs/drawers, notifications and empty states, styled in `src/index.css`. It does not yet have a cross-portal component package or application sidebar. [docs/design-system.md](./docs/design-system.md) records the current reusable patterns and the planned global shell/menu. The requested admin/employee/CRM/business/vendor/affiliate/customer/fleet modules are not rendered as fake pages or represented as working features.

## Sprint and release tracker

Sprint 20 (`0.2.0`) is the final integration audit. It is not a production-complete launch; external providers and live infrastructure remain blocked.

| Version | Sprint | Status | Exit boundary |
|---|---|---|---|
| 0.0.1 | Architecture and Foundation | **Documentation delivered; overall acceptance blocked** | Existing project audit and architecture documents exist; missing system access prevented full-stack acceptance. |
| 0.0.2 | Authentication and Permissions | **Quality gate passed in workspace; production blocked** | 9 auth tests/build checks pass; production OTP, live PostgreSQL and Android remain external blockers. |
| 0.0.3 | Business Registration and Subscription | **Foundation implemented; external acceptance blocked** | Business/category/plan/submission/admin foundations, PGlite tests and web registration UI exist; live PostgreSQL, gateway sandbox and Android remain blocked. |
| 0.0.4 | Automatic Subdomain | **Foundation not production-verified** | Domain records and reservation APIs/foundations exist, but DNS, TLS, wildcard routing and live tenant-domain rendering are not configured or verified. |
| 0.0.5 | Website Templates | **Foundation implemented; not complete** | Ten distinct in-app template renderers and template/publication APIs exist; tenant-bound saved/published UI, live subdomain rendering, media, pages/SEO and Android remain incomplete or blocked. |
| 0.0.6 | Catalogue and Commerce | **Foundation implemented; external acceptance blocked** | Tenant-owned product APIs, marketplace/catalogue APIs, cart/checkout/order foundations and PGlite coverage; payment gateway, live DB, fulfillment and Android remain blocked. |
| 0.0.7 | Accounting and Business Operations | **Foundation implemented; not complete** | Tenant accounts, suppliers, balanced journals, posting and trial-balance foundations; purchases, expenses, receipts, reports and live DB remain incomplete. |
| 0.0.8 | Complete Service Booking | **Foundation implemented; not complete** | Tenant services/providers/schedules and conflict-protected appointments are implemented in PGlite/API tests; payment, reviews, notifications, complete UI and Android remain incomplete. |
| 0.0.9 | Bus Reservation | **Foundation implemented; not complete** | Operators, buses, routes, schedules, seat holds and booking confirmation foundations are added; live payment, ticket/cancellation flows and Android remain incomplete. |
| 0.1.0 | Hotel Booking | **Foundation implemented; not complete** | Tenant hotels, room types, nightly inventory/rates and conflict-protected holds are implemented in PGlite/API tests; reservations, payment, reviews and Android remain incomplete. |
| 0.1.1 | CRM and Loyalty | Foundation implemented; incomplete | CRM, cashback, loyalty, coupons and support APIs exist; dashboards/providers remain incomplete. |
| 0.1.2 | Billing and Financial Management | Foundation implemented; incomplete | Customer and OSS invoice/payment/commission structures exist; live providers/PDF/reconciliation remain incomplete. |
| 0.1.3 | Affiliate Management | Foundation implemented; incomplete | Affiliate/referral/commission/payout structures exist; real payout and fraud/campaign UI remain incomplete. |
| 0.1.4 | Business Owner Android | Source scaffold; unverified | Kotlin/Compose source and dashboard API exist; no Android SDK/APK/device verification. |
| 0.1.5 | Super Admin Android | Source scaffold; unverified | Kotlin/Compose source and Super Admin API foundation exist; no APK/device verification. |
| 0.1.6 | Delivery Boy Android | Source scaffold; unverified | Kotlin/Compose source and delivery API foundation exist; no APK/provider/device verification. |
| 0.1.7 | Fleet and Transportation | Foundation implemented; incomplete | Fleet/vehicle/driver/trip overlap foundations exist; fuel/maintenance/report/live Android remain incomplete. |
| 0.1.8 | Maps and Tracking | Foundation implemented; blocked | Location/geofence foundations exist; Google Maps/live GPS/background providers remain blocked. |
| 0.1.9 | GST and Compliance | Foundation implemented; blocked | GST profile/rule/snapshot foundations exist; external filing/e-invoice/eway remains blocked. |
| 0.2.0 | Final Integration and Readiness | Audit complete; production blocked | 25-test baseline/build pass; live providers/database/Android/deployment remain external blockers. |
| Future | iOS compatibility / implementation | Future only | Keep APIs platform-neutral; do not build or test iOS in Sprint 2. |

### Feature completion tracker

“Completed” means end-to-end behavior exists and relevant tests pass. A document describing a planned feature is not completion of that feature.

| Feature | Backend | Web | Android | Database | Tests | Status |
|---|---|---|---|---|---|---|
| Customer registration | OTP verified; customer role only | Registration form | Not present | Migration authored; not applied to shared DB | PGlite + HTTP flow | In progress |
| OTP verification | Expiry, HMAC, single use, attempts, cooldown, rate limits; dev/test only | OTP entry and dev code | Not integrated | `otp_challenges`, rate limits | Invalid/expired/replay/limit tests | Production blocked: provider absent |
| Login/logout/session | Opaque hashed tokens, refresh rotation, suspension and revocation | HttpOnly cookie session, logout, refresh | Not integrated | `user_sessions` | HTTP cookies, rotation, logout tests | In progress |
| Roles and permissions | Nine seeded roles; server authorization | Protected role routes; grants shown | Not integrated | Scoped role/permission tables | Admin and cross-tenant negative tests | In progress |
| Privileged account invitations | Admin-only role creation; dev Super Admin bootstrap | No admin-management UI | Not integrated | User/tenant/role records | Super Admin and invite tests | In progress |
| Employee permissions | Tenant-bound create/edit/revoke and delegated allowlist | API-only; no owner UI | Not integrated | Employee profiles and permission grants | Tenant boundary/escalation tests | In progress |
| Tenant isolation | Server checks role/permission scope | Client route checks are not a security boundary | Not integrated | Tenant keys and memberships | PGlite isolation tests; no live PG | In progress |
| Android Admin / Owner / Delivery | Shared API available, native token flow absent | Not applicable | No app source | Shared schema plan | Not run | Blocked |
| Marketplace and commerce | No transaction API | Local prototype only | Not integrated | No commerce schema | Web build only | Not started |

## Testing and acceptance status

`npm run build`, `npm run build:api`, and `npm test` pass (fresh 2026-12-19 run: 25 tests, 0 failures). The API tests use PGlite plus live Express HTTP requests across authentication, commerce, booking, accounting, CRM, billing, affiliate, Super Admin, delivery, fleet, maps and GST foundations. These do not replace live PostgreSQL, OTP/maps/push/payment providers, DNS/TLS/domain verification, deployed rendering or Android emulator/device builds. See [docs/testing-report.md](./docs/testing-report.md). Production Sprint 4–19 acceptance remains incomplete.

## Version control and rollback

This workspace has no `.git` directory; branch, commit, tag and remote state cannot be verified or changed here. Preserve existing source/data and review the additive migration against a backed-up PostgreSQL instance before applying it.

## Change log

See [CHANGELOG.md](./CHANGELOG.md). Sprint `0.0.2` adds the API and schema foundation; the migration has not been applied to a shared database.

## AI developer instructions

1. Read this `README.md` before modifying the project.
2. Inspect existing code and history before creating files; verify the actual architecture rather than assuming planned components exist.
3. Check the sprint tracker, feature status, known blockers and pending tasks.
4. Reuse existing components, styles, APIs and data models where they exist.
5. Do not recreate completed features unnecessarily.
6. Never remove working functionality without explicit authorization.
7. Follow the established folder structure, strict TypeScript settings and project conventions.
8. Update this README after each meaningful implementation.
9. Mark behavior completed only after end-to-end tests relevant to that behavior pass.
10. Record incomplete work, blockers and assumptions honestly.
11. Work only on the sprint explicitly authorized by the project owner.
12. Do not start a later sprint automatically; wait for explicit owner authorization.
13. Report errors, test results, blockers and pending tasks clearly.
14. Do not put secrets, production credentials, real personal data or production OTPs in source, documentation, logs or browser code.
15. Never claim a client-side prototype is backend authentication, payment, order, booking or tenant authorization.
