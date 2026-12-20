-- OSS commission owed by a business on a booking it confirmed. Services and hotels pay 1% by invoice.
CREATE TABLE IF NOT EXISTS commission_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  source_type text NOT NULL CHECK (source_type IN ('service_appointment','hotel_reservation')),
  source_id uuid NOT NULL,
  invoice_number text NOT NULL UNIQUE,
  base_minor bigint NOT NULL CHECK (base_minor >= 0),
  rate_percent numeric(5,2) NOT NULL,
  commission_minor bigint NOT NULL CHECK (commission_minor >= 0),
  status text NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid','paid')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_type, source_id)
);
