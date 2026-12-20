import { useState } from "react";
import { Activity, Building2, ClipboardCheck, History, LayoutDashboard, LifeBuoy } from "lucide-react";
import type { AuthUser } from "../../api/auth-api";
import { PortalShell } from "../../app/PortalShell";
import { ApprovalsQueue } from "./AdminApprovals";
import { BusinessesTable } from "./AdminBusinesses";
import { AdminOverview, type AdminSectionKey } from "./AdminOverview";
import { AuditLog, SupportTickets, SystemStatus } from "./AdminRecords";

type Section = {
  key: AdminSectionKey | "overview";
  label: string;
  description: string;
  icon: typeof LayoutDashboard;
  superOnly: boolean;
};

const sections: Section[] = [
  { key: "overview", label: "Overview", description: "Platform totals and what needs you today.", icon: LayoutDashboard, superOnly: true },
  { key: "approvals", label: "Approvals", description: "Businesses and delivery partners waiting for an OSS decision.", icon: ClipboardCheck, superOnly: false },
  { key: "businesses", label: "Businesses", description: "Every registered business, its status and web address.", icon: Building2, superOnly: false },
  { key: "support", label: "Support", description: "Customer and business issues that need a reply.", icon: LifeBuoy, superOnly: true },
  { key: "audit", label: "Audit log", description: "A record of every sensitive change.", icon: History, superOnly: true },
  { key: "health", label: "System health", description: "API, database and open incidents.", icon: Activity, superOnly: true },
];

export function AdminPortalPage() {
  return (
    <PortalShell title="OSS operations" allowedRoles={["super_admin", "oss_employee"]}>
      {(user) => <AdminConsole user={user} />}
    </PortalShell>
  );
}

function AdminConsole({ user }: { user: AuthUser }) {
  const isSuperAdmin = user.roles.some((role) => role.key === "super_admin");
  const visible = sections.filter((section) => isSuperAdmin || !section.superOnly);
  const [current, setCurrent] = useState<Section["key"]>(visible[0]?.key ?? "approvals");
  const active = visible.find((section) => section.key === current) ?? visible[0];

  if (!active) return null;

  return (
    <div className="oss-app oss-admin">
      <aside className="oss-sidebar" aria-label="Operations navigation">
        <div className="oss-sidebar-title">Operations console</div>
        {visible.map((section) => {
          const Icon = section.icon;
          const selected = section.key === active.key;
          return (
            <button
              key={section.key}
              type="button"
              className={selected ? "active" : ""}
              aria-current={selected ? "page" : undefined}
              onClick={() => setCurrent(section.key)}
            >
              <Icon size={16} aria-hidden="true" /> {section.label}
            </button>
          );
        })}
      </aside>

      <main className="oss-main">
        <div className="oss-page-head">
          <div>
            <h1>{active.label}</h1>
            <span className="oss-muted">{active.description}</span>
          </div>
          <span className="oss-pill oss-pill-plan">{isSuperAdmin ? "Super admin" : "Operations staff"}</span>
        </div>

        {active.key === "overview" && <AdminOverview onNavigate={(section) => setCurrent(section)} />}
        {active.key === "approvals" && <ApprovalsQueue />}
        {active.key === "businesses" && <BusinessesTable />}
        {active.key === "support" && <SupportTickets />}
        {active.key === "audit" && <AuditLog />}
        {active.key === "health" && <SystemStatus />}
      </main>
    </div>
  );
}
