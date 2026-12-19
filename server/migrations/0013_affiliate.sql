CREATE TABLE IF NOT EXISTS affiliates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  affiliate_code text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending_verification' CHECK (status IN ('pending_verification','pending_approval','active','suspended','rejected','blocked')),
  address text,
  profile_image_path text,
  referral_source text,
  encrypted_bank_details text,
  bank_last_four text,
  ifsc text,
  pan text,
  terms_accepted_at timestamptz,
  approved_by uuid REFERENCES users(id),
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS affiliate_referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_id uuid NOT NULL REFERENCES affiliates(id),
  referred_user_id uuid REFERENCES users(id),
  referred_business_id uuid REFERENCES businesses(id),
  referral_type text NOT NULL CHECK (referral_type IN ('customer','business','vendor','subscription')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','registered','verified','qualifying','eligible','approved','rejected','paid','reversed')),
  source text,
  captured_at timestamptz NOT NULL DEFAULT now(),
  qualifying_reference text,
  UNIQUE (affiliate_id,referred_user_id,referral_type),
  UNIQUE (affiliate_id,referred_business_id,referral_type)
);

CREATE TABLE IF NOT EXISTS affiliate_clicks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_id uuid NOT NULL REFERENCES affiliates(id),
  campaign_id uuid,
  source text,
  ip_hash text,
  clicked_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS affiliate_commission_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  commission_type text NOT NULL CHECK (commission_type IN ('fixed','percentage')),
  commission_value bigint NOT NULL CHECK (commission_value >= 0),
  category_code text,
  subscription_plan_id uuid,
  campaign_id uuid,
  minimum_amount_minor bigint NOT NULL DEFAULT 0,
  maximum_amount_minor bigint,
  active boolean NOT NULL DEFAULT true,
  starts_at timestamptz,
  ends_at timestamptz,
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS affiliate_commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_id uuid NOT NULL REFERENCES affiliates(id),
  referral_id uuid NOT NULL REFERENCES affiliate_referrals(id),
  rule_id uuid REFERENCES affiliate_commission_rules(id),
  source_type text NOT NULL,
  source_reference text NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','eligible','under_review','approved','payable','paid','reversed','rejected')),
  rule_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  approval_reason text,
  payout_reference text,
  reversed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  UNIQUE (affiliate_id,source_type,source_reference)
);

CREATE TABLE IF NOT EXISTS affiliate_commission_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_id uuid NOT NULL REFERENCES affiliates(id),
  commission_id uuid REFERENCES affiliate_commissions(id),
  payout_id uuid,
  kind text NOT NULL CHECK (kind IN ('earned','pending','approved','payable','paid','reversed','adjustment')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  debit_or_credit text NOT NULL CHECK (debit_or_credit IN ('debit','credit')),
  description text,
  idempotency_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS affiliate_payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_id uuid NOT NULL REFERENCES affiliates(id),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','under_review','approved','processing','paid','failed','rejected','cancelled')),
  minimum_check_minor bigint NOT NULL,
  provider text,
  provider_reference text,
  rejection_reason text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  UNIQUE (affiliate_id,provider_reference)
);

CREATE TABLE IF NOT EXISTS affiliate_payout_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payout_id uuid NOT NULL REFERENCES affiliate_payouts(id) ON DELETE CASCADE,
  affiliate_id uuid NOT NULL REFERENCES affiliates(id),
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS affiliate_fraud_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_id uuid NOT NULL REFERENCES affiliates(id),
  referral_id uuid REFERENCES affiliate_referrals(id),
  flag_type text NOT NULL,
  status text NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review','cleared','confirmed_abuse','rejected_referral','account_restricted')),
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  reviewed_by uuid REFERENCES users(id),
  reviewed_at timestamptz,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS affiliate_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text,
  starts_at timestamptz,
  ends_at timestamptz,
  rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  campaign_budget_minor bigint,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','paused','completed','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now()
);
