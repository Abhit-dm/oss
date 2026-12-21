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

const uuidPattern = /^[0-9a-f-]{36}$/i;

const settleInput = z.object({
  payoutIds: z.array(z.string().uuid()).min(1).max(500),
  reference: z.string().trim().min(1).max(120),
}).strict();

/** What OSS owes: businesses and delivery boys, paid on settlement day. */
export function registerPayoutRoutes(app: Express, { database, authenticate }: RouteDependencies): void {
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

  /** The owner sees what OSS owes their business: pending until settlement day, then paid. */
  app.get("/api/v1/businesses/:businessId/payouts", handle(async (request, user) => {
    const businessId = String(request.params.businessId);
    if (!uuidPattern.test(businessId)) throw new BusinessError("VALIDATION_FAILED", 422, "A valid business id is required.");
    const owner = await database.query<{ owner_user_id: string }>("SELECT owner_user_id FROM businesses WHERE id = $1", [businessId]);
    const isOwner = owner.rowCount && String(owner.rows[0]!.owner_user_id) === String(user.id);
    if (!isOwner && !isFinance(user)) throw new AuthError("ACCESS_DENIED", 403, "Only the owner can see payouts.");
    const items = await database.query(
      `SELECT id, source_type, amount_minor, status, settlement_reference, paid_at, created_at
       FROM oss_payouts WHERE payee_type = 'business' AND payee_business_id = $1 ORDER BY created_at DESC LIMIT 300`,
      [businessId],
    );
    const totals = await database.query<{ pending_minor: string; paid_minor: string }>(
      `SELECT COALESCE(SUM(amount_minor) FILTER (WHERE status = 'pending'), 0) AS pending_minor,
              COALESCE(SUM(amount_minor) FILTER (WHERE status = 'paid'), 0) AS paid_minor
       FROM oss_payouts WHERE payee_type = 'business' AND payee_business_id = $1`,
      [businessId],
    );
    return {
      pendingMinor: Number(totals.rows[0]!.pending_minor),
      paidMinor: Number(totals.rows[0]!.paid_minor),
      items: items.rows,
    };
  }));

  /** OSS finance: every payout still waiting, with who it is for. */
  app.get("/api/v1/admin/payouts", handle(async (_request, user) => {
    if (!isFinance(user)) throw new AuthError("ACCESS_DENIED", 403, "Finance access required.");
    const result = await database.query(
      `SELECT p.id, p.payee_type, p.payee_business_id, p.payee_user_id, p.source_type, p.amount_minor, p.created_at,
              b.name AS business_name, dp.full_name AS delivery_name
       FROM oss_payouts p
       LEFT JOIN businesses b ON b.id = p.payee_business_id
       LEFT JOIN delivery_profiles dp ON dp.user_id = p.payee_user_id
       WHERE p.status = 'pending'
       ORDER BY p.created_at LIMIT 1000`,
    );
    return { items: result.rows };
  }));

  /** OSS finance records the bank transfer for these payouts. Only pending payouts are marked paid. */
  app.post("/api/v1/admin/payouts/settle", handle(async (request, user) => {
    if (!isFinance(user)) throw new AuthError("ACCESS_DENIED", 403, "Finance access required.");
    const body = settleInput.parse(request.body);
    const updated = await database.query<{ id: string }>(
      `UPDATE oss_payouts SET status = 'paid', paid_at = now(), settlement_reference = $2
       WHERE id = ANY($1::uuid[]) AND status = 'pending' RETURNING id`,
      [body.payoutIds, body.reference],
    );
    return { settled: updated.rowCount ?? 0, reference: body.reference };
  }));
}
