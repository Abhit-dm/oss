-- Product photos are stored in the database so they survive releases without a file store.
ALTER TABLE product_images ADD COLUMN IF NOT EXISTS content bytea;
ALTER TABLE product_images ADD COLUMN IF NOT EXISTS mime_type text;
