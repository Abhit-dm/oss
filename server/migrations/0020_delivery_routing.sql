-- Delivery routing: businesses declare the pincodes they deliver to, orders are
-- grouped into one open route per business and pincode, and an approved delivery
-- partner claims a whole route so they can pick up and drop several orders on it.

CREATE TABLE IF NOT EXISTS business_delivery_pincodes (
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  pin_code text NOT NULL CHECK (pin_code ~ '^[0-9]{6}$'),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, pin_code)
);

CREATE TABLE IF NOT EXISTS delivery_routes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id),
  pin_code text NOT NULL CHECK (pin_code ~ '^[0-9]{6}$'),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'claimed', 'completed', 'cancelled')),
  delivery_profile_id uuid REFERENCES delivery_profiles(id),
  claimed_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS delivery_routes_open_idx
  ON delivery_routes (business_id, pin_code, status);
CREATE INDEX IF NOT EXISTS delivery_routes_agent_idx
  ON delivery_routes (delivery_profile_id, status);

ALTER TABLE delivery_assignments ADD COLUMN IF NOT EXISTS route_id uuid REFERENCES delivery_routes(id);
CREATE INDEX IF NOT EXISTS delivery_assignments_route_idx ON delivery_assignments (route_id);
