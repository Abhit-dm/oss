import type { QueryExecutor } from "./database.js";
import type { PublicUser } from "./auth-types.js";

export type BusinessRole = "owner" | "staff";

/**
 * The part a user plays in one business: its owner, one of its active staff, or nothing.
 * Staff are matched by their account or, before they first sign in, by phone number.
 */
export async function businessRoleFor(executor: QueryExecutor, user: PublicUser, businessId: string): Promise<BusinessRole | null> {
  const owner = await executor.query<{ owner_user_id: string }>("SELECT owner_user_id FROM businesses WHERE id = $1", [businessId]);
  if (!owner.rowCount) return null;
  if (String(owner.rows[0]!.owner_user_id) === String(user.id)) return "owner";
  const staff = await executor.query(
    `SELECT 1 FROM business_staff
     WHERE business_id = $1 AND status = 'active' AND (user_id = $2 OR phone_e164 = $3)
     LIMIT 1`,
    [businessId, user.id, user.phone],
  );
  return staff.rowCount ? "staff" : null;
}
