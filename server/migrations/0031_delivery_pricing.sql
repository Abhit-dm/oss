-- Delivery zones: a group of pincodes with a base charge and a charge per km. Set by the OSS team.
CREATE TABLE IF NOT EXISTS delivery_zones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  pin_codes text[] NOT NULL DEFAULT '{}',
  base_minor bigint NOT NULL DEFAULT 0 CHECK (base_minor >= 0),
  per_km_minor bigint NOT NULL DEFAULT 0 CHECK (per_km_minor >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Changes to zone rates and time-limited surcharges. An OSS employee's change waits for super admin approval.
CREATE TABLE IF NOT EXISTS delivery_rate_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('zone_rate','surcharge')),
  zone_id uuid REFERENCES delivery_zones(id) ON DELETE CASCADE,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  requested_by uuid REFERENCES users(id),
  decided_by uuid REFERENCES users(id),
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_fee_minor bigint NOT NULL DEFAULT 0 CHECK (delivery_fee_minor >= 0);
