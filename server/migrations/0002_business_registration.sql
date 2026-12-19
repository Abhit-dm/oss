CREATE TABLE IF NOT EXISTS business_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL UNIQUE,
  business_kind text NOT NULL CHECK (business_kind IN ('product', 'service')),
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id),
  owner_user_id uuid NOT NULL REFERENCES users(id),
  category_id uuid NOT NULL REFERENCES business_categories(id),
  business_kind text NOT NULL CHECK (business_kind IN ('product', 'service')),
  name text NOT NULL,
  description text,
  establishment_date date,
  registration_type text,
  gst_registered boolean NOT NULL DEFAULT false,
  gstin text,
  pan text,
  registration_number text,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','submitted','pending_verification','pending_payment','payment_processing','payment_failed','payment_successful','pending_admin_approval','active','rejected','suspended','expired')),
  requested_subdomain text,
  website_email text,
  website_phone text,
  whatsapp text,
  social_links jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS businesses_name_unique ON businesses (lower(name));
CREATE UNIQUE INDEX IF NOT EXISTS businesses_subdomain_unique ON businesses (lower(requested_subdomain)) WHERE requested_subdomain IS NOT NULL;
CREATE INDEX IF NOT EXISTS businesses_owner_idx ON businesses(owner_user_id);
CREATE INDEX IF NOT EXISTS businesses_status_idx ON businesses(status);

CREATE TABLE IF NOT EXISTS business_profiles (
  business_id uuid PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  owner_full_name text,
  owner_email text,
  alternate_phone text,
  designation text,
  profile_image_path text
);

CREATE TABLE IF NOT EXISTS business_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  door_number text,
  street text,
  area text,
  city text,
  district text,
  state text,
  country text,
  pin_code text,
  latitude numeric,
  longitude numeric,
  is_registered boolean NOT NULL DEFAULT false,
  is_operating boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS business_bank_accounts (
  business_id uuid PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  account_holder_name text NOT NULL,
  bank_name text,
  encrypted_account_number text NOT NULL,
  account_number_last_four text NOT NULL,
  ifsc text,
  branch_name text,
  account_type text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS business_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  document_type text NOT NULL,
  original_name text NOT NULL,
  storage_path text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL,
  upload_status text NOT NULL DEFAULT 'uploaded' CHECK (upload_status IN ('uploaded','reupload_required')),
  review_status text NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending','approved','rejected')),
  rejection_reason text,
  uploaded_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS business_subdomains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL UNIQUE REFERENCES businesses(id) ON DELETE CASCADE,
  subdomain text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','verified','published','released')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS business_registration_steps (
  business_id uuid PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  current_step integer NOT NULL DEFAULT 1,
  completed_steps jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS subscription_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  currency text NOT NULL DEFAULT 'INR',
  billing_cycle text,
  gst_percent numeric(5,2) NOT NULL DEFAULT 0,
  description text,
  features jsonb NOT NULL DEFAULT '[]'::jsonb,
  duration_days integer,
  renewal_policy text,
  grace_period_days integer NOT NULL DEFAULT 0,
  activation_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES subscription_plans(id),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','active','pending_renewal','payment_failed','expired','grace','cancelled','suspended','refunded')),
  starts_at timestamptz,
  expires_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS subscription_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  provider text NOT NULL,
  provider_order_id text,
  provider_payment_id text,
  idempotency_key text NOT NULL,
  amount_minor bigint NOT NULL,
  currency text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','processing','successful','failed','cancelled','refunded')),
  raw_status text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS subscription_transactions_idempotency_unique ON subscription_transactions(idempotency_key);

CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  provider_event_id text NOT NULL,
  payload_hash text NOT NULL,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS business_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  changed_by uuid REFERENCES users(id),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS business_approval_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('approved','rejected','correction_requested','suspended','reactivated')),
  actor_id uuid REFERENCES users(id),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES users(id),
  business_id uuid REFERENCES businesses(id),
  action text NOT NULL,
  resource_type text,
  resource_id text,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO business_categories (code,name,business_kind,sort_order) VALUES
 ('product_clothing','Clothing & Fashion','product',10),
 ('product_grocery','Grocery & Supermarkets','product',20),
 ('product_electronics','Electronics','product',30),
 ('product_jewellery','Jewellery','product',40),
 ('product_furniture','Furniture','product',50),
 ('product_retail','General Retail','product',60),
 ('service_beauty','Beauty & Wellness','service',70),
 ('service_clinic','Clinics & Healthcare','service',80),
 ('service_home','Home Services','service',90),
 ('service_events','Event Management','service',100),
 ('service_professional','Professional Services','service',110),
 ('service_repair','Repair & Maintenance','service',120)
ON CONFLICT (code) DO NOTHING;

INSERT INTO subscription_plans (name,amount_minor,currency,billing_cycle,gst_percent,description,duration_days,renewal_policy,grace_period_days,status)
VALUES ('OSS Business Initial',99900,'INR',NULL,0,'Initial OSS business subscription. Billing cycle must be configured by an authorized administrator.',NULL,'manual',0,'active')
ON CONFLICT DO NOTHING;
