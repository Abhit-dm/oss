import type { QueryExecutor } from "./database.js";

/**
 * Marks lapsed hotel holds as expired and gives their rooms back to the inventory for every night they covered.
 * Without this, rooms held and then abandoned would stay blocked for good.
 */
export async function releaseExpiredHotelHolds(executor: QueryExecutor): Promise<void> {
  const expired = await executor.query<{ room_type_id: string; check_in: string; check_out: string; rooms: number }>(
    `UPDATE hotel_room_holds SET status = 'expired'
     WHERE status = 'held' AND expires_at <= now()
     RETURNING room_type_id, check_in::text AS check_in, check_out::text AS check_out, rooms`,
  );
  for (const hold of expired.rows) {
    await executor.query(
      `UPDATE hotel_room_inventory SET held_rooms = GREATEST(held_rooms - $3, 0)
       WHERE room_type_id = $1 AND stay_date >= $2::date AND stay_date < $4::date`,
      [hold.room_type_id, hold.check_in, hold.rooms, hold.check_out],
    );
  }
}
