import type { QueryExecutor } from "./database.js";

/**
 * Chart of accounts used for automatic postings. Each business gets these accounts the first time a sale posts.
 * Codes are fixed so reports line up across businesses.
 */
const accounts = {
  cash: { code: "1000", name: "Cash on delivery", type: "asset" },
  receivable: { code: "1100", name: "Accounts receivable", type: "asset" },
  gstPayable: { code: "2200", name: "GST payable", type: "liability" },
  shopSales: { code: "4000", name: "Shop sales", type: "income" },
  hotelIncome: { code: "4100", name: "Hotel income", type: "income" },
  busIncome: { code: "4200", name: "Bus ticket income", type: "income" },
  serviceIncome: { code: "4300", name: "Service and invoice income", type: "income" },
} as const;

export type PostingAccount = keyof typeof accounts;
export type PostingLine = { account: PostingAccount; debitMinor?: number; creditMinor?: number };

/**
 * Posts a balanced journal entry for a business event. The key makes it idempotent: posting the same
 * event twice (a retried request, say) does nothing the second time. Callers pass their own transaction
 * executor so the entry commits or rolls back together with the event.
 */
export async function postAutoEntry(
  executor: QueryExecutor,
  input: { businessId: string; key: string; description: string; entryDate: string; lines: PostingLine[] },
): Promise<void> {
  const lines = input.lines.filter((line) => (line.debitMinor ?? 0) > 0 || (line.creditMinor ?? 0) > 0);
  if (!lines.length) return;
  const debit = lines.reduce((sum, line) => sum + (line.debitMinor ?? 0), 0);
  const credit = lines.reduce((sum, line) => sum + (line.creditMinor ?? 0), 0);
  if (debit !== credit) throw new Error(`Automatic journal ${input.key} does not balance.`);

  const entry = await executor.query<{ id: string }>(
    `INSERT INTO accounting_journal_entries (business_id, entry_number, entry_date, posting_date, description, source_module, source_reference, status, idempotency_key)
     VALUES ($1, $2, $3, now(), $4, $5, $6, 'posted', $2)
     ON CONFLICT (business_id, idempotency_key) DO NOTHING RETURNING id`,
    [input.businessId, `AUTO-${input.key}`, input.entryDate, input.description, input.key.split(":")[0], input.key],
  );
  if (!entry.rowCount) return;

  for (const line of lines) {
    const definition = accounts[line.account];
    await executor.query(
      "INSERT INTO accounting_accounts (business_id, code, name, account_type) VALUES ($1, $2, $3, $4) ON CONFLICT (business_id, code) DO NOTHING",
      [input.businessId, definition.code, definition.name, definition.type],
    );
    const account = await executor.query<{ id: string }>(
      "SELECT id FROM accounting_accounts WHERE business_id = $1 AND code = $2",
      [input.businessId, definition.code],
    );
    await executor.query(
      "INSERT INTO accounting_journal_lines (entry_id, account_id, debit_minor, credit_minor, memo) VALUES ($1, $2, $3, $4, $5)",
      [entry.rows[0]!.id, account.rows[0]!.id, line.debitMinor ?? 0, line.creditMinor ?? 0, definition.name],
    );
  }
}

/** Today's date in India, as YYYY-MM-DD, for the entry date. */
export function todayInIndia(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}
