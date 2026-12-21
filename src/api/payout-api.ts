import { apiRequest } from "./api-client";

export type CartQuote = {
  businessId: string;
  subtotalMinor: number;
  taxMinor: number;
  deliveryFeeMinor: number;
  totalMinor: number;
  serviceable: boolean;
  message: string | null;
};

export const cartQuoteApi = {
  get: (businessId: string, addressId: string) =>
    apiRequest<CartQuote>(`/cart/quote?businessId=${businessId}&addressId=${addressId}`),
};

export type PayoutRow = {
  id: string;
  payee_type: "business" | "delivery";
  payee_business_id: string | null;
  payee_user_id: string | null;
  source_type: string;
  amount_minor: string | number;
  created_at: string;
  business_name: string | null;
  delivery_name: string | null;
};

export type OwnerPayout = {
  id: string;
  source_type: string;
  amount_minor: string | number;
  status: "pending" | "paid";
  settlement_reference: string | null;
  paid_at: string | null;
  created_at: string;
};

export const payoutApi = {
  forBusiness: (businessId: string) =>
    apiRequest<{ pendingMinor: number; paidMinor: number; items: OwnerPayout[] }>(`/businesses/${businessId}/payouts`),
  pending: () => apiRequest<{ items: PayoutRow[] }>("/admin/payouts"),
  settle: (payoutIds: string[], reference: string) =>
    apiRequest<{ settled: number; reference: string }>("/admin/payouts/settle", {
      method: "POST",
      body: JSON.stringify({ payoutIds, reference }),
    }),
};
