import { useEffect, useState, type ReactNode } from "react";
import { getCurrentUser, logout, type AuthUser } from "../api/auth-api";

type GuardState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "forbidden"; user: AuthUser }
  | { status: "ready"; user: AuthUser };

/**
 * Guards a role portal: signed-out visitors go to sign-in, and users without one of the
 * allowed roles see a clear refusal instead of an empty dashboard.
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
        setState(allowed ? { status: "ready", user } : { status: "forbidden", user });
      })
      .catch(() => setState({ status: "signed-out" }));
  }, [allowedRoles]);

  if (state.status === "loading") return <main className="portal-page"><p role="status">Loading…</p></main>;
  if (state.status === "signed-out") {
    return (
      <main className="portal-page">
        <h1>{title}</h1>
        <p>Sign in to continue.</p>
        <a className="button-primary" href="/login">Sign in</a>
      </main>
    );
  }
  if (state.status === "forbidden") {
    return (
      <main className="portal-page">
        <h1>{title}</h1>
        <p role="alert">This area is not available for your account.</p>
        <a href="/">Back to OSS</a>
      </main>
    );
  }

  async function signOut() {
    await logout().catch(() => undefined);
    window.location.assign("/login");
  }

  return (
    <main className="portal-page">
      <header className="portal-header">
        <div>
          <strong>{title}</strong>
          <span>{state.user.fullName}</span>
        </div>
        <button type="button" className="portal-link" onClick={() => void signOut()}>Sign out</button>
      </header>
      {children(state.user)}
    </main>
  );
}
