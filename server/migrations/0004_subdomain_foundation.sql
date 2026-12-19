CREATE TABLE IF NOT EXISTS website_domains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  hostname text NOT NULL UNIQUE,
  subdomain text NOT NULL,
  status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','dns_pending','provisioning','active','failed','suspended')),
  dns_verified_at timestamptz,
  tls_status text NOT NULL DEFAULT 'pending' CHECK (tls_status IN ('pending','provisioning','active','failed')),
  tls_verified_at timestamptz,
  provisioning_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id)
);

CREATE INDEX IF NOT EXISTS website_domains_status_idx ON website_domains(status, hostname);
