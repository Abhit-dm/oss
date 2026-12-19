# OSS Known Issues

Last updated: 2026-12-19. Verified against a local PostgreSQL 17 database, the API test suite and a headless browser run.

## Verified working locally

- Database: all migrations apply to PostgreSQL 17 (`npm run db:migrate`). The Prisma schema is generated from the migrated database and validates.
- API: 23 test files and 29 tests pass (`npm test`). A live smoke run (`node scripts/smoke-live.mjs`) passes 26 of 26 checks across all seven seeded roles.
- Web: the production build succeeds, and headless Chrome passes the customer, business and delivery flows (`/shop`, `/business`, `/transport`).

## Blocking a live launch

- **Business subscription is cash only (no gateway):** submitting a business moves it to `pending_admin_approval`. The ₹999 fee is paid in cash at the OSS office. A Super Admin or OSS employee records the receipt (`POST /api/v1/admin/businesses/:id/cash-payment`, which activates the subscription), and then approves the business. Approval is blocked until a cash receipt is recorded.
- **Production OTP:** production startup is disabled until an approved OTP/SMS provider adapter exists. The development provider always issues code `1234`.
- **Online payment:** checkout supports cash on delivery only. Card and UPI need a gateway.
- **Android apps:** the three apps in `android-*` are single-screen placeholders. No Android SDK or Gradle is installed on the build machine, so no APK can be produced yet.
- **AI website generation:** not implemented. Templates, draft saving and publishing work. AI generation needs a provider and API key.
- **Maps, GST e-invoice/e-way, email, SMS and push providers:** not configured.
- **Subdomain DNS and TLS:** not provisioned.

## Policy to confirm

- Delivery-partner approval is allowed for `super_admin` and `oss_employee`. Business approval is `super_admin` only. Decide whether OSS employees should approve businesses too.

## Other notes

- Migration numbers `0003` and `0014` are absent. `0014` is intentional (Android foundation, no schema). `0003` is not explained in the docs and should be confirmed.
- The repository root may contain JVM crash logs (`hs_err_pid*.log`) and large `replay_pid*.log` files. They are not part of the project and should be removed after review.
