CREATE TABLE IF NOT EXISTS delivery_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  business_id uuid REFERENCES businesses(id),
  full_name text NOT NULL,
  phone text,
  email text,
  profile_photo_path text,
  address text,
  vehicle_type text,
  vehicle_registration text,
  licence_number text,
  emergency_contact text,
  verification_status text NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending','under_review','verified','rejected','suspended')),
  availability_status text NOT NULL DEFAULT 'offline' CHECK (availability_status IN ('offline','online','busy')),
  approval_status text NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending','approved','rejected','suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS delivery_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_profile_id uuid NOT NULL REFERENCES delivery_profiles(id) ON DELETE CASCADE,
  document_type text NOT NULL,
  storage_path text NOT NULL,
  mime_type text NOT NULL,
  review_status text NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending','approved','rejected','reupload_required')),
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS delivery_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id),
  order_id uuid,
  delivery_profile_id uuid REFERENCES delivery_profiles(id),
  status text NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned','accepted','reaching_pickup','arrived_pickup','picked_up','on_the_way','reaching_customer','delivered','failed','cancelled','returned')),
  pickup_address text,
  delivery_address text,
  cod_amount_minor bigint NOT NULL DEFAULT 0,
  assignment_expires_at timestamptz,
  accepted_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS delivery_assignment_active_profile_idx
  ON delivery_assignments(order_id) WHERE status NOT IN ('delivered','failed','cancelled','returned');

CREATE TABLE IF NOT EXISTS delivery_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES delivery_assignments(id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  changed_by uuid REFERENCES users(id),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS delivery_location_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES delivery_assignments(id) ON DELETE CASCADE,
  delivery_profile_id uuid NOT NULL REFERENCES delivery_profiles(id),
  latitude numeric NOT NULL,
  longitude numeric NOT NULL,
  accuracy_m numeric,
  captured_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS delivery_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES delivery_assignments(id) ON DELETE CASCADE,
  verification_type text NOT NULL CHECK (verification_type IN ('pickup_qr','pickup_otp','delivery_otp','recipient','proof_photo','signature')),
  verification_value_hash text,
  proof_path text,
  verified_by uuid REFERENCES users(id),
  verified_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS delivery_cod_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES delivery_assignments(id) ON DELETE CASCADE,
  expected_minor bigint NOT NULL,
  collected_minor bigint NOT NULL CHECK (collected_minor >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','collected','reconciled','disputed')),
  collection_reference text,
  reconciled_by uuid REFERENCES users(id),
  reconciled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS delivery_earnings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_profile_id uuid NOT NULL REFERENCES delivery_profiles(id),
  assignment_id uuid REFERENCES delivery_assignments(id),
  amount_minor bigint NOT NULL,
  kind text NOT NULL CHECK (kind IN ('base','incentive','bonus','deduction','payout')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','paid','reversed')),
  payout_reference text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS delivery_assignments_profile_status_idx ON delivery_assignments(delivery_profile_id,status);
