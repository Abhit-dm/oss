# Running OSS locally

Development setup used for end-to-end checks. Paths assume Windows with PostgreSQL 17 binaries in `C:\Users\<user>\devtools\pgsql\bin`.

## 1. Database

Start a dedicated OSS cluster on port 5433 (the data directory is outside the repository):

    pg_ctl -D C:/Users/<user>/devtools/oss-pgdata -l C:/Users/<user>/devtools/oss-pg.log -o "-p 5433 -c listen_addresses=127.0.0.1" start

`.env` (gitignored) holds `DATABASE_URL` and the generated secrets. Apply migrations:

    npm run db:migrate

## 2. Demo accounts (development only)

    OSS_SEED_CONFIRM=true npm run db:seed-demo

This creates one account per role and writes the login sheet to `.continuity/dev-logins.md`. Every login uses the development OTP, which is always `1234`. The seed refuses to run outside `NODE_ENV=development`.

## 3. Run the apps

    npm run api          # API on http://127.0.0.1:3001
    npm run dev          # web app on http://localhost:5173 (proxies /api to the API)

## 4. Checks

    npm test                              # API test suite
    node scripts/smoke-live.mjs           # live smoke test against the running API
    npm run build                         # typecheck and production build

## Prisma

`prisma/schema.prisma` is generated from the migrated database (`npx prisma db pull`) and renamed to PascalCase models with `@@map` back to the table names. Regenerate the client with `npx prisma generate`. The SQL files in `server/migrations/` remain the source of truth for schema changes until Prisma Migrate takes over.
