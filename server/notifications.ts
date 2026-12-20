import type { Express, NextFunction, Request, Response } from "express";
import type { Database, QueryExecutor } from "./database.js";
import type { PublicUser } from "./auth-types.js";
import { BusinessError } from "./business-service.js";

type RouteDependencies = {
  database: Database;
  authenticate: (request: Request) => Promise<PublicUser>;
};

export type NotificationInput = { kind: string; title: string; body?: string | null; link?: string | null; businessId?: string | null };

/** Writes the same in-app notification for each user. Runs inside the caller's transaction when given one. */
export async function notifyUsers(executor: QueryExecutor, userIds: string[], input: NotificationInput): Promise<void> {
  for (const userId of [...new Set(userIds)]) {
    await executor.query(
      "INSERT INTO notifications (user_id, business_id, kind, title, body, link) VALUES ($1, $2, $3, $4, $5, $6)",
      [userId, input.businessId ?? null, input.kind, input.title, input.body ?? null, input.link ?? null],
    );
  }
}

/** Tells the business owner. */
export async function notifyBusinessOwner(executor: QueryExecutor, businessId: string, input: NotificationInput): Promise<void> {
  const owner = await executor.query<{ owner_user_id: string }>("SELECT owner_user_id FROM businesses WHERE id = $1", [businessId]);
  if (owner.rowCount) await notifyUsers(executor, [String(owner.rows[0]!.owner_user_id)], { ...input, businessId });
}

export function registerNotificationRoutes(app: Express, { database, authenticate }: RouteDependencies): void {
  const handle = (run: (request: Request, response: Response, user: PublicUser) => Promise<void>) =>
    async (request: Request, response: Response, next: NextFunction) => {
      try {
        await run(request, response, await authenticate(request));
      } catch (error) {
        next(error);
      }
    };

  app.get("/api/v1/notifications", handle(async (_request, response, user) => {
    const items = await database.query(
      `SELECT id, kind, title, body, link, business_id, read_at, created_at
       FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [user.id],
    );
    const unread = await database.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND read_at IS NULL", [user.id],
    );
    response.json({ data: { items: items.rows, unread: unread.rows[0]?.count ?? 0 } });
  }));

  app.post("/api/v1/notifications/read-all", handle(async (_request, response, user) => {
    await database.query("UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL", [user.id]);
    response.status(204).end();
  }));

  app.post("/api/v1/notifications/:notificationId/read", handle(async (request, response, user) => {
    const id = String(request.params.notificationId);
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new BusinessError("VALIDATION_FAILED", 422, "A valid notification id is required.");
    await database.query("UPDATE notifications SET read_at = now() WHERE id = $1 AND user_id = $2 AND read_at IS NULL", [id, user.id]);
    response.status(204).end();
  }));
}
