/**
 * True when a request came in on a business subdomain (<name>.oss.abhitcare.cloud).
 * The server decides this from the Host header, never from the client.
 */
export function isSubdomainHost(hostname: string): boolean {
  return /^[a-z0-9-]+\.oss\.abhitcare\.cloud$/i.test(hostname);
}

export function channelFor(hostname: string): "oss" | "subdomain" {
  return isSubdomainHost(hostname) ? "subdomain" : "oss";
}

/** Platform fee on product orders placed through the OSS platform. Customers never see it. Service and hotel bookings pay 1% instead. */
export const PRODUCT_PLATFORM_FEE_PERCENT = 3;
