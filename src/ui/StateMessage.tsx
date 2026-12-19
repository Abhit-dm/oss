import type { ReactNode } from "react";
import { AlertTriangle, PackageOpen } from "lucide-react";

/** One shape for every empty and error state, so lists never just go blank. */
export function StateMessage({
  kind,
  title,
  children,
  action,
}: {
  kind: "empty" | "error";
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const Icon = kind === "error" ? AlertTriangle : PackageOpen;
  return (
    <div className={`oss-state ${kind === "error" ? "oss-state-error" : ""}`} role={kind === "error" ? "alert" : "status"}>
      <span className="oss-state-icon" aria-hidden="true">
        <Icon size={24} />
      </span>
      <strong style={{ fontSize: "var(--text-h3)" }}>{title}</strong>
      {children && <p className="oss-muted" style={{ maxWidth: 420, fontSize: "var(--text-small)" }}>{children}</p>}
      {action}
    </div>
  );
}
