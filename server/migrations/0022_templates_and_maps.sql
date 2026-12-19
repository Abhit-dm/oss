-- Two prebuilt website templates (ecommerce and services). Other templates stay in the table but are not offered.
INSERT INTO website_templates (id, name, category, description, active) VALUES
  ('ecommerce-store', 'OSS Store', 'Ecommerce', 'Product storefront: hero banner, product grid with prices, shop and contact details', true),
  ('services-studio', 'OSS Services', 'Services', 'Service menu: service list with prices and durations, service area and contact details', true)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, category = EXCLUDED.category, description = EXCLUDED.description, active = true;

UPDATE website_templates SET active = false WHERE id NOT IN ('ecommerce-store', 'services-studio');

-- Coordinates for the free map (OpenStreetMap). Customers pin their delivery address; businesses have business_addresses.
ALTER TABLE customer_addresses ADD COLUMN IF NOT EXISTS latitude numeric CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90);
ALTER TABLE customer_addresses ADD COLUMN IF NOT EXISTS longitude numeric CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180);
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS latitude numeric CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90);
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS longitude numeric CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180);
