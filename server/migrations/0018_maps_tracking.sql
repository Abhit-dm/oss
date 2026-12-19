CREATE TABLE IF NOT EXISTS maps_provider_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  status text NOT NULL DEFAULT 'not_configured' CHECK (status IN ('not_configured','configured','disabled','error')),
  billing_status text NOT NULL DEFAULT 'unknown',
  configured_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider)
);

INSERT INTO maps_provider_config (provider,status) VALUES ('google_maps','not_configured') ON CONFLICT (provider) DO NOTHING;

CREATE TABLE IF NOT EXISTS location_tracking_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id),
  user_id uuid REFERENCES users(id),
  vehicle_id uuid REFERENCES fleet_vehicles(id),
  driver_profile_id uuid REFERENCES fleet_drivers(id),
  delivery_assignment_id uuid REFERENCES delivery_assignments(id),
  trip_id uuid REFERENCES fleet_trips(id),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','stopped','expired')),
  started_at timestamptz NOT NULL DEFAULT now(),
  stopped_at timestamptz,
  expires_at timestamptz
);

CREATE TABLE IF NOT EXISTS location_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tracking_session_id uuid NOT NULL REFERENCES location_tracking_sessions(id) ON DELETE CASCADE,
  tenant_id uuid REFERENCES tenants(id),
  latitude numeric NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude numeric NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  accuracy_m numeric CHECK (accuracy_m IS NULL OR accuracy_m >= 0),
  heading numeric,
  speed_mps numeric,
  captured_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL DEFAULT 'android',
  idempotency_key text NOT NULL UNIQUE
);

CREATE INDEX IF NOT EXISTS location_updates_session_time_idx ON location_updates(tracking_session_id,captured_at DESC);

CREATE TABLE IF NOT EXISTS geofences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  shape_type text NOT NULL CHECK (shape_type IN ('circle','polygon')),
  latitude numeric,
  longitude numeric,
  radius_m numeric,
  polygon jsonb,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (shape_type != 'circle' OR (latitude IS NOT NULL AND longitude IS NOT NULL AND radius_m IS NOT NULL AND radius_m > 0))
);

CREATE TABLE IF NOT EXISTS geofence_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  geofence_id uuid NOT NULL REFERENCES geofences(id) ON DELETE CASCADE,
  tracking_session_id uuid NOT NULL REFERENCES location_tracking_sessions(id),
  event_type text NOT NULL CHECK (event_type IN ('enter','exit')),
  latitude numeric NOT NULL,
  longitude numeric NOT NULL,
  occurred_at timestamptz NOT NULL,
  idempotency_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tracking_access_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tracking_session_id uuid NOT NULL REFERENCES location_tracking_sessions(id) ON DELETE CASCADE,
  audience_type text NOT NULL CHECK (audience_type IN ('customer','business','admin')),
  audience_user_id uuid REFERENCES users(id),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS route_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id),
  origin jsonb NOT NULL,
  destination jsonb NOT NULL,
  waypoints jsonb NOT NULL DEFAULT '[]'::jsonb,
  provider text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','calculated','failed','unsupported')),
  distance_m integer,
  duration_seconds integer,
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
