export type AuthRole = {
  key: string;
  tenantId: string | null;
};

export type AuthPermission = {
  key: string;
  tenantId: string | null;
};

export type AuthUser = {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  status: "pending" | "active" | "suspended" | "disabled";
  roles: AuthRole[];
  permissions: AuthPermission[];
};

export type AuthenticatedResponse = {
  user: AuthUser;
  redirectPath: string;
};

export class AuthApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    ...init,
    credentials: "same-origin",
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  if (response.status === 204) return undefined as T;
  const result = await response.json() as {
    data?: T;
    code?: string;
    detail?: string;
  };
  if (!response.ok) {
    const retryAfter = response.headers.get("retry-after");
    throw new AuthApiError(
      result.code ?? "REQUEST_FAILED",
      response.status,
      result.detail ?? "The request could not be completed.",
      retryAfter ? Number(retryAfter) : undefined,
    );
  }
  if (!result.data) throw new AuthApiError("INVALID_RESPONSE", 502, "The server returned an invalid response.");
  return result.data;
}

export function startOtp(input: {
  phone: string;
  purpose: "login" | "register";
  registration?: { fullName: string; email: string | null; accountType?: "customer" | "business_owner" | "delivery_boy" };
}) {
  return request<{ challengeId: string; expiresAt: string; retryAfter: string; testCode?: string }>(
    "/auth/otp/start",
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function verifyOtp(challengeId: string, code: string) {
  return request<AuthenticatedResponse & { accessExpiresAt: string }>("/auth/otp/verify", {
    method: "POST",
    body: JSON.stringify({ challengeId, code }),
  });
}

export function getAuthMethods() {
  return request<{ password: boolean; codeSignIn: boolean }>("/auth/methods");
}

export function loginWithPassword(phone: string, password: string) {
  return request<AuthenticatedResponse>("/auth/password/login", {
    method: "POST",
    body: JSON.stringify({ phone, password }),
  });
}

export function getCurrentUser() {
  return request<{ user: AuthUser; redirectPath: string }>("/auth/me");
}

export function refreshSession() {
  return request<AuthenticatedResponse & { accessExpiresAt: string }>("/auth/refresh", {
    method: "POST",
  });
}

export function logout() {
  return request<void>("/auth/logout", { method: "POST" });
}

export function getBusinessCategories() {
  return request<{ items: Array<{ id:string; code:string; name:string; businessKind:"product"|"service"; active:boolean }> }>("/business/categories");
}

export function getSubscriptionPlans() {
  return request<{ items: Array<{ id:string; name:string; amount_minor:string|number; currency:string; billing_cycle:string|null; gst_percent:string|number; description:string|null }> }>("/business/plans");
}

export function createBusinessRegistration(input: { name:string; categoryId:string; businessKind:"product"|"service"; description?:string|null }) {
  return request<{ id:string }>("/business/registrations", { method:"POST", body:JSON.stringify(input) });
}

export function updateBusinessRegistration(businessId:string, input: Record<string, unknown>) {
  return request<void>(`/business/registrations/${businessId}`, { method:"PATCH", body:JSON.stringify(input) });
}

export function getBusinessRegistration(businessId:string) {
  return request<Record<string, unknown>>(`/business/registrations/${businessId}`);
}

export function submitBusinessRegistration(businessId:string, planId:string) {
  return request<{status:string}>(`/business/registrations/${businessId}/submit`, { method:"POST", body:JSON.stringify({ planId, termsAccepted:true }) });
}

export function getMarketplaceProducts(search?:string) {
  const query=search?`?search=${encodeURIComponent(search)}`:"";
  return request<{items:Array<{id:string;business_id:string;name:string;slug:string;description:string|null;regular_price_minor:string|number;sale_price_minor:string|number|null;business_name:string}>}>(`/marketplace/products${query}`);
}

export function getBusinessProducts(businessId:string) {
  return request<{items:Array<{id:string;name:string;sku:string|null;regular_price_minor:string|number;status:string;featured:boolean}>}>(`/businesses/${businessId}/products`);
}

export function createBusinessProduct(businessId:string,input:{name:string;description?:string|null;sku?:string|null;regularPriceMinor:number;salePriceMinor?:number|null;taxPercent?:number;status?:string;featured?:boolean}) {
  return request<{id:string}>(`/businesses/${businessId}/products`,{method:"POST",body:JSON.stringify(input)});
}

export function getServices(businessId?:string) {
  const query=businessId?`?businessId=${encodeURIComponent(businessId)}`:"";
  return request<{items:Array<{id:string;name:string;description:string|null;regular_price_minor:string|number|null;sale_price_minor:string|number|null;duration_minutes:number;business_name?:string;status:string}>}>(`/services${query}`);
}

export function searchBusSchedules(from:string,to:string,date:string) {
  const query=new URLSearchParams({from,to,date}).toString();
  return request<{items:Array<{id:string;departure_at:string;arrival_at:string;operator_name:string;display_name:string;bus_type:string;amenities:string[];origin:string;destination:string}>}>(`/bus-schedules/search?${query}`);
}

export function getHotels(city?:string) {
  const query=city?`?city=${encodeURIComponent(city)}`:"";
  return request<{items:Array<{id:string;name:string;property_type:string;city:string|null;description:string|null}>}>(`/hotels${query}`);
}

export function getMyCrmProfile() {
  return request<{id:string;full_name:string;phone:string;email:string|null;cashback_available:string|number;loyalty_points:string|number;loyalty_tier:string}>("/crm/customer/me");
}

export function getCustomerInvoices(businessId?:string) {
  const query=businessId?`?businessId=${encodeURIComponent(businessId)}`:"";
  return request<{items:Array<{id:string;invoice_number:string;grand_total_minor:string|number;paid_minor:string|number;status:string;invoice_date:string}>}>(`/billing/customer-invoices${query}`);
}

export function getAffiliateDashboard() {
  return request<{affiliate:{id:string;affiliate_code:string;status:string};performance:{referral_count:number;approved_amount:string|number;payable_amount:string|number;paid_amount:string|number;reversed_amount:string|number}}>("/affiliates/dashboard");
}

export function getFleetVehicles(businessId:string) {
  return request<{items:Array<{id:string;name:string;registration_number:string;category:string;status:string}>}>(`/fleet/vehicles?businessId=${encodeURIComponent(businessId)}`);
}
