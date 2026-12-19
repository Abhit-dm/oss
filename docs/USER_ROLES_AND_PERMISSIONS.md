# OSS Roles and Permissions

The implementation seeds Super Admin and the OSS role catalogue. Super Admin is not grantable through public registration.

| Role | Scope |
|---|---|
| Super Admin | Platform-level administration |
| OSS Employee | Explicit global assignments |
| CRM Executive | CRM/customer scope |
| Business Owner | Authorized tenant |
| Vendor | Tenant operations |
| Customer | Own records |
| Affiliate Partner | Own referral/commission records |
| Delivery Boy | Own assigned deliveries |
| Fleet Manager | Authorized fleet scope |

Tenant IDs supplied by clients are not authorization proof. APIs resolve tenant scope from verified role assignments and server-side membership.
