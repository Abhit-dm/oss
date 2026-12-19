CREATE TABLE IF NOT EXISTS platform_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES users(id),
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text,
  previous_value jsonb,
  new_value jsonb,
  reason text,
  trace_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS platform_incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  severity text NOT NULL CHECK (severity IN ('info','warning','critical')),
  source text NOT NULL,
  title text NOT NULL,
  detail text,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS platform_audit_actor_created_idx ON platform_audit_logs(actor_id,created_at);
CREATE INDEX IF NOT EXISTS platform_incidents_open_idx ON platform_incidents(resolved_at,created_at);
