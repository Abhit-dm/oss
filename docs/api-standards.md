# OSS API Standards

**Status:** Authentication-specific conventions below are partially implemented in the Express `/api/v1` service. Commerce, payment, webhook, pagination, OpenAPI publication and operational conventions remain planned; no production integration is configured.

## Transport and versioning

- Use HTTPS for all environments outside local development.
- Prefix public endpoints with `/api/v1`; make incompatible contract changes in a new version. Additive response fields should be safe for clients to ignore.
- Publish and review an OpenAPI contract before frontend/Android implementation. Document authentication, authorization, tenant scope, validation, errors, pagination and idempotency per operation.
- Return the HTTP status that reflects the result; do not return `200` with a failed transaction hidden in the body.

## Request and response conventions

- JSON request/response bodies use UTF-8 and camelCase fields. Use ISO 8601 UTC timestamps and explicit ISO currency codes for amounts.
- Validate type, size, format, allowed values and related-record ownership at the API boundary and again in domain logic where needed.
- Prefer resource-oriented endpoints and explicit action endpoints only where a state transition has domain meaning (for example, verify OTP or cancel booking).
- Paginated collection responses include `items` and opaque `nextCursor` (nullable). Set server-side page-size limits; do not allow unbounded export through list endpoints.
- Use stable opaque identifiers. Never expose sequential database internals or provider credentials unnecessarily.

## Authentication and authorization

- Public clients authenticate only through the identity/session service; never connect directly to a database.
- Verify OTP and issue/refresh/revoke sessions on the backend. Authenticate every protected request and authorize every operation on the server.
- Resolve tenant scope from a verified tenant domain or server-authorized membership. Treat any tenant ID in a request as a selection hint, never as proof of access.
- Enforce least privilege and deny by default; redact sensitive profile/payment data by role and purpose.
- Do not place access tokens, OTPs, API keys, or sensitive personal information in URLs, analytics, client logs or error messages.

## Standard error envelope

Implemented API errors use a stable Problem Details-style JSON envelope with `type`, `title`, `status`, `code`, `detail`, and a server-generated `traceId`. Validation failures add an `errors` array with field/code/message. `429` responses include `Retry-After` when available. Example:

```json
{
  "type": "about:blank",
  "title": "Request validation failed",
  "status": 422,
  "code": "VALIDATION_FAILED",
  "detail": "One or more fields are invalid.",
  "traceId": "server-generated-uuid",
  "errors": [
    { "field": "phone", "code": "INVALID_FORMAT", "message": "Enter a valid phone number." }
  ]
}
```

Use generic client-safe messages; do not disclose whether a phone number exists during unauthenticated recovery/OTP requests where that enables account enumeration. Never include secrets, raw OTP values, stack traces or provider payloads. Keep `code` stable for clients and logs.

## OTP and abuse controls

- Separate OTP start/resend and verification operations; bind challenges to normalized identity, purpose, expiry and a one-time nonce/challenge record.
- Enforce resend cooldown, per-challenge attempt limits, phone/IP/device rate limits and expiry on the server. Consume successful challenges atomically to prevent replay.
- Current behavior: development/test OTP `1234` is purpose-bound, stored as an HMAC, expires, is consumed once and is guarded by attempt, resend cooldown, and hashed phone/IP request limits. The development/test API may expose the code only for eligible challenges.
- Production delivery is **not implemented**. Production startup fails closed until an approved provider adapter exists; do not infer production security from the development provider.
- Production requirement: use a cryptographically generated code, store only a keyed hash, deliver through an approved provider, and never return or log the code. Reject test providers/fixed-code behavior in production.

## Idempotency and state changes

- Require an idempotency key for payment initiation, order creation and other retry-sensitive operations; scope keys to authenticated actor and operation, store result and expiry server-side.
- Use optimistic concurrency or explicit state-transition rules for resources that can be changed concurrently.
- Provider callbacks/webhooks must authenticate signatures, validate timestamps, deduplicate event IDs and be safe under retries. A callback is not trusted solely because it reaches a URL.
- Use an outbox/queue for retryable side effects; never repeat a charge, booking or delivery action because a network response was lost.

## Rate limiting, observability and privacy

- Apply route-, identity-, IP- and tenant-aware quotas; publish `429` with a bounded `Retry-After` where appropriate. OTP and login endpoints need stricter abuse controls.
- Generate a correlation/trace ID server-side and return it in responses. Record structured, access-controlled logs with actor, action, resource ID, tenant, outcome and trace ID as policy permits.
- Exclude passwords, OTPs, bearer tokens, payment-card data, document contents and unnecessary personal data from logs. Define retention and access controls before launch.
- Maintain an append-only audit trail for privileged access, role/grant changes, tenant administration, payment state and sensitive exports.
- Monitor errors and provider outcomes without logging secrets; configure alerting and documented incident response.

## File, webhook and documentation policy

- Uploads go through an authorized API to private storage; validate declared and detected type, size, ownership and malware policy. Serve through short-lived authorized links.
- Maintain provider-specific webhook secrets outside the database/source. Rotate them and support key overlap where providers allow.
- Keep OpenAPI examples synthetic. Document environment requirements and test/sandbox endpoints without production credentials.
- Any production endpoint needs contract tests, authorization/tenant-negative tests, rate-limit tests, idempotency tests and an operational owner.

## Implemented authentication API boundary

The current service implements OTP start/verify, refresh, logout, current-user/permission lookup, Super Admin invitations/permission/status operations, and tenant-scoped employee operations. See [authentication.md](./authentication.md) for the route inventory and incomplete features. These endpoints are not an OpenAPI-published or production-ready contract; no native Android token issuance, real PostgreSQL deployment, or production OTP provider is configured.

