-- One monthly order, one payment, several scheduled deliveries. Payment is collected when the order is placed.
-- OSS pays the business and the delivery boy after each successful delivery (rows in oss_payouts).
CREATE TABLE IF NOT EXISTS monthly_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE,
  business_id uuid NOT NULL REFERENCES businesses(id),
  customer_id uuid NOT NULL REFERENCES users(id),
  delivery_address text NOT NULL,
  pin_code text NOT NULL,
  channel text NOT NULL DEFAULT 'oss' CHECK (channel IN ('oss','subdomain')),
  deliveries_count integer NOT NULL CHECK (deliveries_count BETWEEN 2 AND 60),
  per_delivery_subtotal_minor bigint NOT NULL,
  per_delivery_tax_minor bigint NOT NULL,
  per_delivery_fee_minor bigint NOT NULL,
  per_delivery_platform_fee_minor bigint NOT NULL DEFAULT 0,
  payable_minor bigint NOT NULL,
  payment_status text NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending','paid')),
  paid_at timestamptz,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS monthly_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  monthly_order_id uuid NOT NULL REFERENCES monthly_orders(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES products(id),
  variant_id uuid REFERENCES product_variants(id),
  product_name text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price_minor bigint NOT NULL,
  tax_percent numeric NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS monthly_order_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  monthly_order_id uuid NOT NULL REFERENCES monthly_orders(id) ON DELETE CASCADE,
  sequence integer NOT NULL,
  scheduled_date date NOT NULL,
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','delivered')),
  moved_count integer NOT NULL DEFAULT 0,
  delivered_at timestamptz,
  delivered_by uuid REFERENCES users(id),
  UNIQUE (monthly_order_id, sequence)
);

-- What OSS owes after a delivery. The business gets its sale plus tax less the platform fee; the delivery boy gets the delivery charge.
CREATE TABLE IF NOT EXISTS oss_payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payee_type text NOT NULL CHECK (payee_type IN ('business','delivery')),
  payee_business_id uuid REFERENCES businesses(id),
  payee_user_id uuid REFERENCES users(id),
  source_type text NOT NULL,
  source_id uuid NOT NULL,
  amount_minor bigint NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_type, source_id, payee_type)
);
