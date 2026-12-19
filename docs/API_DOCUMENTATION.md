# OSS API Documentation

All API routes are under `/api/v1`.

- `/health`
- `/auth/*`
- `/admin/*`
- `/tenants/*`
- `/business/*`
- `/businesses/:businessId/products`
- `/marketplace/*`
- `/orders/*`
- `/accounting/*`
- `/websites/*`
- `/services/*`
- `/service-appointments`
- `/bus-schedules/*`
- `/bus-bookings/*`
- `/hotels/*`
- `/crm/*`
- `/billing/*`
- `/affiliates/*`
- `/admin/affiliates/*`
- `/mobile/business/dashboard`
- `/delivery/*`
- `/fleet/*`
- `/tracking/*`
- `/geofences/*`
- `/gst/*`

Responses use `{ "data": ... }`. Errors use a traceable JSON Problem Details-style envelope. Protected routes require HTTP-only web cookies or a bearer token accepted by the server. Tenant and role checks are implemented in backend handlers, not by the Android/web UI.
