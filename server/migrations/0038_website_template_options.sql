-- Three visual layouts for each business kind, each with its own accent colour, and an optional logo per website.
ALTER TABLE website_templates ADD COLUMN IF NOT EXISTS business_kind text CHECK (business_kind IN ('product', 'service'));
ALTER TABLE website_templates ADD COLUMN IF NOT EXISTS layout text NOT NULL DEFAULT 'grid';
ALTER TABLE website_templates ADD COLUMN IF NOT EXISTS accent text NOT NULL DEFAULT '#0e6b57';

INSERT INTO website_templates (id, name, category, description, active, business_kind, layout, accent) VALUES
  ('ecommerce-store', 'Classic Grid', 'Ecommerce', 'Product grid with prices and a clear shop layout. Good for general stores.', true, 'product', 'grid', '#0e6b57'),
  ('store-showcase', 'Showcase', 'Ecommerce', 'Large product photos and a bold hero. Good for food, fashion and gifts.', true, 'product', 'showcase', '#b45309'),
  ('store-minimal', 'Minimal List', 'Ecommerce', 'Compact product rows with thumbnails. Good for groceries and bulk items.', true, 'product', 'minimal', '#1f2937'),
  ('services-studio', 'Studio Menu', 'Services', 'Service cards with prices and durations. Good for salons and studios.', true, 'service', 'menu', '#0e6b57'),
  ('services-clinic', 'Clinic List', 'Services', 'Clean list of services with prices and durations. Good for clinics and tutors.', true, 'service', 'list', '#1d4ed8'),
  ('services-feature', 'Feature', 'Services', 'Highlights your first service, then the rest. Good for repair and home services.', true, 'service', 'feature', '#7c3aed')
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, category = EXCLUDED.category, description = EXCLUDED.description,
  active = true, business_kind = EXCLUDED.business_kind, layout = EXCLUDED.layout, accent = EXCLUDED.accent;

ALTER TABLE websites ADD COLUMN IF NOT EXISTS logo_content bytea;
ALTER TABLE websites ADD COLUMN IF NOT EXISTS logo_mime_type text;
