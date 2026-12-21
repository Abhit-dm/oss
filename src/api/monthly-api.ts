import { apiRequest } from "./api-client";

export type MonthlyDelivery = {
  id: string;
  sequence: number;
  scheduled_date: string;
  status: "scheduled" | "delivered";
  moved_count: number;
  delivered_at: string | null;
  assigned_delivery_user_id: string | null;
};

export type MonthlyOrder = {
  id: string;
  order_number: string;
  business_id: string;
  business_name: string;
  delivery_address: string;
  deliveries_count: number;
  per_delivery_subtotal_minor: string | number;
  per_delivery_tax_minor: string | number;
  per_delivery_fee_minor: string | number;
  payable_minor: string | number;
  payment_status: "pending" | "paid";
  status: "active" | "completed";
  deliveries: MonthlyDelivery[];
};

export type MonthlyStop = {
  id: string;
  order_number: string;
  delivery_address: string;
  payment_status: "pending" | "paid";
  scheduled_date: string;
};

export type DeliveryBoy = { user_id: string; full_name: string };

export const monthlyApi = {
  listMine: () => apiRequest<{ items: MonthlyOrder[] }>("/monthly-orders"),
  listForBusiness: (businessId: string) => apiRequest<{ items: MonthlyOrder[] }>(`/monthly-orders?businessId=${businessId}`),
  place: (input: { businessId: string; addressId: string; startDate: string; deliveriesCount: number; intervalDays: number }) =>
    apiRequest<{ orderNumber: string; payableMinor: number }>("/monthly-orders", { method: "POST", body: JSON.stringify(input) }),
  move: (deliveryId: string, date: string) =>
    apiRequest(`/monthly-orders/deliveries/${deliveryId}/move`, { method: "POST", body: JSON.stringify({ date }) }),
  assign: (deliveryId: string, deliveryUserId: string) =>
    apiRequest(`/monthly-orders/deliveries/${deliveryId}/assign`, { method: "POST", body: JSON.stringify({ deliveryUserId }) }),
  delivered: (deliveryId: string) => apiRequest(`/monthly-orders/deliveries/${deliveryId}/delivered`, { method: "POST" }),
  deliveryBoys: (businessId: string) => apiRequest<{ items: DeliveryBoy[] }>(`/businesses/${businessId}/delivery-boys`),
  assignedToMe: () => apiRequest<{ items: MonthlyStop[] }>("/monthly-orders/assigned"),
  adminList: () => apiRequest<{ items: Array<MonthlyOrder & { business_name: string }> }>("/monthly-orders/admin"),
  recordPayment: (orderId: string) => apiRequest(`/monthly-orders/${orderId}/payment`, { method: "POST" }),
};
