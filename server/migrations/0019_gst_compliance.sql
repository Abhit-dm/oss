CREATE TABLE IF NOT EXISTS gst_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL UNIQUE REFERENCES businesses(id) ON DELETE CASCADE,
  legal_name text NOT NULL,
  trade_name text,
  gstin text,
  pan text,
  constitution text,
  registration_type text,
  registration_status text NOT NULL DEFAULT 'unverified' CHECK (registration_status IN ('unverified','verified','suspended','cancelled')),
  registration_date date,
  state_name text,
  state_code text,
  billing_address text,
  place_of_business text,
  verification_status text NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending','verified','failed','not_configured')),
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS gst_profiles_gstin_unique ON gst_profiles(gstin) WHERE gstin IS NOT NULL;

CREATE TABLE IF NOT EXISTS gst_tax_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid REFERENCES businesses(id) ON DELETE CASCADE,
  code text NOT NULL,
  hsn_sac text,
  classification text NOT NULL CHECK (classification IN ('taxable','exempt','zero_rated','nil_rated')),
  gst_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (gst_percent >= 0),
  cess_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (cess_percent >= 0),
  pricing_mode text NOT NULL DEFAULT 'exclusive' CHECK (pricing_mode IN ('exclusive','inclusive')),
  effective_from date NOT NULL,
  effective_to date,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id,code,effective_from)
);

CREATE TABLE IF NOT EXISTS gst_calculation_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id),
  source_type text NOT NULL,
  source_reference text NOT NULL,
  place_of_supply text,
  supplier_state_code text,
  customer_state_code text,
  pricing_mode text NOT NULL,
  taxable_minor bigint NOT NULL,
  cgst_minor bigint NOT NULL DEFAULT 0,
  sgst_minor bigint NOT NULL DEFAULT 0,
  igst_minor bigint NOT NULL DEFAULT 0,
  cess_minor bigint NOT NULL DEFAULT 0,
  total_tax_minor bigint NOT NULL DEFAULT 0,
  rule_snapshot jsonb NOT NULL,
  calculated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id,source_type,source_reference)
);

CREATE TABLE IF NOT EXISTS gst_transaction_register (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id),
  invoice_id uuid,
  invoice_number text NOT NULL,
  transaction_type text NOT NULL CHECK (transaction_type IN ('invoice','credit_note','debit_note','refund','subscription_invoice')),
  transaction_date date NOT NULL,
  customer_gstin text,
  hsn_sac text,
  taxable_value_minor bigint NOT NULL,
  cgst_minor bigint NOT NULL DEFAULT 0,
  sgst_minor bigint NOT NULL DEFAULT 0,
  igst_minor bigint NOT NULL DEFAULT 0,
  cess_minor bigint NOT NULL DEFAULT 0,
  payment_status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gst_return_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id),
  period_name text NOT NULL,
  return_type text NOT NULL,
  period_start date NOT NULL,
  period_end date NOT NULL,
  due_date date,
  filing_status text NOT NULL DEFAULT 'not_prepared' CHECK (filing_status IN ('not_prepared','prepared','under_review','ready','submitted','failed','not_applicable')),
  prepared_report jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id,return_type,period_name)
);

CREATE TABLE IF NOT EXISTS gst_external_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid REFERENCES businesses(id),
  provider text NOT NULL,
  integration_type text NOT NULL CHECK (integration_type IN ('gstin_verification','gsp','einvoice','ewaybill','filing')),
  status text NOT NULL DEFAULT 'not_configured' CHECK (status IN ('not_configured','configured','verified','failed','disabled')),
  environment text NOT NULL DEFAULT 'test',
  last_request_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gst_compliance_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id),
  return_type text NOT NULL,
  period_name text NOT NULL,
  due_date date NOT NULL,
  reminder_date date NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','notified','completed','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now()
);
