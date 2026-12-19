# OSS Database Documentation

The authoritative migration plan is additive PostgreSQL SQL under `server/migrations/`.

| Range | Domain |
|---|---|
| 0001 | Users, roles, permissions, tenants, OTP, sessions |
| 0002 | Business registration, bank, documents, subscriptions |
| 0004 | Domain reservation foundation |
| 0005 | Website templates and publication |
| 0006 | Ecommerce, inventory, carts and orders |
| 0007 | Accounting, suppliers and journal foundations |
| 0008 | Service and appointment booking |
| 0009 | Bus operators, routes, schedules and seat holds |
| 0010 | Hotels, rooms, inventory and reservations |
| 0011 | CRM, cashback, loyalty, coupons and reviews |
| 0012 | Customer/subscription invoices, payments, commissions and ledger |
| 0013 | Affiliates, referral, commission and payout |
| 0014 | No schema migration; Android project foundation |
| 0015 | Super Admin audit and incidents |
| 0016 | Delivery partner and COD foundations |
| 0017 | Fleet, trips, fuel and maintenance |
| 0018 | Tracking, location, geofence and routes |
| 0019 | GST profiles, tax rules, snapshots and compliance |

No live migration was applied. PGlite executes migrations for tests. Apply migrations only to a backed-up PostgreSQL database after review.
