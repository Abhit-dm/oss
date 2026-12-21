-- Each monthly delivery is assigned to one named delivery boy. Their payout is recorded against this user.
ALTER TABLE monthly_order_deliveries ADD COLUMN IF NOT EXISTS assigned_delivery_user_id uuid REFERENCES users(id);
