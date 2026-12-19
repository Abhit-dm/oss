CREATE TABLE IF NOT EXISTS hotels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL UNIQUE REFERENCES businesses(id) ON DELETE CASCADE,
  name text NOT NULL,
  property_type text NOT NULL,
  description text,
  address text,
  city text,
  state text,
  country text,
  postal_code text,
  latitude numeric,
  longitude numeric,
  check_in_time time,
  check_out_time time,
  facilities jsonb NOT NULL DEFAULT '[]'::jsonb,
  house_rules text,
  cancellation_policy text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','under_review','approved','rejected','suspended','active')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hotel_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id uuid NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'gallery',
  storage_path text NOT NULL,
  caption text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hotel_room_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id uuid NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  capacity_adults integer NOT NULL DEFAULT 2 CHECK (capacity_adults > 0),
  capacity_children integer NOT NULL DEFAULT 0 CHECK (capacity_children >= 0),
  bed_type text,
  amenities jsonb NOT NULL DEFAULT '[]'::jsonb,
  total_rooms integer NOT NULL CHECK (total_rooms >= 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hotel_id,name)
);

CREATE TABLE IF NOT EXISTS hotel_room_inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_type_id uuid NOT NULL REFERENCES hotel_room_types(id) ON DELETE CASCADE,
  stay_date date NOT NULL,
  total_rooms integer NOT NULL CHECK (total_rooms >= 0),
  blocked_rooms integer NOT NULL DEFAULT 0 CHECK (blocked_rooms >= 0),
  held_rooms integer NOT NULL DEFAULT 0 CHECK (held_rooms >= 0),
  confirmed_rooms integer NOT NULL DEFAULT 0 CHECK (confirmed_rooms >= 0),
  UNIQUE (room_type_id,stay_date),
  CHECK (blocked_rooms + held_rooms + confirmed_rooms <= total_rooms)
);

CREATE TABLE IF NOT EXISTS hotel_room_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_type_id uuid NOT NULL REFERENCES hotel_room_types(id) ON DELETE CASCADE,
  stay_date date NOT NULL,
  base_price_minor bigint NOT NULL CHECK (base_price_minor >= 0),
  extra_adult_minor bigint NOT NULL DEFAULT 0,
  extra_child_minor bigint NOT NULL DEFAULT 0,
  meal_plan text NOT NULL DEFAULT 'room_only',
  meal_price_minor bigint NOT NULL DEFAULT 0,
  UNIQUE (room_type_id,stay_date,meal_plan)
);

CREATE TABLE IF NOT EXISTS hotel_room_holds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_type_id uuid NOT NULL REFERENCES hotel_room_types(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES users(id),
  hold_token text NOT NULL UNIQUE,
  check_in date NOT NULL,
  check_out date NOT NULL,
  rooms integer NOT NULL CHECK (rooms > 0),
  expires_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'held' CHECK (status IN ('held','converted','released','expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (check_out > check_in)
);

CREATE TABLE IF NOT EXISTS hotel_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id uuid NOT NULL REFERENCES hotels(id),
  room_type_id uuid NOT NULL REFERENCES hotel_room_types(id),
  customer_id uuid NOT NULL REFERENCES users(id),
  reservation_number text NOT NULL UNIQUE,
  check_in date NOT NULL,
  check_out date NOT NULL,
  adults integer NOT NULL CHECK (adults > 0),
  children integer NOT NULL DEFAULT 0 CHECK (children >= 0),
  rooms integer NOT NULL CHECK (rooms > 0),
  meal_plan text NOT NULL DEFAULT 'room_only',
  subtotal_minor bigint NOT NULL DEFAULT 0,
  tax_minor bigint NOT NULL DEFAULT 0,
  payable_minor bigint NOT NULL DEFAULT 0,
  payment_status text NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending','paid','failed','refunded')),
  status text NOT NULL DEFAULT 'pending_confirmation' CHECK (status IN ('draft','pending_confirmation','awaiting_payment','confirmed','checked_in','checked_out','cancellation_requested','cancelled','no_show','refund_pending','refunded')),
  primary_guest_name text,
  special_requests text,
  actual_check_in timestamptz,
  actual_check_out timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (check_out > check_in)
);

CREATE TABLE IF NOT EXISTS hotel_reservation_nights (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL REFERENCES hotel_reservations(id) ON DELETE CASCADE,
  stay_date date NOT NULL,
  room_count integer NOT NULL CHECK (room_count > 0),
  base_price_minor bigint NOT NULL,
  meal_price_minor bigint NOT NULL DEFAULT 0,
  UNIQUE (reservation_id,stay_date)
);

CREATE TABLE IF NOT EXISTS hotel_reservation_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL REFERENCES hotel_reservations(id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  changed_by uuid REFERENCES users(id),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
