import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, errorMessage, rupees } from "../../api/api-client";
import {
  deliveryApi,
  type AvailableRoute,
  type AvailabilityStatus,
  type ClaimedRoute,
  type DeliveryProfile,
  type DeliveryProfileInput,
  type RouteStop,
} from "../../api/portal-api";
import { PortalShell } from "../../app/PortalShell";
import { NotificationsList } from "../business/NotificationsList";
import { monthlyApi, type MonthlyStop } from "../../api/monthly-api";
import { codApi, type CodBalance, type DeliveryEarnings } from "../../api/cod-api";
import { RouteMap } from "../../ui/maps/RouteMap";

const nextStatus: Record<string, string | undefined> = {
  accepted: "reaching_pickup",
  reaching_pickup: "arrived_pickup",
  arrived_pickup: "picked_up",
  picked_up: "on_the_way",
  on_the_way: "reaching_customer",
  reaching_customer: "delivered",
};

const stepLabel: Record<string, string> = {
  accepted: "Accepted",
  reaching_pickup: "Heading to store",
  arrived_pickup: "Arrived at store",
  picked_up: "Picked up orders",
  on_the_way: "On the way",
  reaching_customer: "Arrived at customer",
  delivered: "Delivered",
  failed: "Could not deliver",
  cancelled: "Cancelled",
  returned: "Returned",
};

const finished = new Set(["delivered", "failed", "cancelled", "returned"]);

export function DeliveryPage() {
  return (
    <PortalShell title="Delivery partner" allowedRoles={["delivery_boy"]}>
      {() => (
        <>
          <NotificationsList />
          <DeliveryWorkspace />
        </>
      )}
    </PortalShell>
  );
}

type AgentState = "loading" | "needs-profile" | "pending" | "ready";

function DeliveryWorkspace() {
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

  if (error) return <p role="alert" className="oss-alert oss-alert-error">{error}</p>;
  if (state === "loading") return <p role="status" className="oss-muted">Loading…</p>;
  if (state === "needs-profile") return <ProfileForm onSaved={() => void probe()} />;
  if (state === "pending") {
    return (
      <section className="oss-card" style={{ maxWidth: 560, margin: "24px auto" }}>
        <h2 style={{ marginTop: 0 }}>Verification in progress</h2>
        <p className="oss-muted">OSS is reviewing your delivery profile. You can go online and claim routes once it is approved.</p>
      </section>
    );
  }
  return (
    <>
      <Captain initialAvailability={profile?.availability ?? "offline"} name={profile?.fullName ?? ""} />
      <CashBalance />
      <EarningsCard />
      <MonthlyStops />
    </>
  );
}

/** Cash collected at the door that this delivery boy still has to hand in to OSS. */
function CashBalance() {
  const [balance, setBalance] = useState<CodBalance | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    codApi.myBalance()
      .then(setBalance)
      .catch((caught) => setError(errorMessage(caught, "Your cash balance could not be loaded.")));
  }, []);

  return (
    <section className="oss-card" style={{ maxWidth: 680, margin: "24px auto", display: "grid", gap: 8 }}>
      <h2 style={{ marginTop: 0 }}>Cash to hand in to OSS</h2>
      {error && <p role="alert" className="oss-alert oss-alert-error">{error}</p>}
      {balance && (
        <>
          <p><strong>{rupees(balance.balanceMinor)}</strong> <span className="oss-muted">collected {rupees(balance.collectedMinor)} · handed in {rupees(balance.submittedMinor)}</span></p>
          {balance.entries.slice(0, 10).map((entry, index) => (
            <p key={index} className="oss-muted" style={{ margin: 0 }}>
              {entry.kind === "collected" ? "Collected" : "Handed in"} {rupees(Number(entry.amount_minor))}{entry.order_number ? ` · ${entry.order_number}` : ""}
            </p>
          ))}
        </>
      )}
    </section>
  );
}

/** Delivery fees OSS owes this partner, split into paid and still pending. */
function EarningsCard() {
  const [earnings, setEarnings] = useState<DeliveryEarnings | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    codApi.myEarnings()
      .then(setEarnings)
      .catch((caught) => setError(errorMessage(caught, "Your earnings could not be loaded.")));
  }, []);

  return (
    <section className="oss-card" style={{ maxWidth: 680, margin: "24px auto", display: "grid", gap: 8 }} aria-labelledby="earnings-title">
      <h2 id="earnings-title" style={{ marginTop: 0 }}>Your earnings</h2>
      {error && <p role="alert" className="oss-alert oss-alert-error">{error}</p>}
      {earnings && (
        <>
          <p><strong>{rupees(earnings.earnedMinor)}</strong> <span className="oss-muted">earned · paid {rupees(earnings.paidMinor)} · pending {rupees(earnings.pendingMinor)}</span></p>
          {earnings.entries.length === 0 && <p className="oss-muted">No delivery fees yet. They appear here once a delivery is completed.</p>}
          {earnings.entries.slice(0, 10).map((entry, index) => (
            <p key={index} className="oss-muted" style={{ margin: 0 }}>
              {rupees(Number(entry.amount_minor))} · {entry.status}{entry.order_number ? ` · ${entry.order_number}` : ""} · {new Date(entry.created_at).toLocaleDateString("en-IN")}
            </p>
          ))}
        </>
      )}
    </section>
  );
}

