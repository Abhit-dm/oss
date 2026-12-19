# OSS Project Architecture

## System boundary

OSS is a single Express 5 `/api/v1` backend, one React/Vite web client and additive PostgreSQL-compatible migrations. Native Android source exists for Business Owner, Super Admin and Delivery Boy, but Java/Gradle/Android SDK builds were unavailable.

## Core components

- `src/`: React 19/TypeScript/Vite web prototype and Sprint foundations.
- `server/app.ts`: HTTP contracts, validation and authorization middleware.
- `server/auth-service.ts`: OTP lifecycle and opaque session management.
- `server/postgres-auth-repository.ts`: PostgreSQL/PGlite persistence.
- `server/migrations/`: additive migrations `0001` through `0019`.
- `server/tests/`: PGlite-backed HTTP integration tests.
- `android-business-owner/`, `android-super-admin/`, `android-delivery-boy/`: source-only Kotlin/Compose scaffolds.

## Trust boundaries

The backend owns identity, OTP verification, role/permission checks, tenant scope, payment verification, booking/inventory transitions and financial ledgers. Web and Android clients must never connect directly to PostgreSQL or make security decisions as a substitute for server checks.

## External blockers

Live PostgreSQL, OTP SMS, payment gateways, Maps, GST filing, push providers, DNS/SSL and Android SDK/emulators are not configured or supplied.
