-- Bookings made on a business's own subdomain carry no 1% commission. OSS-platform bookings carry it.
ALTER TABLE service_appointments ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'oss' CHECK (channel IN ('oss','subdomain'));
ALTER TABLE hotel_reservations ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'oss' CHECK (channel IN ('oss','subdomain'));

-- Staff work inside one business. They see that business's orders only. The owner adds them by phone number.
CREATE TABLE IF NOT EXISTS business_staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  phone_e164 text NOT NULL,
  full_name text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','removed')),
  invited_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS business_staff_active_phone ON business_staff (business_id, phone_e164) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS business_staff_user ON business_staff (user_id) WHERE status = 'active';
