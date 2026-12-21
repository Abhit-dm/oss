-- Cash on delivery: a delivery boy collects the order amount at the door and hands it in to OSS.
-- Balance per delivery boy = collected - submitted. Monthly orders are paid up front and are not on this ledger.
CREATE TABLE IF NOT EXISTS cod_ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_user_id uuid NOT NULL REFERENCES users(id),
  kind text NOT NULL CHECK (kind IN ('collected','submitted')),
  order_id uuid REFERENCES orders(id),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  note text,
  recorded_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- An order's cash is counted once, even if the delivered status is sent twice.
CREATE UNIQUE INDEX IF NOT EXISTS cod_collected_once ON cod_ledger_entries (order_id) WHERE kind = 'collected';
CREATE INDEX IF NOT EXISTS cod_ledger_user ON cod_ledger_entries (delivery_user_id);
