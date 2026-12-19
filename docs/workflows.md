# OSS Workflow Specifications

**Status key:** **Implemented (prototype)** means only the local marketplace interaction. **Implemented (Sprint 2 foundation)** means available in the auth API/web integration and covered by the tests noted in [testing-report.md](./testing-report.md). **Planned** describes future behavior. **Blocked** means a production provider, live database or client project is missing. No commerce workflow below should be described as a live transaction.

## Registration

**Current (Sprint 2):** Customer self-registration uses server-verified OTP and creates a Customer account only after successful challenge verification. Other roles are invitation-only through authorized administrative APIs; tenant employees receive a pending invitation and gain access after OTP verification. The local vendor interest form remains a non-persistent preview. Production SMS delivery is not configured.

**Target:**

1. Client submits the minimum required profile details and normalized mobile number to the backend over TLS.
2. Backend validates format, eligibility, consent and uniqueness policy without disclosing unnecessary account details.
3. Backend creates a short-lived, purpose-bound OTP challenge and sends it through the configured production provider. The development/test provider is isolated from production.
4. User submits the OTP to the backend. The backend checks the challenge hash, expiry, attempt budget, resend state and rate limit; successful use consumes it atomically.
5. Only after verification does the backend complete registration, create the user and scoped role grants, and persist required consent/audit events.
6. Backend returns a session and authorized next-step state. The client routes only after server confirmation.

**State:** Development/test foundation implemented; production delivery remains blocked by the missing approved SMS/OTP provider. The PostgreSQL migration has not been applied to a supplied/shared database.

## OTP registration and login

For login, the web client submits a registered mobile number to start a challenge. The development/test provider returns `1234` only for eligible challenges; it does not send an SMS. The backend verifies the OTP and creates an HttpOnly-cookie session only after account status and policy checks. A failed, expired, throttled or reused OTP grants no access. A successful challenge is consumed once.

Current checks include keyed HMAC challenge storage, expiry, bounded attempts, resend cooldown, hashed phone/IP request limits, one-time consumption, session rotation/revocation and production startup rejection. A real production OTP provider, its credentials and delivery-failure behavior remain unimplemented.

**Current test instruction:** Configure `NODE_ENV=development` or `test` and `OTP_PROVIDER=development`; run `npm run api` and use the web app. The API response displays `1234` only for an eligible development/test challenge. The fixed code cannot be enabled in production. See [authentication.md](./authentication.md) for database/bootstrap setup.

## Login and role-based dashboard routing

1. Client requests OTP or another approved authentication method.
2. Backend verifies the challenge and account state; issues a scoped, expiring session.
3. Client obtains authorized memberships/landing context from the backend, not from editable local role state.
4. User selects a tenant where they have multiple active grants; the server validates every subsequent tenant-scoped request.
5. Client selects a route consistent with granted capabilities. The API independently enforces every permission.
6. Revoked roles, disabled accounts, expired sessions and tenant suspension remove access at the server and client.

**Current (Sprint 2):** The web client obtains the current session from the API, uses the server-provided role redirect, and protects portal routes with account/role state. These routes display identity and grants only; there are no complete role dashboards. Backend permission checks remain authoritative. Native app integration is absent.

## Business registration and subscription

1. Applicant submits business identity and contact information.
2. Backend creates a pending business/tenant only after required identity verification and duplicate review.
3. An authorized reviewer approves, rejects or requests further information; every action is audited.
4. Owner receives a tenant-scoped membership and completes required business setup.
5. Owner chooses an approved subscription plan; payment/activation is confirmed by the payment provider and server-side webhook, not browser success.
6. Backend records subscription state and effective dates; renewal, cancellation, grace-period and refund rules follow approved policy.

**Current:** A Super Admin can invite a Business Owner and create/associate a tenant through the API. There is no public business-registration workflow, subscription, payment, review UI or tenant setup journey. The business interest form remains a local demo action.

## Vendor website and subdomain

1. Owner chooses an available tenant slug/domain.
2. Server validates uniqueness and reserved names; domain ownership is verified before activation.
3. Provisioning configures DNS/TLS through an approved hosting workflow, with retries and explicit failure states.
4. Incoming host is matched to a verified website record; unknown hosts are rejected.
5. Content is loaded only for the resolved tenant, with tenant-aware cache keys and server-side authorization for private management.
6. Owner publishes approved pages/catalogue through tenant-scoped permissions.

**Current:** No domain, DNS, tenant routing or website builder exists. Wildcard subdomains are a proposal only.

## Product management and customer orders

**Product management target:** authorized tenant staff create/edit products with server validation, availability, pricing, images and audit history. Inventory changes are concurrency-safe. Public catalogue reads are tenant-scoped to a resolved storefront.

**Order target:** customer sees authoritative price/availability; backend creates a pending order with immutable item/price snapshots and tenant/vendor partitioning; payment and fulfillment state transitions are server-owned; cancellation/refund policy is explicit; customer and vendor receive authorized status updates.

**Current:** the catalogue, cart and subtotal use static React data/state. Checkout creates a temporary local preview, clears local cart state, and does not create an order, reserve inventory, call a vendor, arrange delivery or collect payment. Do not treat its preview reference as an order ID.

## Service, movie, financial and travel bookings

1. Show only services offered by an approved provider and clearly disclose provider terms.
2. Validate availability and required customer details via an authorized service adapter.
3. Create an idempotent booking intent and confirm only after provider confirmation.
4. Persist provider reference, status history, cancellation window and reconciliation data.
5. Handle failures, timeouts, duplicate callbacks, cancellation and refunds without reporting false success.

Future bus/hotel booking follows this pattern but requires separate provider contracts, inventory rules, traveler-data handling and cancellation policies. The existing movies and financial-service cards are informational/interest previews only; they are not booking, banking, investment or financial-advice workflows.

## Delivery and fleet

1. Eligible order is ready and dispatch rules determine service area.
2. Authorized dispatcher assigns a tenant/region-approved driver and vehicle.
3. Driver receives the minimum data needed for assigned delivery and explicitly accepts/updates milestones.
4. Backend validates assignment and allowed state transitions; location tracking, if approved, has purpose, consent and retention limits.
5. Customer sees only authorized delivery status; exceptions and proof-of-delivery are retained per policy.

**Current:** No delivery, driver, fleet, GPS or notification service exists.

## Payments, invoices, CRM and affiliates

- **Payments/invoices:** use approved provider adapters, server-confirmed webhooks, idempotency and a reconciled ledger. Define currencies, taxes, commissions, refunds, chargebacks and settlement responsibilities before implementation. Never store card data unless explicitly approved and compliant.
- **CRM:** restrict customer records to assigned operational purposes; permission, audit, retention and export limits apply.
- **Affiliates:** track consented referral attribution and policy snapshots; calculate commission only from settled eligible activity, with dispute/reversal handling.

**Current:** None are implemented. The local demo checkout subtotal is illustrative and cannot trigger these workflows.

