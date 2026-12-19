CREATE TABLE IF NOT EXISTS fleet_vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name text NOT NULL,
  registration_number text NOT NULL,
  category text NOT NULL,
  vehicle_type text,
  manufacturer text,
  model text,
  manufacturing_year integer,
  seating_capacity integer,
  load_capacity numeric,
  fuel_type text,
  ownership_type text,
  purchase_date date,
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available','assigned','on_trip','maintenance','unavailable','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id,registration_number)
);

CREATE TABLE IF NOT EXISTS fleet_vehicle_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES fleet_vehicles(id) ON DELETE CASCADE,
  document_type text NOT NULL,
  storage_path text NOT NULL,
  expires_at date,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','expired')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS fleet_drivers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  delivery_profile_id uuid REFERENCES delivery_profiles(id),
  user_id uuid REFERENCES users(id),
  full_name text NOT NULL,
  phone text,
  email text,
  licence_number text,
  licence_category text,
  licence_expiry date,
  identity_status text NOT NULL DEFAULT 'pending' CHECK (identity_status IN ('pending','verified','rejected','suspended')),
  employment_status text NOT NULL DEFAULT 'active' CHECK (employment_status IN ('active','inactive','suspended')),
  availability_status text NOT NULL DEFAULT 'available' CHECK (availability_status IN ('available','assigned','on_trip','offline','suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id,user_id)
);

CREATE TABLE IF NOT EXISTS fleet_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  vehicle_id uuid NOT NULL REFERENCES fleet_vehicles(id),
  driver_id uuid NOT NULL REFERENCES fleet_drivers(id),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS fleet_assignment_overlap_idx ON fleet_assignments(vehicle_id,driver_id,status,starts_at,ends_at);

CREATE TABLE IF NOT EXISTS fleet_trips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  vehicle_id uuid NOT NULL REFERENCES fleet_vehicles(id),
  driver_id uuid NOT NULL REFERENCES fleet_drivers(id),
  trip_category text NOT NULL,
  pickup_location text NOT NULL,
  destination_location text NOT NULL,
  scheduled_start timestamptz NOT NULL,
  expected_end timestamptz NOT NULL,
  actual_start timestamptz,
  actual_end timestamptz,
  estimated_distance_km numeric,
  actual_distance_km numeric,
  purpose text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','scheduled','assigned','accepted','started','in_progress','completed','cancelled','failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expected_end > scheduled_start)
);

CREATE TABLE IF NOT EXISTS fleet_trip_stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES fleet_trips(id) ON DELETE CASCADE,
  sequence_number integer NOT NULL CHECK (sequence_number >= 1),
  location text NOT NULL,
  scheduled_at timestamptz,
  UNIQUE (trip_id,sequence_number)
);

CREATE TABLE IF NOT EXISTS fleet_trip_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES fleet_trips(id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  changed_by uuid REFERENCES users(id),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS fleet_fuel_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  vehicle_id uuid NOT NULL REFERENCES fleet_vehicles(id),
  driver_id uuid REFERENCES fleet_drivers(id),
  trip_id uuid REFERENCES fleet_trips(id),
  fuel_type text,
  quantity numeric NOT NULL CHECK (quantity > 0),
  unit_price_minor bigint NOT NULL CHECK (unit_price_minor >= 0),
  total_minor bigint NOT NULL CHECK (total_minor >= 0),
  odometer_km numeric,
  station text,
  receipt_path text,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS fleet_maintenance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  vehicle_id uuid NOT NULL REFERENCES fleet_vehicles(id),
  category text NOT NULL,
  service_date date NOT NULL,
  next_service_date date,
  odometer_km numeric,
  service_provider text,
  parts_replaced text,
  total_cost_minor bigint NOT NULL CHECK (total_cost_minor >= 0),
  bill_path text,
  remarks text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS fleet_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  vehicle_id uuid REFERENCES fleet_vehicles(id),
  driver_id uuid REFERENCES fleet_drivers(id),
  trip_id uuid REFERENCES fleet_trips(id),
  category text NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  expense_date date NOT NULL,
  receipt_path text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','paid')),
  approved_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
