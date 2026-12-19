-- Password sign-in for accounts. Hashes are scrypt strings produced by server/password.ts.
-- NULL means the account has no password yet and can only sign in through OTP (when OTP is enabled).
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_set_at timestamptz;
