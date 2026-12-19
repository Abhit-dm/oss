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
import { AffiliatePage } from "./Affiliate";
import { FleetPage } from "./Fleet";
import "./index.css";

const pathname = window.location.pathname;
const authMode = pathname === "/register" ? "register" : "login";
const protectedPaths = new Set([
  "/admin",
  "/employee",
  "/crm",
  "/business",
  "/vendor",
  "/affiliate",
  "/transport",
]);
const page = pathname === "/login" || pathname === "/register"
  ? <AuthExperiencePage mode={authMode} />
  : pathname === "/register-business"
    ? <BusinessRegistrationGate />
  : pathname === "/website-builder"
    ? <WebsiteBuilderPage />
  : pathname === "/marketplace"
    ? <MarketplacePage />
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
    ? <AffiliatePage />
  : pathname === "/fleet"
    ? <FleetPage />
  : protectedPaths.has(pathname)
    ? <ProtectedPortal />
    : <App />;

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {page}
  </React.StrictMode>,
);
