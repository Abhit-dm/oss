-- Settlement day: OSS transfers pending payouts to businesses and delivery boys, and records the bank reference.
ALTER TABLE oss_payouts ADD COLUMN IF NOT EXISTS settlement_reference text;
ALTER TABLE oss_payouts ADD COLUMN IF NOT EXISTS paid_at timestamptz;
CREATE INDEX IF NOT EXISTS oss_payouts_pending ON oss_payouts (status) WHERE status = 'pending';
