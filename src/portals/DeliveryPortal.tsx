import { useEffect, useState, type FormEvent } from "react";
import { ApiError, errorMessage, rupees } from "../api-client";
import {
  deliveryApi,
  type AvailableRoute,
  type AvailabilityStatus,
  type ClaimedRoute,
  type DeliveryProfile,
  type DeliveryProfileInput,
} from "../portal-api";
import { PortalShell } from "./PortalShell";

const nextStatus: Record<string, string | undefined> = {
  accepted: "reaching_pickup",
  reaching_pickup: "arrived_pickup",
  arrived_pickup: "picked_up",
  picked_up: "on_the_way",
  on_the_way: "reaching_customer",
  reaching_customer: "delivered",
};

const stepLabel: Record<string, string> = {
  reaching_pickup: "Heading to store",
  arrived_pickup: "Arrived at store",
  picked_up: "Picked up orders",
  on_the_way: "On the way",
  reaching_customer: "Arrived at customer",
  delivered: "Delivered",
};

export function DeliveryPortalPage() {
  return (
    <PortalShell title="Delivery partner" allowedRoles={["delivery_boy"]}>
      {() => <DeliveryDashboard />}
    </PortalShell>
  );
}

type AgentState = "loading" | "needs-profile" | "pending" | "ready";

function DeliveryDashboard() {
  const [state, setState] = useState<AgentState>("loading");
  const [profile, setProfile] = useState<DeliveryProfile | null>(null);
  const [error, setError] = useState("");

  async function probe() {
    try {
      const current = await deliveryApi.profile();
      setProfile(current);
      setState(current.approvalStatus === "approved" ? "ready" : "pending");
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "PROFILE_REQUIRED") setState("needs-profile");
      else setError(errorMessage(caught, "Could not load your delivery account."));
    }
  }

  useEffect(() => {
    void probe();
  }, []);

  if (error) return <p role="alert" className="portal-error">{error}</p>;
  if (state === "loading") return <p role="status">Loading…</p>;
  if (state === "needs-profile") return <ProfileForm onSaved={() => void probe()} />;
  if (state === "pending") {
    return (
      <section className="portal-card">
        <h2>Verification in progress</h2>
        <p>Your delivery profile is with OSS for review. You can claim routes once it is approved.</p>
      </section>
    );
  }
  return <WorkBoard initialAvailability={profile?.availability ?? "offline"} />;
}

function ProfileForm({ onSaved }: { onSaved: () => void }) {
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input: DeliveryProfileInput = {
      fullName: String(form.get("fullName")),
      phone: String(form.get("phone")) || null,
      address: String(form.get("address")) || null,
      vehicleType: String(form.get("vehicleType")) || null,
      vehicleRegistration: String(form.get("vehicleRegistration")) || null,
      licenceNumber: String(form.get("licenceNumber")) || null,
      emergencyContact: String(form.get("emergencyContact")) || null,
    };
    try {
      await deliveryApi.createProfile(input);
      onSaved();
    } catch (caught) {
      setError(errorMessage(caught, "Could not save your profile."));
    }
  }

  return (
    <section className="portal-card">
      <h2>Register as a delivery partner</h2>
      <p>Your profile is reviewed by OSS before you can go online and claim routes.</p>
      {error && <p role="alert" className="portal-error">{error}</p>}
      <form className="portal-form" onSubmit={save}>
        <input name="fullName" placeholder="Full name" required />
        <input name="phone" placeholder="Phone (+91…)" />
        <input name="address" placeholder="Home address" />
        <select name="vehicleType" defaultValue="bike">
          <option value="bike">Bike</option>
          <option value="scooter">Scooter</option>
          <option value="cycle">Cycle</option>
          <option value="van">Van</option>
        </select>
        <input name="vehicleRegistration" placeholder="Vehicle registration" />
        <input name="licenceNumber" placeholder="Driving licence number" />
        <input name="emergencyContact" placeholder="Emergency contact" />
        <button type="submit">Submit for review</button>
      </form>
    </section>
  );
}

function WorkBoard({ initialAvailability }: { initialAvailability: AvailabilityStatus }) {
  const [availability, setAvailability] = useState<AvailabilityStatus>(initialAvailability);
  const [routes, setRoutes] = useState<AvailableRoute[]>([]);
  const [mine, setMine] = useState<ClaimedRoute[]>([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function refresh() {
    try {
      const [open, claimed] = await Promise.all([deliveryApi.availableRoutes(), deliveryApi.myRoutes()]);
      setRoutes(open);
      setMine(claimed);
    } catch (caught) {
      setError(errorMessage(caught, "Could not refresh routes."));
    }
  }

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 20000);
    return () => window.clearInterval(timer);
  }, []);

  async function goOnline(next: AvailabilityStatus) {
    try {
      await deliveryApi.setAvailability(next);
      setAvailability(next);
    } catch (caught) {
      setError(errorMessage(caught, "Could not change availability."));
    }
  }

  async function claim(routeId: string) {
    setError("");
    setNotice("");
    try {
      await deliveryApi.claimRoute(routeId);
      setNotice("Route claimed. Pick up all orders on it, then deliver each stop.");
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not claim this route."));
    }
  }

  async function advance(stopId: string, status: string) {
    setError("");
    try {
      await deliveryApi.updateStop(stopId, status);
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not update this stop."));
    }
  }

  return (
    <div className="portal-stack">
      {error && <p role="alert" className="portal-error">{error}</p>}
      {notice && <p role="status" className="portal-notice">{notice}</p>}

      <section className="portal-card">
        <h2>Availability</h2>
        <div className="portal-tabs">
          {(["online", "offline"] as const).map((option) => (
            <button key={option} type="button" className={availability === option ? "selected" : ""} onClick={() => void goOnline(option)}>
              {option === "online" ? "Online" : "Offline"}
            </button>
          ))}
        </div>
      </section>

      {mine.map((route) => (
        <section key={route.id} className="portal-card">
          <h2>Your route · {route.businessName} · {route.pinCode}</h2>
          {route.stops.map((stop, index) => (
            <div key={stop.id} className="portal-row portal-stop">
              <span>
                Stop {index + 1}: {stop.deliveryAddress}
                <small> · {stepLabel[stop.status] ?? stop.status}</small>
              </span>
              <strong>Collect {rupees(stop.codAmountMinor)}</strong>
              {nextStatus[stop.status] && (
                <button type="button" onClick={() => void advance(stop.id, nextStatus[stop.status]!)}>
                  {stepLabel[nextStatus[stop.status]!]}
                </button>
              )}
              {!["delivered", "failed", "cancelled", "returned"].includes(stop.status) && (
                <button type="button" className="portal-link" onClick={() => void advance(stop.id, "failed")}>Could not deliver</button>
              )}
            </div>
          ))}
        </section>
      ))}

      <section className="portal-card">
        <h2>Open routes near you</h2>
        {!routes.length && <p>No open routes right now. Pending orders group into routes by store and pincode.</p>}
        {routes.map((route) => (
          <div key={route.id} className="portal-row">
            <span>{route.businessName} · pincode {route.pinCode}</span>
            <span>{route.stopCount} stop{route.stopCount === 1 ? "" : "s"}</span>
            <strong>Collect {rupees(route.codTotalMinor)}</strong>
            <button type="button" disabled={availability === "offline" || mine.length > 0} onClick={() => void claim(route.id)}>
              Claim route
            </button>
          </div>
        ))}
      </section>
    </div>
  );
}
