CREATE TABLE IF NOT EXISTS billing_tax_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  gst_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (gst_percent >= 0),
  tax_inclusive boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO billing_tax_categories (code,name,gst_percent,tax_inclusive) VALUES
('GST_0','Tax exempt / 0% GST',0,false),
('GST_5','5% GST',5,false),
('GST_12','12% GST',12,false),
('GST_18','18% GST',18,false),
('GST_28','28% GST',28,false)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS customer_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id),
  customer_id uuid REFERENCES users(id),
  source_type text NOT NULL,
  source_reference text NOT NULL,
  invoice_number text NOT NULL,
  invoice_date date NOT NULL DEFAULT current_date,
  due_date date,
  currency text NOT NULL DEFAULT 'INR',
  subtotal_minor bigint NOT NULL DEFAULT 0,
  discount_minor bigint NOT NULL DEFAULT 0,
  cashback_minor bigint NOT NULL DEFAULT 0,
  taxable_minor bigint NOT NULL DEFAULT 0,
  cgst_minor bigint NOT NULL DEFAULT 0,
  sgst_minor bigint NOT NULL DEFAULT 0,
  igst_minor bigint NOT NULL DEFAULT 0,
  additional_charges_minor bigint NOT NULL DEFAULT 0,
  grand_total_minor bigint NOT NULL,
  paid_minor bigint NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'unpaid' CHECK (status IN ('draft','unpaid','partially_paid','paid','cancelled','refunded','partially_refunded')),
  tax_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id,invoice_number),
  UNIQUE (business_id,source_type,source_reference)
);

CREATE TABLE IF NOT EXISTS customer_invoice_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES customer_invoices(id) ON DELETE CASCADE,
  description text NOT NULL,
  sku text,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price_minor bigint NOT NULL CHECK (unit_price_minor >= 0),
  discount_minor bigint NOT NULL DEFAULT 0,
  tax_category_id uuid REFERENCES billing_tax_categories(id),
  taxable_minor bigint NOT NULL,
  tax_percent numeric(5,2) NOT NULL DEFAULT 0,
  cgst_minor bigint NOT NULL DEFAULT 0,
  sgst_minor bigint NOT NULL DEFAULT 0,
  igst_minor bigint NOT NULL DEFAULT 0,
  line_total_minor bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS oss_subscription_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id),
  subscription_id uuid,
  invoice_number text NOT NULL UNIQUE,
  billing_cycle text,
  amount_minor bigint NOT NULL,
  tax_minor bigint NOT NULL DEFAULT 0,
  grand_total_minor bigint NOT NULL,
  currency text NOT NULL DEFAULT 'INR',
  status text NOT NULL DEFAULT 'unpaid' CHECK (status IN ('draft','unpaid','partially_paid','paid','cancelled','refunded','partially_refunded')),
  invoice_date date NOT NULL DEFAULT current_date,
  due_date date,
  tax_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS billing_payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_kind text NOT NULL CHECK (invoice_kind IN ('customer','subscription')),
  invoice_id uuid NOT NULL,
  provider text NOT NULL,
  provider_reference text,
  idempotency_key text NOT NULL UNIQUE,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL DEFAULT 'INR',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','paid','partially_paid','failed','cancelled','refunded','partially_refunded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS billing_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_kind text NOT NULL CHECK (invoice_kind IN ('customer','subscription')),
  invoice_id uuid NOT NULL,
  payment_id uuid REFERENCES billing_payment_transactions(id),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  reason text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','processed','failed','cancelled')),
  idempotency_key text NOT NULL UNIQUE,
  provider_reference text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS billing_credit_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_kind text NOT NULL CHECK (invoice_kind IN ('customer','subscription')),
  invoice_id uuid NOT NULL,
  credit_number text NOT NULL UNIQUE,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  reason text,
  tax_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS billing_debit_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_kind text NOT NULL CHECK (invoice_kind IN ('customer','subscription')),
  invoice_id uuid NOT NULL,
  debit_number text NOT NULL UNIQUE,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  reason text,
  tax_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS billing_commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id),
  source_type text NOT NULL,
  source_reference text NOT NULL,
  gross_minor bigint NOT NULL,
  commission_minor bigint NOT NULL,
  tax_minor bigint NOT NULL DEFAULT 0,
  vendor_payable_minor bigint NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','payable','paid','reversed')),
  idempotency_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id,source_type,source_reference)
);

CREATE TABLE IF NOT EXISTS billing_vendor_payables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id),
  commission_id uuid REFERENCES billing_commissions(id),
  amount_minor bigint NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','paid','cancelled')),
  payout_reference text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS billing_financial_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid REFERENCES businesses(id),
  customer_id uuid REFERENCES users(id),
  source_type text NOT NULL,
  source_reference text NOT NULL,
  debit_minor bigint NOT NULL DEFAULT 0,
  credit_minor bigint NOT NULL DEFAULT 0,
  account_class text NOT NULL,
  currency text NOT NULL DEFAULT 'INR',
  status text NOT NULL DEFAULT 'recorded',
  idempotency_key text NOT NULL UNIQUE,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS customer_invoices_business_status_idx ON customer_invoices(business_id,status,invoice_date);
CREATE INDEX IF NOT EXISTS subscription_invoices_business_status_idx ON oss_subscription_invoices(business_id,status,invoice_date);
