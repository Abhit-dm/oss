# OSS Deployment Guide

## Development

```powershell
npm ci
Copy-Item .env.example .env
npm run build
npm run build:api
npm test
npm run api
npm run dev
```

Configure `DATABASE_URL`, `OTP_HASH_SECRET`, `NODE_ENV=test|development`, `WEB_ORIGIN` and OTP provider settings. Production startup intentionally fails until an approved real OTP provider is implemented.

## Database

Use a disposable PostgreSQL instance and review all migrations before applying. Back up a real database first. There is no live PostgreSQL target in this workspace.

## External blockers

Real OTP/SMS, payment, Maps, push, GST filing, e-invoice/e-way, DNS/SSL, Android SDK and live Android emulator/device credentials are not supplied.
