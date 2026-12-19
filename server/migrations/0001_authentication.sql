CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL CHECK (length(trim(full_name)) BETWEEN 1 AND 160),
  phone_e164 text NOT NULL UNIQUE,
  email text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'suspended', 'disabled')),
  phone_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique
  ON users (lower(email)) WHERE email IS NOT NULL;

CREATE TABLE IF NOT EXISTS tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 160),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_key text NOT NULL UNIQUE,
  display_name text NOT NULL
);

CREATE TABLE IF NOT EXISTS permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  permission_key text NOT NULL UNIQUE,
  display_name text NOT NULL
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS user_role_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES roles(id),
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  granted_by uuid REFERENCES users(id),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS user_role_global_unique
  ON user_role_assignments (user_id, role_id) WHERE tenant_id IS NULL AND revoked_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS user_role_tenant_unique
  ON user_role_assignments (user_id, role_id, tenant_id) WHERE tenant_id IS NOT NULL AND revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS user_roles_tenant_idx
  ON user_role_assignments (tenant_id, user_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS user_permission_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  granted_by uuid REFERENCES users(id),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS user_permission_scope_idx
  ON user_permission_grants (user_id, tenant_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS employee_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  job_title text,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, user_id)
);

CREATE TABLE IF NOT EXISTS otp_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_e164 text NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('login', 'register', 'employee_invite', 'admin_invite')),
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  registration_payload jsonb,
  code_hash text NOT NULL,
  request_ip_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL,
  expires_at timestamptz NOT NULL,
  resend_after timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS otp_challenges_phone_created_idx
  ON otp_challenges (phone_e164, created_at DESC);
CREATE INDEX IF NOT EXISTS otp_challenges_expiry_idx
  ON otp_challenges (expires_at) WHERE consumed_at IS NULL;

CREATE TABLE IF NOT EXISTS auth_rate_limits (
  bucket_key text PRIMARY KEY,
  window_started_at timestamptz NOT NULL,
  request_count integer NOT NULL CHECK (request_count >= 0)
);

CREATE TABLE IF NOT EXISTS user_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_token_hash text NOT NULL UNIQUE,
  refresh_token_hash text NOT NULL UNIQUE,
  access_expires_at timestamptz NOT NULL,
  refresh_expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS user_sessions_user_idx
  ON user_sessions (user_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES users(id),
  tenant_id uuid REFERENCES tenants(id),
  action text NOT NULL,
  subject_user_id uuid REFERENCES users(id),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO roles (role_key, display_name) VALUES
  ('super_admin', 'Super Admin'),
  ('oss_employee', 'OSS Employee'),
  ('crm_executive', 'CRM Executive'),
  ('business_owner', 'Business Owner'),
  ('vendor', 'Vendor / Business Employee'),
  ('customer', 'Customer'),
  ('affiliate_partner', 'Affiliate Partner'),
  ('delivery_boy', 'Delivery Boy'),
  ('fleet_manager', 'Fleet Manager')
ON CONFLICT (role_key) DO NOTHING;

INSERT INTO permissions (permission_key, display_name) VALUES
  ('dashboard.read', 'View dashboard'),
  ('users.create_privileged', 'Create privileged users'),
  ('employees.manage', 'Manage business employees'),
  ('products.manage', 'Manage products'),
  ('inventory.manage', 'Manage inventory'),
  ('orders.manage', 'Manage orders'),
  ('services.manage', 'Manage services'),
  ('bookings.manage', 'Manage bookings'),
  ('customers.read', 'View customers'),
  ('crm.manage', 'Manage CRM'),
  ('payments.read', 'View payments'),
  ('invoices.manage', 'Manage invoices'),
  ('reports.read', 'View reports'),
  ('deliveries.manage', 'Manage delivery'),
  ('deliveries.assigned', 'View assigned deliveries'),
  ('fleet.manage', 'Manage fleet'),
  ('website.manage', 'Manage website settings'),
  ('settings.manage', 'Manage settings'),
  ('marketplace.read', 'Browse marketplace'),
  ('orders.read_own', 'View own orders'),
  ('bookings.read_own', 'View own bookings'),
  ('affiliate.read_own', 'View own affiliate dashboard')
ON CONFLICT (permission_key) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r CROSS JOIN permissions p
WHERE r.role_key = 'super_admin'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.permission_key IN ('dashboard.read', 'employees.manage', 'products.manage',
  'inventory.manage', 'orders.manage', 'services.manage', 'bookings.manage', 'website.manage')
WHERE r.role_key = 'business_owner'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.permission_key IN ('marketplace.read', 'orders.read_own', 'bookings.read_own')
WHERE r.role_key = 'customer'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.permission_key IN ('dashboard.read', 'crm.manage', 'customers.read')
WHERE r.role_key = 'crm_executive'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.permission_key IN ('dashboard.read', 'deliveries.assigned')
WHERE r.role_key = 'delivery_boy'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.permission_key IN ('dashboard.read', 'fleet.manage', 'deliveries.manage')
WHERE r.role_key = 'fleet_manager'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.permission_key IN ('dashboard.read', 'affiliate.read_own')
WHERE r.role_key = 'affiliate_partner'
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS schema_migrations (
  migration_name text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);
