import { apiRequest } from "./api-client";

export type Money = number | string;

export type CartLine = {
  productId: string;
  variantId?: string | null;
  name: string;
  quantity: number;
  unitPriceMinor: number;
  taxMinor: number;
  lineTotalMinor: number;
  inStock: boolean;
};
export type Cart = {
  businessId: string;
  items: CartLine[];
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
};

export type Address = {
  id: string;
  label: string | null;
  fullName: string;
  phone: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  state: string;
  pinCode: string;
  isDefault: boolean;
  latitude: number | null;
  longitude: number | null;
};

export type AddressInput = Omit<Address, "id" | "isDefault" | "label" | "addressLine2" | "latitude" | "longitude"> & {
  label?: string | null;
  addressLine2?: string | null;
  isDefault?: boolean;
  latitude?: number | null;
  longitude?: number | null;
};

export type Product = {
  id: string;
  business_id: string;
  name: string;
  description: string | null;
  sku: string | null;
  regular_price_minor: Money;
  sale_price_minor: Money | null;
  tax_percent?: Money;
  status: string;
  business_name?: string;
  stock_quantity?: number;
  low_stock_threshold?: number;
  image_id?: string | null;
  variant_count?: number;
};

export type ProductVariant = {
  id: string;
  name: string;
  sku: string | null;
  attributes: Record<string, unknown>;
  price_minor: Money | null;
  stock_quantity: number;
  active: boolean;
};

export type MyBusiness = {
  id: string;
  name: string;
  status: string;
  businessKind: "product" | "service";
  requestedSubdomain: string | null;
  latitude: number | null;
  longitude: number | null;
  createdAt: string;
};

export type PinCodeSetting = { pinCode: string; active: boolean };

export type WebsiteTemplate = {
  id: string;
  name: string;
  category: string;
  description: string | null;
  business_kind: "product" | "service" | null;
  layout: string;
  accent: string;
};

export type AvailableRoute = {
  id: string;
  businessName: string;
  pinCode: string;
  stopCount: number;
  codTotalMinor: number;
  createdAt: string;
};

export type RouteStop = {
  id: string;
  status: string;
  pickupAddress: string | null;
  deliveryAddress: string;
  codAmountMinor: number;
  orderId: string | null;
  /** Order of visiting, nearest-first from the store. */
  sequence: number;
  /** Letter of the group of nearby stops, or null when the stop has no location. */
  groupLabel: string | null;
  latitude: number | null;
  longitude: number | null;
};

export type ClaimedRoute = {
  id: string;
  pinCode: string;
  status: string;
  businessName: string;
  pickup: { latitude: number; longitude: number } | null;
  stops: RouteStop[];
};

export type AvailabilityStatus = "online" | "offline" | "busy";

export type DeliveryProfileInput = {
  fullName: string;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  vehicleType?: string | null;
  vehicleRegistration?: string | null;
  licenceNumber?: string | null;
  emergencyContact?: string | null;
};

export type PendingDeliveryProfile = {
  id: string;
  user_id: string;
  full_name: string;
  phone: string | null;
  vehicle_type: string | null;
  approval_status: string;
  created_at: string;
};

export type AdminBusiness = {
  id: string;
  name: string;
  business_kind: string;
  status: string;
  requested_subdomain: string | null;
  created_at: string;
  owner_user_id: string;
  owner_name: string;
  owner_phone: string;
  owner_email: string | null;
};

export type OrderSummary = {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  payable_minor: Money;
  created_at: string;
};

export const cartApi = {
  get: (businessId: string) => apiRequest<Cart>(`/cart?businessId=${encodeURIComponent(businessId)}`),
  add: (input: { businessId: string; productId: string; variantId?: string | null; quantity: number }) =>
    apiRequest<void>("/cart/items", { method: "POST", body: JSON.stringify(input) }),
  remove: (businessId: string, productId: string, variantId?: string | null) =>
    apiRequest<void>(
      `/cart/items?businessId=${encodeURIComponent(businessId)}&productId=${encodeURIComponent(productId)}${variantId ? `&variantId=${encodeURIComponent(variantId)}` : ""}`,
      { method: "DELETE" },
    ),
};

export const addressApi = {
  list: () => apiRequest<Address[]>("/customer/addresses"),
  create: (input: AddressInput) =>
    apiRequest<{ id: string }>("/customer/addresses", { method: "POST", body: JSON.stringify(input) }),
  remove: (addressId: string) => apiRequest<void>(`/customer/addresses/${addressId}`, { method: "DELETE" }),
};

export type WishlistItem = { productId: string; name: string; priceMinor: number; inStock: boolean };

