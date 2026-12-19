# OSS Testing Report

## Latest verification

- `npm test`: 25 tests passed, 0 failed.
- `npm run build:api`: passed.
- `npm run build`: passed.

The suite uses PGlite and live Express HTTP calls. It verifies OTP lifecycle, sessions, RBAC, tenant isolation, business, e-commerce, accounting, booking, GST, maps tracking and Super Admin foundations.

## Not executed

- Live PostgreSQL migration.
- Real OTP/SMS provider.
- Real payment webhooks.
- Real Google Maps calls.
- Android APK/AAB/emulator/device tests.
- Production DNS/SSL.
- GST filing/e-invoice/e-way live provider calls.

No external success is claimed without an actual verified environment.