/** Monthly-order stops named to this delivery boy. Marking one delivered records the payout for it. */
function MonthlyStops() {
  const [stops, setStops] = useState<MonthlyStop[] | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  function load() {
    monthlyApi.assignedToMe()
      .then((result) => setStops(result.items))
      .catch((caught) => setError(errorMessage(caught, "Monthly stops could not be loaded.")));
  }

  useEffect(load, []);

  async function delivered(stopId: string) {
    setBusyId(stopId);
    setError("");
    try {
      await monthlyApi.delivered(stopId);
      load();
    } catch (caught) {
      setError(errorMessage(caught, "The stop could not be marked delivered."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="oss-card" style={{ maxWidth: 680, margin: "24px auto", display: "grid", gap: 10 }}>
      <h2 style={{ marginTop: 0 }}>Monthly stops</h2>
      {error && <p role="alert" className="oss-alert oss-alert-error">{error}</p>}
      {stops === null && <p className="oss-muted">Loading…</p>}
      {stops?.length === 0 && <p className="oss-muted">No monthly stops are assigned to you.</p>}
      {stops?.map((stop) => (
        <div key={stop.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", borderBottom: "1px solid #e8e4da", padding: "8px 0" }}>
          <span>{stop.scheduled_date} · {stop.order_number}<br /><span className="oss-muted">{stop.delivery_address}</span></span>
          <button type="button" className="oss-btn oss-btn-primary" disabled={busyId === stop.id || stop.payment_status !== "paid"}
            title={stop.payment_status !== "paid" ? "Waiting for the OSS payment" : ""}
            onClick={() => void delivered(stop.id)}>
            Mark delivered
          </button>
        </div>
      ))}
    </section>
  );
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
    <section className="oss-card" style={{ maxWidth: 680, margin: "24px auto", display: "grid", gap: 14 }}>
      <h2 style={{ margin: 0 }}>Become a delivery partner</h2>
      <p className="oss-muted" style={{ margin: 0 }}>OSS reviews every profile before you can go online. Add your details once.</p>
      {error && <p role="alert" className="oss-alert oss-alert-error">{error}</p>}
      <form className="oss-form-grid" onSubmit={save}>
        <label className="oss-field">Full name<input name="fullName" required /></label>
        <label className="oss-field">Phone<input name="phone" placeholder="+91…" /></label>
        <label className="oss-field oss-wide">Home address<input name="address" /></label>
        <label className="oss-field">Vehicle<select name="vehicleType" defaultValue="bike">
          <option value="bike">Bike</option>
          <option value="scooter">Scooter</option>
          <option value="cycle">Cycle</option>
          <option value="van">Van</option>
        </select></label>
        <label className="oss-field">Vehicle registration<input name="vehicleRegistration" /></label>
        <label className="oss-field">Driving licence number<input name="licenceNumber" /></label>
        <label className="oss-field">Emergency contact<input name="emergencyContact" /></label>
        <button type="submit" className="oss-btn oss-btn-primary">Submit for review</button>
      </form>
    </section>
  );
}

function Captain({ initialAvailability, name }: { initialAvailability: AvailabilityStatus; name: string }) {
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
    setError("");
    try {
      await deliveryApi.setAvailability(next);
      setAvailability(next);
    } catch (caught) {
      setError(errorMessage(caught, "Could not change your status."));
    }
  }

  async function claim(routeId: string) {
    setError("");
    setNotice("");
    try {
      await deliveryApi.claimRoute(routeId);
      setNotice("Route accepted. Collect every order on it, then deliver each stop.");
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Could not accept this route."));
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

  const activeStop = mine.flatMap((route) => route.stops).find((stop) => !finished.has(stop.status));
  const busy = mine.length > 0;

  return (
    <div className="oss-captain">
      {error && <p role="alert" className="oss-alert oss-alert-error">{error}</p>}
      {notice && <p role="status" className="oss-alert oss-alert-success">{notice}</p>}

      <section className={`oss-online ${availability === "online" ? "on" : ""}`} aria-label="Your status">
        <div>
          <h2>{availability === "online" ? "You're online" : "You're offline"}</h2>
          <p>{name ? `Hi ${name.split(" ")[0]}. ` : ""}{availability === "online" ? "Open routes near you are visible." : "Go online to see open routes."}</p>
        </div>
        <button
          type="button"
          className={`oss-switch ${availability === "online" ? "on" : ""}`}
          role="switch"
          aria-checked={availability === "online"}
          aria-label="Go online"
          disabled={busy}
          onClick={() => void goOnline(availability === "online" ? "offline" : "online")}
        />
      </section>

      {activeStop && <LiveLocation assignmentId={activeStop.id} />}

      {mine.map((route) => (
        <section key={route.id} className="oss-card">
          <div className="oss-page-head" style={{ marginBottom: 6 }}>
            <h2 style={{ margin: 0, fontSize: 18 }}>Current trip · {route.businessName}</h2>
            <span className="oss-pill">Pincode {route.pinCode}</span>
          </div>
          <RouteMap pickup={route.pickup} stops={route.stops} />
          {route.stops.map((stop, index) => (
            <StopStep
              key={stop.id}
              index={index}
              stop={stop}
              isCurrent={stop.id === activeStop?.id}
              onAdvance={(status) => void advance(stop.id, status)}
            />
          ))}
        </section>
      ))}

      <section className="oss-card">
        <h2 style={{ marginTop: 0, fontSize: 18 }}>Open routes</h2>
        {!routes.length && <div className="oss-empty">No open routes right now. Orders group into routes by store and pincode as customers check out.</div>}
        {routes.map((route) => (
          <div key={route.id} className="oss-row" style={{ alignItems: "center" }}>
            <span>
              <strong>{route.businessName}</strong>
              <span className="oss-muted"> · pincode {route.pinCode} · {route.stopCount} stop{route.stopCount === 1 ? "" : "s"}</span>
            </span>
            <span><strong>Collect {rupees(route.codTotalMinor)}</strong></span>
            <button type="button" className="oss-btn oss-btn-primary" disabled={availability === "offline" || busy} onClick={() => void claim(route.id)}>
              Accept route
            </button>
          </div>
        ))}
      </section>
    </div>
  );
}

function StopStep({
  index,
  stop,
  isCurrent,
  onAdvance,
}: {
  index: number;
  stop: RouteStop;
  isCurrent: boolean;
  onAdvance: (status: string) => void;
}) {
  const next = nextStatus[stop.status];
  const done = stop.status === "delivered";
  return (
    <div className="oss-trip-step">
      <span className={`oss-trip-dot ${done ? "done" : isCurrent ? "current" : ""}`} aria-hidden="true" />
      <div style={{ flex: 1 }}>
        <strong>Stop {index + 1}: {stop.deliveryAddress}</strong>
        <div className="oss-muted" style={{ fontSize: 13 }}>
          {stepLabel[stop.status] ?? stop.status} · Collect {rupees(stop.codAmountMinor)} cash{stop.groupLabel ? ` · Group ${stop.groupLabel}` : ""}
        </div>
        {isCurrent && (
          <div className="oss-actions" style={{ justifyContent: "flex-start", marginTop: 8 }}>
            {next && <button type="button" className="oss-btn oss-btn-primary" onClick={() => onAdvance(next)}>{stepLabel[next]}</button>}
            {!finished.has(stop.status) && (
              <button type="button" className="oss-btn oss-btn-outline" onClick={() => onAdvance("failed")}>Could not deliver</button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Shares this phone's position with the trip's current stop while it is in progress. */
function LiveLocation({ assignmentId }: { assignmentId: string }) {
  const [status, setStatus] = useState<"starting" | "live" | "unavailable">("starting");
  const lastSent = useRef(0);

  useEffect(() => {
    if (!("geolocation" in navigator)) {
      setStatus("unavailable");
      return;
    }
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const now = Date.now();
        if (now - lastSent.current < 15000) return;
        lastSent.current = now;
        setStatus("live");
        deliveryApi.sendLocation(assignmentId, {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracyM: position.coords.accuracy || null,
        }).catch(() => setStatus("unavailable"));
      },
      () => setStatus("unavailable"),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [assignmentId]);

  return (
    <div className="oss-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
      <span className={`oss-live ${status === "live" ? "" : "off"}`}>
        {status === "live" ? "Sharing live location with this trip" : status === "starting" ? "Waiting for GPS…" : "Location unavailable — allow location access for OSS"}
      </span>
    </div>
  );
}
