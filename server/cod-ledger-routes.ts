import type { Express, NextFunction, Request, Response } from "express";
import { z } from "zod";
import type { Database } from "./database.js";
import type { PublicUser } from "./auth-types.js";
import { AuthError } from "./auth-service.js";
import { BusinessError } from "./business-service.js";

type RouteDependencies = {
  database: Database;
  authenticate: (request: Request) => Promise<PublicUser>;
};

const submitInput = z.object({
  deliveryUserId: z.string().uuid(),
  amountMinor: z.number().int().positive(),
  note: z.string().trim().max(300).nullable().optional(),
}).strict();

const balanceSql = `COALESCE(SUM(CASE WHEN e.kind = 'collected' THEN e.amount_minor ELSE -e.amount_minor END), 0)`;

/**
 * Cash on delivery. Each delivered order adds to the delivery boy's balance; they hand the cash in at OSS,
 * and OSS finance records the amount. A submission can be part of the balance and cannot exceed it.
 */
export function registerCodLedgerRoutes(app: Express, { database, authenticate }: RouteDependencies): void {
  const handle = (run: (request: Request, user: PublicUser) => Promise<unknown>) =>
    async (request: Request, response: Response, next: NextFunction) => {
      try {
        const user = await authenticate(request);
        response.json({ data: await run(request, user) });
      } catch (error) {
        next(error);
      }
    };

  const isFinance = (user: PublicUser) => user.roles.some((role) => role.key === "super_admin" || role.key === "finance_admin");

  /** The signed-in delivery boy's balance and recent movements. */
  app.get("/api/v1/delivery/cod-balance", handle(async (_request, user) => {
    const balance = await database.query<{ balance_minor: string; collected_minor: string; submitted_minor: string }>(
      `SELECT ${balanceSql} AS balance_minor,
              COALESCE(SUM(CASE WHEN e.kind = 'collected' THEN e.amount_minor ELSE 0 END), 0) AS collected_minor,
              COALESCE(SUM(CASE WHEN e.kind = 'submitted' THEN e.amount_minor ELSE 0 END), 0) AS submitted_minor
       FROM cod_ledger_entries e WHERE e.delivery_user_id = $1`,
      [user.id],
    );
    const entries = await database.query(
      `SELECT e.kind, e.amount_minor, e.created_at, o.order_number
       FROM cod_ledger_entries e LEFT JOIN orders o ON o.id = e.order_id
       WHERE e.delivery_user_id = $1 ORDER BY e.created_at DESC LIMIT 50`,
      [user.id],
    );
    const totals = balance.rows[0]!;
    return {
      balanceMinor: Number(totals.balance_minor),
      collectedMinor: Number(totals.collected_minor),
      submittedMinor: Number(totals.submitted_minor),
      entries: entries.rows,
    };
  }));

  /** OSS finance: every delivery boy with a non-zero cash balance. */
  app.get("/api/v1/admin/cod-ledger", handle(async (_request, user) => {
    if (!isFinance(user)) throw new AuthError("ACCESS_DENIED", 403, "Finance access required.");
    const result = await database.query(
      `SELECT dp.user_id, dp.full_name, ${balanceSql} AS balance_minor
       FROM delivery_profiles dp LEFT JOIN cod_ledger_entries e ON e.delivery_user_id = dp.user_id
       GROUP BY dp.user_id, dp.full_name
       HAVING ${balanceSql} <> 0
       ORDER BY balance_minor DESC`,
    );
    return { items: result.rows };
  }));

  /** OSS finance records cash handed in by a delivery boy. Locks their row so two submissions cannot overspend. */
  app.post("/api/v1/admin/cod-ledger/submissions", handle(async (request, user) => {
    if (!isFinance(user)) throw new AuthError("ACCESS_DENIED", 403, "Finance access required.");
    const body = submitInput.parse(request.body);
    await database.transaction(async (executor) => {
      const driver = await executor.query("SELECT user_id FROM delivery_profiles WHERE user_id = $1 FOR UPDATE", [body.deliveryUserId]);
      if (!driver.rowCount) throw new BusinessError("NOT_FOUND", 404, "Delivery boy not found.");
      const balance = await executor.query<{ balance_minor: string }>(
        `SELECT ${balanceSql} AS balance_minor FROM cod_ledger_entries e WHERE e.delivery_user_id = $1`,
        [body.deliveryUserId],
      );
      const current = Number(balance.rows[0]?.balance_minor ?? 0);
      if (body.amountMinor > current) throw new BusinessError("INSUFFICIENT_BALANCE", 409, "The submission is more than the cash this delivery boy holds.");
      await executor.query(
        "INSERT INTO cod_ledger_entries (delivery_user_id, kind, amount_minor, note, recorded_by) VALUES ($1, 'submitted', $2, $3, $4)",
        [body.deliveryUserId, body.amountMinor, body.note ?? null, user.id],
      );
    });
    return { deliveryUserId: body.deliveryUserId, submittedMinor: body.amountMinor };
  }));
}
