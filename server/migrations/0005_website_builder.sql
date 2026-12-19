CREATE TABLE IF NOT EXISTS website_templates (
  id text PRIMARY KEY,
  name text NOT NULL,
  category text NOT NULL,
  description text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  schema_version integer NOT NULL DEFAULT 1
);

INSERT INTO website_templates (id,name,category,description) VALUES
 ('fashion','Atelier Fashion','Fashion and Clothing','Editorial premium fashion storefront'),
 ('grocery','Fresh Market','Grocery and Supermarket','Bright fresh-grocery marketplace'),
 ('electronics','TechGrid','Electronics','Modern technology product storefront'),
 ('jewellery','Vela Jewel','Jewellery','Luxury jewellery showcase'),
 ('restaurant','Saffron Table','Restaurant and Food','Photographic restaurant and menu experience'),
 ('beauty','Bloom Spa','Beauty and Spa','Premium beauty service and booking layout'),
 ('healthcare','CarePoint','Healthcare and Clinic','Clear trustworthy clinic website'),
 ('events','Luma Stories','Events and Photography','Visual event portfolio'),
 ('home-services','HomeHero','Home Services','Professional local service marketplace'),
 ('professional','Northstar Business','Professional Services','Modern professional services website')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS websites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL UNIQUE REFERENCES businesses(id) ON DELETE CASCADE,
  template_id text NOT NULL REFERENCES website_templates(id),
  draft_configuration jsonb NOT NULL DEFAULT '{}'::jsonb,
  published_configuration jsonb,
  draft_version integer NOT NULL DEFAULT 1,
  published_version integer,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','suspended','error')),
  last_saved_at timestamptz,
  last_published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS website_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  website_id uuid NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
  title text NOT NULL,
  slug text NOT NULL,
  content jsonb NOT NULL DEFAULT '{}'::jsonb,
  published boolean NOT NULL DEFAULT false,
  seo_title text,
  meta_description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (website_id,slug)
);

CREATE TABLE IF NOT EXISTS website_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  website_id uuid NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
  kind text NOT NULL,
  original_name text NOT NULL,
  storage_path text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS website_publication_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  website_id uuid NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
  version integer NOT NULL,
  configuration jsonb NOT NULL,
  published_by uuid REFERENCES users(id),
  published_at timestamptz NOT NULL DEFAULT now()
);
