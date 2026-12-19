CREATE TABLE IF NOT EXISTS crm_customer_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  tenant_id uuid REFERENCES tenants(id),
  category text,
  preferred_channel text,
  marketing_consent boolean NOT NULL DEFAULT false,
  profile_image_path text,
  location text,
  internal_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm_segments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,name)
);

CREATE TABLE IF NOT EXISTS crm_segment_members (
  segment_id uuid NOT NULL REFERENCES crm_segments(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (segment_id,customer_id)
);

CREATE TABLE IF NOT EXISTS crm_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assigned_to uuid REFERENCES users(id),
  outcome text,
  reminder_at timestamptz,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','completed','cancelled')),
  internal_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reward_cashback_wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  available_minor bigint NOT NULL DEFAULT 0 CHECK (available_minor >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reward_cashback_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id uuid NOT NULL REFERENCES reward_cashback_wallets(id) ON DELETE CASCADE,
  tenant_id uuid REFERENCES tenants(id),
  source_type text NOT NULL,
  source_reference text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('earn','redeem','reverse','expire','adjust')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  expires_at timestamptz,
  idempotency_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_type,source_reference,kind,idempotency_key)
);

CREATE TABLE IF NOT EXISTS loyalty_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  points bigint NOT NULL DEFAULT 0 CHECK (points >= 0),
  tier text NOT NULL DEFAULT 'basic',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS loyalty_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES loyalty_accounts(id) ON DELETE CASCADE,
  tenant_id uuid REFERENCES tenants(id),
  source_type text NOT NULL,
  source_reference text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('earn','redeem','reverse','expire','adjust')),
  points bigint NOT NULL CHECK (points > 0),
  expires_at timestamptz,
  idempotency_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_type,source_reference,kind,idempotency_key)
);

CREATE TABLE IF NOT EXISTS crm_coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  discount_type text NOT NULL CHECK (discount_type IN ('percent','fixed')),
  discount_value bigint NOT NULL CHECK (discount_value > 0),
  max_discount_minor bigint,
  minimum_order_minor bigint NOT NULL DEFAULT 0,
  starts_at timestamptz,
  expires_at timestamptz,
  usage_limit integer,
  per_customer_limit integer,
  eligibility jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','expired')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm_coupon_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id uuid NOT NULL REFERENCES crm_coupons(id),
  customer_id uuid NOT NULL REFERENCES users(id),
  source_type text NOT NULL,
  source_reference text NOT NULL,
  discount_minor bigint NOT NULL CHECK (discount_minor >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (coupon_id,source_type,source_reference)
);

CREATE TABLE IF NOT EXISTS crm_support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id),
  customer_id uuid NOT NULL REFERENCES users(id),
  ticket_number text NOT NULL UNIQUE,
  category text NOT NULL,
  description text NOT NULL,
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  assigned_to uuid REFERENCES users(id),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','assigned','in_progress','waiting_for_customer','resolved','closed','reopened')),
  resolution text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE TABLE IF NOT EXISTS crm_support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES crm_support_tickets(id) ON DELETE CASCADE,
  author_id uuid REFERENCES users(id),
  message text NOT NULL,
  internal_only boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES users(id),
  tenant_id uuid REFERENCES tenants(id),
  target_type text NOT NULL,
  target_id uuid,
  source_type text NOT NULL,
  source_reference text NOT NULL,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  feedback text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','reported')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (customer_id,source_type,source_reference,target_type,target_id)
);

CREATE TABLE IF NOT EXISTS crm_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id),
  name text NOT NULL,
  description text,
  segment_id uuid REFERENCES crm_segments(id),
  coupon_id uuid REFERENCES crm_coupons(id),
  starts_at timestamptz,
  ends_at timestamptz,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','scheduled','active','paused','completed','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now()
);
