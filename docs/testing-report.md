# OSS Testing and Acceptance Report

**Updated:** 2026-12-19  
**Scope:** Available `E:\OSS` workspace only. This is not a full-system, production, or independent security audit. See [OSS_SYSTEM_ANALYSIS.md](../OSS_SYSTEM_ANALYSIS.md) for the evidence-limited project inventory.

## Sprint 1 baseline

The original web prototype build and local Vite smoke check passed. Sprint 1 was not fully accepted: the backend, database, Android apps, provider integrations, and Git/release environment were absent at that time. The baseline report does not imply those Sprint 1 acceptance criteria were met.

## Sprint 2 verification

| Check | Result | Evidence / limitation |
|---|---|---|
| Web TypeScript + Vite production build | **Passed** | `npm run build`; TypeScript and Vite completed successfully. |
| API and test TypeScript build | **Passed** | `npm run build:api`; compiles API and type-checks test sources. |
| Automated API/auth and business tests | **Passed** | PGlite-backed persistence plus Express HTTP tests. |
| Sprint 5 template catalog | **Passed** | Ten-template catalog coverage. |
| Sprint 6 e-commerce tenant product test | **Passed** | Tenant owner create/list and active marketplace catalog foundation. |
| Sprint 7 accounting journal test | **Passed** | Unbalanced journals rejected; balanced tenant journal posts and trial balance reads. |
| Sprint 8 service appointment test | **Passed** | Provider schedule and overlapping appointment conflict prevention. |
| Sprint 9 bus seat hold test | **Passed** | A held seat cannot be held by a second customer. |
| Sprint 10 hotel room hold test | **Passed** | The last room is rejected for a second hold across every configured stay night. |
| Sprint 11 CRM rewards test | **Passed** | Duplicate cashback is rejected and expired coupons are rejected. |
| Sprint 12 billing test | **Passed** | Customer invoice creation and duplicate payment idempotency are verified. |
| Sprint 13 affiliate test | **Passed** | Duplicate affiliate commission for the same source event is rejected. |
| Android project/toolchain | **Blocked** | Native Android source exists, but Java/Gradle/Android SDK/emulator tooling was not found. No APK/AAB or device test is claimed. |
| Mobile dashboard isolation | **Passed** | Owned tenant summary returned; a second tenant was denied. |
| Super Admin mobile authorization | **Passed** | Super Admin dashboard/system health allowed; Business Owner denied after Super Admin role removal. |
| Delivery assignment conflict | **Passed** | Two delivery partners cannot accept the same assignment. |
| Fleet trip overlap | **Passed** | Overlapping vehicle/driver trips are rejected. |
| Maps tracking and location | **Passed** | Stale and duplicate location updates are rejected; session/geofence foundations compile and migrate. |
| GST tax engine | **Passed** | GST profile validation and IGST/CGST/SGST calculation snapshot logic. |
| Sprint 20 final baseline | **Passed** | 25 PGlite/HTTP tests, API build and web build passed. |
| Customer registration and OTP | **Passed in development/test** | Successful verification creates Customer only after OTP; challenges enforce expiry, attempt budget, resend cooldown and one-time use. |
| Incorrect, expired and reused OTP | **Passed** | Covered by OTP lifecycle tests. |
| Session, refresh and logout | **Passed in tests** | HTTP-only cookie contract, rotation, previous-token rejection, logout revocation and account status checks covered. |
| Privileged account control | **Passed in tests** | Super Admin-only invitations and controlled development bootstrap covered. |
| Employee permission/tenant boundaries | **Passed in tests** | Tenant membership checks, least-privilege delegated grants and cross-tenant access rejection covered. |
| HTTP contract protections | **Passed in tests** | Cookie/error behavior, origin rejection, malformed JSON and unknown routes covered. |
| Production OTP configuration | **Fail-closed by implementation; no provider integration** | Production startup is intentionally rejected until an approved provider adapter is implemented. No real SMS delivery test is possible. |
| Real PostgreSQL migration/driver | **Not run** | No PostgreSQL service or supplied database was available; migration runs in PGlite tests only. |
| Web + live API + PostgreSQL smoke | **Not run** | No live PostgreSQL target was available for full local application smoke testing. |
| Android builds/auth integration | **Blocked / absent** | No Android project or SDK configuration is present in this workspace. |
| iOS build/test | **Not run by design** | iOS remains future-only and out of Sprint 2. |
| Branch/tag/release verification | **Blocked** | No `.git` directory is present; no branch, commit or tag was created. |

### Commands run

```text
npm test             Passed: 25 tests, 0 failed
npm run build:api    Passed
npm run build        Passed
```

These fresh checks were run in the accessible workspace on 2026-12-17. PostgreSQL CLI/container tooling and Android project files were not found.

## Acceptance status

Sprint 2 quality gate passed in the accessible workspace (10/10 total tests including Sprint 3). Sprint 2 production acceptance and Sprint 3 completion remain blocked by:

- Selection, implementation and sandbox verification of a genuine production OTP provider.
- Applying and verifying the additive migration against an approved PostgreSQL environment.
- Android Admin, Business Owner and Delivery Boy projects, secure native session/token integration and builds.
- End-to-end web smoke testing against a live PostgreSQL-backed API.
- Complete role/employee management UI and production deployment, TLS, secrets, monitoring, backup and recovery controls.
- Approved payment gateway/sandbox and Android projects.
- Sprint 4 DNS, wildcard routing, certificate issuance and live subdomain browser verification.
- Sprint 5 live tenant-bound published rendering, media/pages/SEO and Android.

Do not describe production authentication, Android integrations, deployment security or the full OSS platform as complete. No shared production database was modified.

## Remaining release tests

1. Production provider: delivery, invalid destination, timeout/retry behavior, secrets rotation, privacy-safe logs and startup/config validation.
2. PostgreSQL: migration on a disposable real PostgreSQL instance; uniqueness/transaction behavior; backup and tested recovery plan.
3. Authorization: broader role/permission matrix, cross-tenant reference tests and revocation behavior against production database semantics.
4. Web: browser smoke against PostgreSQL-backed API, responsive flows, accessibility and session/cookie behavior under deployed HTTPS.
5. Android: debug/release builds, OTP, session lifecycle, secure token storage, role restrictions and API contract tests once source/toolchain are supplied.
6. Operations: deployment/TLS, rate-limit policy, monitoring, incident response, backup/restore and rollback readiness.
