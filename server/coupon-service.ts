import type { Database } from "./database.js";
import { BusinessError } from "./business-service.js";

type CouponRow = {
  id: string;
  tenant_id: string | null;
  discount_type: string;
  discount_value: string | number;
  max_discount_minor: string | number | null;
  minimum_order_minor: string | number;
  starts_at: string | null;
  expires_at: string | null;
  usage_limit: number | null;
  per_customer_limit: number | null;
  status: string;
};

/**
 * Returns the discount in paise that a coupon gives on this order, or throws the reason it cannot be used.
 * A coupon with a tenant only works at shops run by that tenant; a coupon without one works everywhere.
 */
export async function couponDiscountFor(
  database: Database,
  input: { code: string; businessId: string; customerId: string; subtotalMinor: number },
): Promise<number> {
  const owner = await database.query<{ tenant_id: string | null }>(
    `SELECT ura.tenant_id FROM businesses b
     JOIN user_role_assignments ura ON ura.user_id = b.owner_user_id AND ura.revoked_at IS NULL
     JOIN roles r ON r.id = ura.role_id AND r.role_key = 'business_owner'
     WHERE b.id = $1 LIMIT 1`,
    [input.businessId],
  );
  const shopTenant = owner.rows[0]?.tenant_id ?? null;

  const found = await database.query<CouponRow>(
    `SELECT id, tenant_id, discount_type, discount_value, max_discount_minor, minimum_order_minor, starts_at, expires_at,
            usage_limit, per_customer_limit, status
     FROM crm_coupons WHERE code = $1`,
    [input.code],
  );
  if (!found.rowCount) throw new BusinessError("COUPON_NOT_FOUND", 404, "That coupon code was not found.");
  const coupon = found.rows[0]!;

  if (coupon.status !== "active") throw new BusinessError("COUPON_UNAVAILABLE", 409, "This coupon is not active.");
  if (coupon.tenant_id && coupon.tenant_id !== shopTenant) {
    throw new BusinessError("COUPON_NOT_APPLICABLE", 422, "This coupon cannot be used at this shop.");
  }
  if (coupon.starts_at && new Date(coupon.starts_at) > new Date()) throw new BusinessError("COUPON_NOT_STARTED", 409, "This coupon is not active yet.");
  if (coupon.expires_at && new Date(coupon.expires_at) <= new Date()) throw new BusinessError("COUPON_EXPIRED", 409, "This coupon has expired.");
  if (input.subtotalMinor < Number(coupon.minimum_order_minor)) {
    throw new BusinessError("MINIMUM_ORDER_NOT_MET", 422, "Your order is below the minimum for this coupon.");
  }

  if (coupon.usage_limit !== null) {
    const used = await database.query<{ n: number }>("SELECT COUNT(*)::int AS n FROM crm_coupon_redemptions WHERE coupon_id = $1", [coupon.id]);
    if (used.rows[0]!.n >= coupon.usage_limit) throw new BusinessError("COUPON_USAGE_LIMIT", 409, "This coupon has been used up.");
  }
  if (coupon.per_customer_limit !== null) {
    const mine = await database.query<{ n: number }>(
      "SELECT COUNT(*)::int AS n FROM crm_coupon_redemptions WHERE coupon_id = $1 AND customer_id = $2",
      [coupon.id, input.customerId],
    );
    if (mine.rows[0]!.n >= coupon.per_customer_limit) throw new BusinessError("COUPON_CUSTOMER_LIMIT", 409, "You have already used this coupon.");
  }

  // One use per customer per calendar day (IST). The use counts even if the order is later cancelled.
  const usedToday = await database.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM crm_coupon_redemptions
     WHERE coupon_id = $1 AND customer_id = $2
       AND (created_at AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date`,
    [coupon.id, input.customerId],
  );
  if (usedToday.rows[0]!.n > 0) throw new BusinessError("COUPON_USED_TODAY", 409, "You have already used this coupon today.");

  const value = Number(coupon.discount_value);
  let discount = coupon.discount_type === "percent"
    ? Math.floor((input.subtotalMinor * value) / 100)
    : value;
  if (coupon.max_discount_minor !== null) discount = Math.min(discount, Number(coupon.max_discount_minor));
  return Math.max(0, Math.min(discount, input.subtotalMinor));
}

/** Splits an order-level discount across its lines in proportion to each line's value. The rounding remainder goes to the last line. */
export function allocateDiscount(lineSubtotals: number[], discountMinor: number): number[] {
  const total = lineSubtotals.reduce((sum, value) => sum + value, 0);
  if (total <= 0 || discountMinor <= 0) return lineSubtotals.map(() => 0);
  const shares = lineSubtotals.map((value) => Math.floor((discountMinor * value) / total));
  const remainder = discountMinor - shares.reduce((sum, share) => sum + share, 0);
  if (shares.length) shares[shares.length - 1] = shares[shares.length - 1]! + remainder;
  return shares;
}
