CREATE TABLE IF NOT EXISTS bus_operators (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL UNIQUE REFERENCES businesses(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','under_review','approved','rejected','suspended','active')),
  operator_name text NOT NULL,
  logo_path text,
  contact_phone text,
  contact_email text,
  address text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS buses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id uuid NOT NULL REFERENCES bus_operators(id) ON DELETE CASCADE,
  registration_number text NOT NULL,
  display_name text NOT NULL,
  bus_type text NOT NULL,
  capacity integer NOT NULL CHECK (capacity > 0),
  amenities jsonb NOT NULL DEFAULT '[]'::jsonb,
  seat_layout jsonb NOT NULL DEFAULT '{}'::jsonb,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (operator_id,registration_number)
);

CREATE TABLE IF NOT EXISTS bus_seats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id uuid NOT NULL REFERENCES buses(id) ON DELETE CASCADE,
  seat_code text NOT NULL,
  seat_type text NOT NULL DEFAULT 'seater',
  berth text,
  row_number integer,
  column_number integer,
  available boolean NOT NULL DEFAULT true,
  fare_minor bigint NOT NULL DEFAULT 0,
  UNIQUE (bus_id,seat_code)
);

CREATE TABLE IF NOT EXISTS bus_routes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id uuid NOT NULL REFERENCES bus_operators(id) ON DELETE CASCADE,
  name text NOT NULL,
  origin text NOT NULL,
  destination text NOT NULL,
  distance_km numeric,
  duration_minutes integer,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (operator_id,name)
);

CREATE TABLE IF NOT EXISTS bus_route_stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id uuid NOT NULL REFERENCES bus_routes(id) ON DELETE CASCADE,
  name text NOT NULL,
  stop_type text NOT NULL DEFAULT 'stop' CHECK (stop_type IN ('origin','boarding','drop','stop','destination')),
  sequence_number integer NOT NULL CHECK (sequence_number >= 1),
  offset_minutes integer NOT NULL DEFAULT 0,
  instructions text,
  UNIQUE (route_id,sequence_number)
);

CREATE TABLE IF NOT EXISTS bus_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id uuid NOT NULL REFERENCES bus_operators(id) ON DELETE CASCADE,
  route_id uuid NOT NULL REFERENCES bus_routes(id),
  bus_id uuid NOT NULL REFERENCES buses(id),
  departure_at timestamptz NOT NULL,
  arrival_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','cancelled','completed')),
  recurring_rule text,
  booking_opens_at timestamptz,
  booking_closes_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (arrival_at > departure_at)
);

CREATE INDEX IF NOT EXISTS bus_schedules_search_idx ON bus_schedules(status,departure_at,arrival_at);

CREATE TABLE IF NOT EXISTS seat_holds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id uuid NOT NULL REFERENCES bus_schedules(id) ON DELETE CASCADE,
  seat_id uuid NOT NULL REFERENCES bus_seats(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES users(id),
  hold_token text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'held' CHECK (status IN ('held','converted','released','expired')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS seat_hold_active_unique
  ON seat_holds(schedule_id,seat_id) WHERE status='held';

CREATE TABLE IF NOT EXISTS bus_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id uuid NOT NULL REFERENCES bus_schedules(id),
  customer_id uuid NOT NULL REFERENCES users(id),
  operator_id uuid NOT NULL REFERENCES bus_operators(id),
  booking_number text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','cancelled','refunded','expired')),
  payment_status text NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending','paid','failed','refunded')),
  subtotal_minor bigint NOT NULL DEFAULT 0,
  discount_minor bigint NOT NULL DEFAULT 0,
  payable_minor bigint NOT NULL DEFAULT 0,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bus_booking_seats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bus_bookings(id) ON DELETE CASCADE,
  seat_id uuid NOT NULL REFERENCES bus_seats(id),
  fare_minor bigint NOT NULL,
  UNIQUE (booking_id,seat_id)
);

CREATE TABLE IF NOT EXISTS bus_passengers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bus_bookings(id) ON DELETE CASCADE,
  seat_id uuid NOT NULL REFERENCES bus_seats(id),
  full_name text NOT NULL,
  age integer CHECK (age BETWEEN 1 AND 120),
  gender text,
  phone text,
  boarding_stop_id uuid REFERENCES bus_route_stops(id),
  dropping_stop_id uuid REFERENCES bus_route_stops(id)
);

CREATE TABLE IF NOT EXISTS bus_booking_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bus_bookings(id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  changed_by uuid REFERENCES users(id),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
