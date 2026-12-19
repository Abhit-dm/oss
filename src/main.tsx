import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { AuthExperiencePage, ProtectedPortal } from "./AuthExperience";
import { BusinessRegistrationGate } from "./BusinessRegistration";
import { WebsiteBuilderPage } from "./WebsiteTemplates";
import { MarketplacePage } from "./Ecommerce";
import { ServiceMarketplacePage } from "./ServiceMarketplace";
import { BusBookingPage } from "./BusBooking";
import { HotelBookingPage } from "./HotelBooking";
import { CustomerCrmPage } from "./CustomerCrm";
import { BillingPage } from "./Billing";
import { FleetPage } from "./Fleet";
import { AdminPortalPage } from "./portals/AdminPortal";
import { AffiliatePortalPage } from "./portals/AffiliatePortal";
import { BusinessPortalPage } from "./portals/BusinessPortal";
import { CustomerShopPage } from "./portals/CustomerShop";
import { DeliveryPortalPage } from "./portals/DeliveryPortal";
import { GetAppPage } from "./portals/GetAppPage";
import { PublicSitePage, siteSubdomainFromLocation } from "./site/PublicSite";
import "./index.css";

const pathname = window.location.pathname;
const authMode = pathname === "/register" ? "register" : "login";
const protectedPaths = new Set(["/crm", "/vendor"]);

const siteSubdomain = siteSubdomainFromLocation(window.location.hostname, pathname);

const page = siteSubdomain
  ? <PublicSitePage subdomain={siteSubdomain} />
  : pathname === "/login" || pathname === "/register"
  ? <AuthExperiencePage mode={authMode} />
  : pathname === "/register-business"
    ? <BusinessRegistrationGate />
  : pathname === "/website-builder"
    ? <WebsiteBuilderPage />
  : pathname === "/marketplace"
    ? <MarketplacePage />
  : pathname === "/shop"
    ? <CustomerShopPage />
  : pathname === "/services"
    ? <ServiceMarketplacePage />
  : pathname === "/buses"
    ? <BusBookingPage />
  : pathname === "/hotels"
    ? <HotelBookingPage />
  : pathname === "/customer"
    ? <CustomerCrmPage />
  : pathname === "/billing"
    ? <BillingPage />
  : pathname === "/affiliate"
    ? <AffiliatePortalPage />
  : pathname === "/business"
    ? <BusinessPortalPage />
  : pathname === "/transport"
    ? <DeliveryPortalPage />
  : pathname === "/admin" || pathname === "/employee"
    ? <AdminPortalPage />
  : pathname === "/fleet"
    ? <FleetPage />
  : pathname === "/get-app"
    ? <GetAppPage />
  : protectedPaths.has(pathname)
    ? <ProtectedPortal />
    : <App />;

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {page}
  </React.StrictMode>,
);
