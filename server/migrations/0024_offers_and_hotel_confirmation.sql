-- Coupons applied at checkout, and the guest details a hotel hold needs to become a reservation.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS coupon_code text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount_minor bigint NOT NULL DEFAULT 0 CHECK (discount_minor >= 0);

ALTER TABLE hotel_room_holds ADD COLUMN IF NOT EXISTS adults integer NOT NULL DEFAULT 1 CHECK (adults > 0);
ALTER TABLE hotel_room_holds ADD COLUMN IF NOT EXISTS children integer NOT NULL DEFAULT 0 CHECK (children >= 0);
ALTER TABLE hotel_room_holds ADD COLUMN IF NOT EXISTS meal_plan text NOT NULL DEFAULT 'room_only';
