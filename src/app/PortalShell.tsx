import { useEffect, useState, type ReactNode } from "react";
import { getCurrentUser, logout, type AuthUser } from "../api/auth-api";
import { StateMessage } from "../ui/StateMessage";

type GuardState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "forbidden" }
  | { status: "ready"; user: AuthUser };

/**
 * Guards a role workspace: signed-out visitors are sent to sign-in, and users
 * without an allowed role see a clear refusal rather than an empty screen.
 */
export function PortalShell({
  title,
  allowedRoles,
  children,
}: {
  title: string;
  allowedRoles: readonly string[];
  children: (user: AuthUser) => ReactNode;
}) {
  const [state, setState] = useState<GuardState>({ status: "loading" });

  useEffect(() => {
    getCurrentUser()
      .then(({ user }) => {
        const allowed = user.roles.some((role) => allowedRoles.includes(role.key));
        setState(allowed ? { status: "ready", user } : { status: "forbidden" });
      })
      .catch(() => setState({ status: "signed-out" }));
  }, [allowedRoles]);

  if (state.status === "loading") {
    return <main className="oss-portal-body" aria-busy="true"><p role="status" className="oss-muted">Loading…</p></main>;
  }
  if (state.status === "signed-out") {
    return (
      <main className="oss-portal-body">
        <StateMessage kind="empty" title="Sign in to continue">
          {title} is available after you sign in.
        </StateMessage>
        <a className="oss-btn oss-btn-primary" href="/login" style={{ justifySelf: "center" }}>Sign in</a>
      </main>
    );
  }
  if (state.status === "forbidden") {
    return (
      <main className="oss-portal-body">
        <StateMessage kind="error" title="This area is not available for your account">
          Use the account that matches this workspace, or go back to OSS.
        </StateMessage>
        <a className="oss-btn oss-btn-outline" href="/" style={{ justifySelf: "center" }}>Back to OSS</a>
      </main>
    );
  }

  async function signOut() {
    await logout().catch(() => undefined);
    window.location.assign("/login");
  }

  return (
    <>
      <header className="oss-portal-bar">
        <div className="oss-portal-bar-row">
          <a href="/" className="oss-logo" aria-label="OSS home">
            <span className="oss-logo-mark" aria-hidden="true">O</span>
            <span>OSS</span>
          </a>
          <div>
            <strong>{title}</strong>
            <small>{state.user.fullName}</small>
          </div>
          <button type="button" className="oss-btn oss-btn-ghost" onClick={() => void signOut()}>Sign out</button>
        </div>
      </header>
      {children(state.user)}
    </>
  );
}