export const wishlistApi = {
  get: (businessId: string) => apiRequest<{ businessId: string; items: WishlistItem[] }>(`/wishlist?businessId=${encodeURIComponent(businessId)}`),
  add: (businessId: string, productId: string) =>
    apiRequest<void>("/wishlist", { method: "POST", body: JSON.stringify({ businessId, productId }) }),
  remove: (businessId: string, productId: string) =>
    apiRequest<void>(`/wishlist/items?businessId=${encodeURIComponent(businessId)}&productId=${encodeURIComponent(productId)}`, { method: "DELETE" }),
};

export const orderApi = {
  checkout: (input: { businessId: string; addressId: string; paymentMethod: "cod"; couponCode?: string | null }) =>
    apiRequest<{ id: string; orderNumber: string; status: string }>("/orders/checkout", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  list: (businessId?: string) =>
    apiRequest<{ items: OrderSummary[] }>(businessId ? `/orders?businessId=${encodeURIComponent(businessId)}` : "/orders"),
};

export type OrderHistoryItem = {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  payable_minor: Money;
  created_at: string;
  business_id: string;
  business_name: string;
  item_count: number;
};

export type OrderLine = {
  product_id: string;
  variant_id: string | null;
  product_name: string;
  unit_price_minor: Money;
  quantity: number;
  line_total_minor: Money;
};

export const orderHistoryApi = {
  list: () => apiRequest<{ items: OrderHistoryItem[] }>("/customer/order-history"),
  detail: (orderId: string) => apiRequest<{ order: OrderHistoryItem & { subtotal_minor: Money; tax_minor: Money; discount_minor: Money }; items: OrderLine[] }>(`/customer/orders/${orderId}`),
  reorder: (orderId: string) =>
    apiRequest<{ businessId: string; added: string[]; skipped: { name: string; reason: string }[] }>(`/customer/orders/${orderId}/reorder`, { method: "POST" }),
};

export const cartsApi = {
  /** Stores the customer has items in. */
  list: () => apiRequest<{ items: { business_id: string; business_name: string; item_count: number }[] }>("/carts"),
};

export const marketplaceApi = {
  products: (pinCode?: string) =>
    apiRequest<{ items: Product[] }>(pinCode ? `/marketplace/products?pinCode=${encodeURIComponent(pinCode)}` : "/marketplace/products"),
  variants: (productId: string) => apiRequest<{ items: ProductVariant[] }>(`/products/${productId}/variants`),
};

export type OrderTracking = {
  orderNumber: string;
  orderStatus: string;
  deliveryStatus: string | null;
  driverFirstName: string | null;
  location: { latitude: number; longitude: number; capturedAt: string } | null;
};

export const trackingApi = {
  order: (orderId: string) => apiRequest<OrderTracking>(`/orders/${orderId}/tracking`),
};

export const businessApi = {
  productImages: (businessId: string, productId: string) =>
    apiRequest<{ items: { id: string; sort_order: number }[] }>(`/businesses/${businessId}/products/${productId}/images`),
  uploadProductImage: async (businessId: string, productId: string, file: File) => {
    // Uploads send a file, so this call builds its own body rather than using apiRequest's JSON default.
    const form = new FormData();
    form.append("image", file);
    const response = await fetch(`/api/v1/businesses/${businessId}/products/${productId}/images`, {
      method: "POST",
      body: form,
      credentials: "same-origin",
    });
    const body = (await response.json().catch(() => ({}))) as { detail?: string; title?: string };
    if (!response.ok) throw new Error(body.detail ?? body.title ?? "The photo could not be uploaded.");
    return body;
  },
  deleteProductImage: (businessId: string, productId: string, imageId: string) =>
    apiRequest<void>(`/businesses/${businessId}/products/${productId}/images/${imageId}`, { method: "DELETE" }),
  productVariants: (businessId: string, productId: string) =>
    apiRequest<{ items: ProductVariant[] }>(`/businesses/${businessId}/products/${productId}/variants`),
  createVariant: (businessId: string, productId: string, input: { name: string; sku?: string | null; priceMinor?: number | null; stockQuantity: number }) =>
    apiRequest<{ id: string }>(`/businesses/${businessId}/products/${productId}/variants`, { method: "POST", body: JSON.stringify(input) }),
  updateVariant: (businessId: string, productId: string, variantId: string, input: Record<string, unknown>) =>
    apiRequest<void>(`/businesses/${businessId}/products/${productId}/variants/${variantId}`, { method: "PATCH", body: JSON.stringify(input) }),
  mine: () => apiRequest<MyBusiness[]>("/business/registrations"),
  products: (businessId: string) => apiRequest<{ items: Product[] }>(`/businesses/${businessId}/products`),
  createProduct: (businessId: string, input: { name: string; sku?: string | null; description?: string | null; regularPriceMinor: number; salePriceMinor?: number | null; taxPercent?: number; status?: string }) =>
    apiRequest<{ id: string }>(`/businesses/${businessId}/products`, { method: "POST", body: JSON.stringify(input) }),
  updateProduct: (businessId: string, productId: string, input: Record<string, unknown>) =>
    apiRequest<void>(`/businesses/${businessId}/products/${productId}`, { method: "PATCH", body: JSON.stringify(input) }),
  pincodes: (businessId: string) => apiRequest<PinCodeSetting[]>(`/businesses/${businessId}/delivery-pincodes`),
  savePincodes: (businessId: string, pinCodes: string[]) =>
    apiRequest<PinCodeSetting[]>(`/businesses/${businessId}/delivery-pincodes`, { method: "PUT", body: JSON.stringify({ pinCodes }) }),
  templates: () => apiRequest<{ items: WebsiteTemplate[] }>("/websites/templates"),
  website: (businessId: string) => apiRequest<Record<string, unknown>>(`/businesses/${businessId}/website`),
  uploadLogo: async (businessId: string, file: File) => {
    // Same as product photos: the body is a file, so this call builds its own request.
    const form = new FormData();
    form.append("logo", file);
    const response = await fetch(`/api/v1/businesses/${businessId}/website/logo`, { method: "PUT", body: form, credentials: "same-origin" });
    const body = (await response.json().catch(() => ({}))) as { detail?: string; title?: string };
    if (!response.ok) throw new Error(body.detail ?? body.title ?? "The logo could not be uploaded.");
  },
  removeLogo: (businessId: string) => apiRequest<void>(`/businesses/${businessId}/website/logo`, { method: "DELETE" }),
  setTemplate: (businessId: string, templateId: string) =>
    apiRequest<void>(`/businesses/${businessId}/website/template`, { method: "PUT", body: JSON.stringify({ templateId }) }),
  saveLocation: (businessId: string, location: { latitude: number | null; longitude: number | null }) =>
    apiRequest<void>(`/businesses/${businessId}/location`, { method: "PUT", body: JSON.stringify(location) }),
  saveDraft: (businessId: string, configuration: Record<string, unknown>) =>
    apiRequest<void>(`/businesses/${businessId}/website/draft`, { method: "PUT", body: JSON.stringify({ configuration }) }),
  publish: (businessId: string) => apiRequest<Record<string, unknown>>(`/businesses/${businessId}/website/publish`, { method: "POST", body: "{}" }),
};

export type DeliveryProfile = {
  fullName: string;
  approvalStatus: "pending" | "approved" | "rejected" | "suspended";
  availability: AvailabilityStatus;
  vehicleType: string | null;
};

export const deliveryApi = {
  profile: () => apiRequest<DeliveryProfile>("/delivery/profile"),
  createProfile: (input: DeliveryProfileInput) =>
    apiRequest<{ id: string }>("/delivery/profile", { method: "POST", body: JSON.stringify(input) }),
  setAvailability: (availability: AvailabilityStatus) =>
    apiRequest<void>("/delivery/availability", { method: "PATCH", body: JSON.stringify({ availability }) }),
  availableRoutes: () => apiRequest<AvailableRoute[]>("/delivery/routes/available"),
  claimRoute: (routeId: string) => apiRequest<void>(`/delivery/routes/${routeId}/claim`, { method: "POST", body: "{}" }),
  myRoutes: () => apiRequest<ClaimedRoute[]>("/delivery/routes/mine"),
  updateStop: (assignmentId: string, status: string) =>
    apiRequest<void>(`/delivery/assignments/${assignmentId}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
  sendLocation: (assignmentId: string, location: { latitude: number; longitude: number; accuracyM: number | null }) =>
    apiRequest<void>(`/delivery/assignments/${assignmentId}/location`, { method: "POST", body: JSON.stringify(location) }),
};

export const adminApi = {
  pendingDeliveryProfiles: (status = "pending") =>
    apiRequest<PendingDeliveryProfile[]>(`/admin/delivery-profiles?status=${status}`),
  setDeliveryApproval: (profileId: string, status: "approved" | "rejected" | "suspended") =>
    apiRequest<void>(`/admin/delivery-profiles/${profileId}/approval`, { method: "PATCH", body: JSON.stringify({ status }) }),
  businesses: () => apiRequest<{ items: AdminBusiness[] }>("/admin/businesses"),
  /** Super admin: correct a business owner's or delivery partner's details. Only the fields given change. */
  updateAccount: (userId: string, input: { fullName?: string; phone?: string; email?: string | null; vehicleType?: string | null }) =>
    apiRequest<void>(`/admin/accounts/${userId}`, { method: "PATCH", body: JSON.stringify(input) }),
  setBusinessStatus: (businessId: string, status: string, reason?: string) =>
    apiRequest<void>(`/admin/businesses/${businessId}/status`, { method: "PATCH", body: JSON.stringify({ status, reason }) }),
  recordCashPayment: (businessId: string, input: { amountMinor: number; receiptReference: string }) =>
    apiRequest<void>(`/admin/businesses/${businessId}/cash-payment`, { method: "POST", body: JSON.stringify(input) }),
  dashboard: () => apiRequest<AdminDashboard>("/admin/mobile/dashboard"),
  auditLogs: () => apiRequest<{ items: AuditLogRow[] }>("/admin/mobile/audit-logs"),
  supportTickets: () => apiRequest<{ items: SupportTicketRow[] }>("/admin/mobile/support"),
  systemHealth: () => apiRequest<SystemHealth>("/admin/mobile/system-health"),
  staff: () => apiRequest<{ items: StaffRow[] }>("/admin/staff"),
  createStaff: (input: { fullName: string; phone: string; email?: string | null; roleKey: string; password: string }) =>
    apiRequest<{ id: string }>("/admin/staff", { method: "POST", body: JSON.stringify(input) }),
  resetStaffPassword: (userId: string, password: string) =>
    apiRequest<void>(`/admin/staff/${userId}/password`, { method: "PATCH", body: JSON.stringify({ password }) }),
  changeStaffRole: (userId: string, roleKey: string) =>
    apiRequest<void>(`/admin/staff/${userId}/role`, { method: "PATCH", body: JSON.stringify({ roleKey }) }),
  removeStaffAccess: (userId: string) =>
    apiRequest<void>(`/admin/staff/${userId}/remove-access`, { method: "POST" }),
  setUserStatus: (userId: string, status: "active" | "suspended" | "disabled") =>
    apiRequest<void>(`/admin/users/${userId}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
  customers: (search?: string) =>
    apiRequest<{ items: CustomerRow[] }>(search ? `/admin/customers?q=${encodeURIComponent(search)}` : "/admin/customers"),
  orders: () => apiRequest<{ items: AdminOrderRow[] }>("/admin/orders"),
  affiliates: () => apiRequest<{ items: AffiliateRow[] }>("/admin/affiliates"),
  setAffiliateStatus: (affiliateId: string, status: string) =>
    apiRequest<void>(`/admin/affiliates/${affiliateId}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
};

export type StaffRow = {
  id: string;
  full_name: string;
  phone: string;
  email: string | null;
  status: string;
  password_set_at: string | null;
  created_at: string;
  roles: string[];
};

export type CustomerRow = {
  id: string;
  full_name: string;
  phone: string;
  email: string | null;
  status: string;
  created_at: string;
  orders: number;
  last_order_at: string | null;
};

export type AdminOrderRow = {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  payable_minor: string | number;
  created_at: string;
  business_name: string;
  customer_name: string;
  customer_phone: string;
};

export type AffiliateRow = {
  id: string;
  affiliate_code: string;
  status: string;
  referral_source: string | null;
  created_at: string;
  full_name: string;
  phone: string;
  referrals: number;
  commission_minor: string | number;
};

export type AdminDashboard = {
  businesses: { total: number; active: number; pending: number; suspended: number };
  customers: { total: number };
  employees: { total: number };
  affiliates: { total: number; active: number; pending: number };
  products: { total: number };
  orders: { total: number; pending: number };
  subscriptions: { total: number; active: number; expired: number };
  subscriptionRevenue: { collected: string | number };
  platformCommissions: { total: string | number };
  affiliatePayableLiabilities: { payable: string | number };
  support: { total: number; pending: number };
  systemIncidents: { open_count: number };
  orderStatus: { status: string; count: number }[];
  dailyActivity: { day: string; orders: number; businesses: number }[];
  generatedAt: string;
};

export type AuditLogRow = {
  id: string;
  actor_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  reason: string | null;
  created_at: string;
};

export type SupportTicketRow = {
  id: string;
  ticket_number: string;
  category: string;
  description: string;
  priority: string;
  status: string;
  created_at: string;
};

export type SystemHealth = {
  api: string;
  database: string;
  incidents: { severity: string; source: string; title: string; detail: string | null; created_at: string }[];
  checkedAt: string;
};

export const affiliateApi = {
  register: (input: { address?: string | null; referralSource?: string | null; termsAccepted: true }) =>
    apiRequest<{ id: string; status: string; affiliateCode: string }>("/affiliates/register", { method: "POST", body: JSON.stringify(input) }),
};
