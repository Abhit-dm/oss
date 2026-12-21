-- "Other" also exists for services; owners describe the business in category_note and OSS sorts it later.
INSERT INTO business_categories (code,name,business_kind,sort_order) VALUES
 ('service_other','Other (services)','service',905)
ON CONFLICT (code) DO NOTHING;

-- The ₹999 plan is monthly for every business type, with a 7-day grace period after expiry.
UPDATE subscription_plans
   SET billing_cycle = 'monthly', duration_days = 30, grace_period_days = 7, renewal_policy = 'manual_cash'
 WHERE amount_minor = 99900 AND duration_days IS NULL;
