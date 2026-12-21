import React from "react";
import ReactDOM from "react-dom/client";
// Legacy screens (auth, admin, affiliate, modules) still use base.css. It loads first so the design system wins where both define a rule.
import "./ui/base.css";
import "./ui/design/tokens.css";
import "./ui/design/components.css";
import "./ui/design/layouts.css";
import "./ui/design/auth.css";
import "./ui/design/admin.css";
import "./ui/design/catalog.css";
// Last on purpose: the site-wide glass surfaces override the earlier rules.
import "./ui/design/glass.css";
import { HomePage } from "./features/home/HomePage";
import { ProtectedPortal } from "./features/auth/AuthExperience";
import { SignInPage, StaffSignInPage } from "./features/auth/AuthPages";
import { BusinessRegistrationGate } from "./features/business/BusinessRegistration";
import { BusinessDashboardPage } from "./features/business/BusinessDashboard";
import { ShopPage } from "./features/shop/ShopPage";
import { TrackOrderPage } from "./features/shop/TrackOrderPage";
import { OrdersPage } from "./features/shop/OrdersPage";
import { DeliveryRatesPage } from "./features/admin/DeliveryRatesPage";
import { StaffOrdersPage } from "./features/business/StaffOrdersPage";
import { MonthlyOrdersPage } from "./features/shop/MonthlyOrdersPage";
import { MonthlyPaymentsPage } from "./features/admin/MonthlyPaymentsPage";
import { CodLedgerPage } from "./features/admin/CodLedgerPage";
import { SettlementsPage } from "./features/admin/SettlementsPage";
import { DeliveryPage } from "./features/delivery/DeliveryPage";
import { AdminPortalPage } from "./features/admin/AdminPortal";
import { AffiliatePortalPage } from "./features/affiliate/AffiliatePortal";
import { GetAppPage } from "./features/apps/GetAppPage";
import { PublicSitePage, siteSubdomainFromLocation } from "./features/site/PublicSite";
import { WebsiteBuilderPage } from "./features/modules/WebsiteTemplates";
import { MarketplacePage } from "./features/modules/Ecommerce";
import { ServiceMarketplacePage } from "./features/modules/ServiceMarketplace";
import { BusBookingPage } from "./features/modules/BusBooking";
import { HotelBookingPage } from "./features/modules/HotelBooking";
import { CustomerCrmPage } from "./features/modules/CustomerCrm";
import { BillingPage } from "./features/modules/Billing";
import { FleetPage } from "./features/modules/Fleet";
import { AccountingPage } from "./features/modules/Accounting";
import { GstPage } from "./features/modules/Gst";

const pathname = window.location.pathname;
const protectedPaths = new Set(["/crm", "/vendor"]);

const siteSubdomain = siteSubdomainFromLocation(window.location.hostname, pathname);

const pages: Record<string, React.ReactElement> = {
  "/": <HomePage />,
  "/login": <SignInPage mode="login" />,
  "/register": <SignInPage mode="register" />,
  "/staff-login": <StaffSignInPage />,
  "/register-business": <BusinessRegistrationGate />,
  "/business": <BusinessDashboardPage />,
  "/shop": <ShopPage />,
  "/track": <TrackOrderPage />,
  "/orders": <OrdersPage />,
  "/delivery-rates": <DeliveryRatesPage />,
  "/staff": <StaffOrdersPage />,
  "/monthly-orders": <MonthlyOrdersPage />,
  "/monthly-payments": <MonthlyPaymentsPage />,
  "/cod-ledger": <CodLedgerPage />,
  "/settlements": <SettlementsPage />,
  "/transport": <DeliveryPage />,
  "/delivery": <DeliveryPage />,
  "/admin": <AdminPortalPage />,
  "/employee": <AdminPortalPage />,
  "/affiliate": <AffiliatePortalPage />,
  "/get-app": <GetAppPage />,
  "/website-builder": <WebsiteBuilderPage />,
  "/marketplace": <MarketplacePage />,
  "/services": <ServiceMarketplacePage />,
  "/buses": <BusBookingPage />,
  "/hotels": <HotelBookingPage />,
  "/customer": <CustomerCrmPage />,
  "/billing": <BillingPage />,
  "/fleet": <FleetPage />,
  "/accounting": <AccountingPage />,
  "/gst": <GstPage />,
};

const page = siteSubdomain
  ? <PublicSitePage subdomain={siteSubdomain} />
  : protectedPaths.has(pathname)
    ? <ProtectedPortal />
    : pages[pathname] ?? <HomePage />;

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {page}
  </React.StrictMode>,
);
