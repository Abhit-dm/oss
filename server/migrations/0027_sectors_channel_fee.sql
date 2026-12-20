-- Sectors added to registration: 15 major sectors plus "Other" (the owner describes it in category_note; OSS sorts it later).
-- business_kind for each sector is a working assumption: products are sold with a cart, services are booked.
INSERT INTO business_categories (code,name,business_kind,sort_order) VALUES
 ('product_restaurants','Restaurants & Food','product',130),
 ('product_bakery','Bakery & Sweets','product',140),
 ('product_pharmacy','Pharmacy & Medical Shops','product',150),
 ('product_hardware','Hardware & Building Materials','product',160),
 ('product_automobile_parts','Automobiles & Spare Parts','product',170),
 ('product_stationery','Stationery & Books','product',180),
 ('product_pet_care','Pet Care','product',190),
 ('product_printing','Printing & Packaging','product',200),
 ('product_agriculture','Agriculture & Seeds','product',210),
 ('service_salon','Salon for Men & Women','service',220),
 ('service_tuition','Tuition & Education','service',230),
 ('service_gym','Gym & Fitness','service',240),
 ('service_photography','Photography & Studio','service',250),
 ('service_cleaning','Cleaning Services','service',260),
 ('service_travel','Travel & Transport','service',270),
 ('product_other','Other','product',900)
ON CONFLICT (code) DO NOTHING;

ALTER TABLE businesses ADD COLUMN IF NOT EXISTS category_note text;

-- Orders placed on the OSS platform carry a 3% platform fee (paid by the business owner, never shown to customers).
-- Orders placed on a business's own subdomain carry no platform fee.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'oss' CHECK (channel IN ('oss','subdomain'));
ALTER TABLE orders ADD COLUMN IF NOT EXISTS platform_fee_minor bigint NOT NULL DEFAULT 0;
