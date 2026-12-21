import { apiRequest } from "./api-client";

export type CodEntry = { kind: "collected" | "submitted"; amount_minor: string | number; created_at: string; order_number: string | null };
export type CodBalance = { balanceMinor: number; collectedMinor: number; submittedMinor: number; entries: CodEntry[] };
export type CodHolder = { user_id: string; full_name: string; balance_minor: string | number };

export type DeliveryEarnings = {
  earnedMinor: number;
  paidMinor: number;
  pendingMinor: number;
  entries: { source_type: string; amount_minor: string; status: string; created_at: string; order_number: string | null }[];
};

export const codApi = {
  myBalance: () => apiRequest<CodBalance>("/delivery/cod-balance"),
  myEarnings: () => apiRequest<DeliveryEarnings>("/delivery/earnings"),
  holders: () => apiRequest<{ items: CodHolder[] }>("/admin/cod-ledger"),
  submit: (input: { deliveryUserId: string; amountMinor: number; note?: string | null }) =>
    apiRequest("/admin/cod-ledger/submissions", { method: "POST", body: JSON.stringify(input) }),
};
