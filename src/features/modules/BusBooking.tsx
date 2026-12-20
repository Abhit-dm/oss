import { useEffect, useState, type FormEvent } from "react";
import { apiRequest, rupees } from "../../api/api-client";
import {
  BusinessPicker,
  Feedback,
  Field,
  ModulePage,
  NoBusinessNotice,
  formatDateTime,
  localToIso,
  rupeesToMinor,
  useAction,
  useOwnedBusinesses,
} from "./moduleKit";

type Schedule = {
  id: string;
  departure_at: string;
  arrival_at: string;
  operator_name: string;
  display_name: string;
  bus_type: string;
  origin: string;
  destination: string;
};

type Seat = { id: string; seat_code: string; seat_type: string; fare_minor: string | number; state: "available" | "held" | "booked" | "unavailable" };

const maxSeatsPerBooking = 6;

export function BusBookingPage() {
  const owned = useOwnedBusinesses();
  return (
    <ModulePage title="Bus booking" lead="Find a bus between two towns and book seats, or manage your own buses.">
      <BookTickets />
      <section style={{ marginTop: "var(--space-8)" }} aria-labelledby="operator-heading">
        <h2 id="operator-heading" style={{ fontSize: "var(--text-h2)", marginBottom: "var(--space-4)" }}>Run your buses</h2>
        {owned.loading && <p role="status">Loading…</p>}
        {!owned.loading && !owned.businessId && <NoBusinessNotice error="Set up a business to run buses. You can still book seats above." />}
        {owned.businessId && (
          <>
            <BusinessPicker businesses={owned.businesses} value={owned.businessId} onChange={owned.setBusinessId} />
            <OperatorWorkspace businessId={owned.businessId} />
          </>
        )}
      </section>
    </ModulePage>
  );
}

function BookTickets() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [results, setResults] = useState<Schedule[] | null>(null);
  const [searchError, setSearchError] = useState("");
  const [chosen, setChosen] = useState<Schedule | null>(null);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearchError("");
    setChosen(null);
    try {
      const params = new URLSearchParams({ from: from.trim(), to: to.trim(), date });
      const data = await apiRequest<{ items: Schedule[] }>(`/bus-schedules/search?${params.toString()}`);
      setResults(data.items);
    } catch (caught) {
      setSearchError(caught instanceof Error ? caught.message : "The search could not be completed.");
    }
  }

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)" }}>
      <h2 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Book a seat</h2>
      <form className="oss-form-grid" onSubmit={search} style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
        <Field label="From"><input className="oss-input" required value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
        <Field label="To"><input className="oss-input" required value={to} onChange={(event) => setTo(event.target.value)} /></Field>
        <Field label="Date"><input className="oss-input" type="date" required value={date} onChange={(event) => setDate(event.target.value)} /></Field>
        <button className="oss-btn oss-btn-primary" type="submit" style={{ alignSelf: "end" }}>Search buses</button>
      </form>
      <Feedback error={searchError} />
      {results && !results.length && <p className="oss-muted" style={{ marginTop: "var(--space-4)" }}>No published buses on this route for that day.</p>}
      {results && results.length > 0 && (
        <ul className="oss-role-list" style={{ marginTop: "var(--space-5)" }}>
          {results.map((schedule) => (
            <li key={schedule.id} className="oss-card" style={{ padding: "var(--space-4)", display: "flex", justifyContent: "space-between", gap: "var(--space-4)", flexWrap: "wrap", alignItems: "center" }}>
              <div>
                <strong>{schedule.operator_name} · {schedule.display_name}</strong>
                <p className="oss-muted">{schedule.origin} → {schedule.destination} · {formatDateTime(schedule.departure_at)} · {schedule.bus_type}</p>
              </div>
              <button className="oss-btn oss-btn-outline" type="button" onClick={() => setChosen(schedule)}>
                {chosen?.id === schedule.id ? "Choosing seats" : "Choose seats"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {chosen && <SeatPicker schedule={chosen} />}
    </section>
  );
}

function SeatPicker({ schedule }: { schedule: Schedule }) {
  const [seats, setSeats] = useState<Seat[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [holdTokens, setHoldTokens] = useState<string[] | null>(null);
  const [passengers, setPassengers] = useState<Record<string, { fullName: string; age: string; gender: string; phone: string }>>({});
  const [bookedRef, setBookedRef] = useState("");
  const action = useAction();

  async function loadSeats() {
    try {
      const data = await apiRequest<{ items: Seat[] }>(`/bus-schedules/${schedule.id}/seats`);
      setSeats(data.items);
    } catch (caught) {
      action.setError(caught instanceof Error ? caught.message : "The seats could not be loaded.");
    }
  }

  useEffect(() => {
    setSelected([]);
    setHoldTokens(null);
    setBookedRef("");
    void loadSeats();
  }, [schedule.id]);

  function toggle(seat: Seat) {
    if (seat.state !== "available") return;
    setSelected((current) => {
      if (current.includes(seat.id)) return current.filter((id) => id !== seat.id);
      if (current.length >= maxSeatsPerBooking) return current;
      return [...current, seat.id];
    });
  }

  const selectedSeats = seats.filter((seat) => selected.includes(seat.id));
  const totalMinor = selectedSeats.reduce((sum, seat) => sum + Number(seat.fare_minor), 0);

  function hold() {
    void action.run(async () => {
      const data = await apiRequest<{ holdTokens: string[] }>(`/bus-schedules/${schedule.id}/holds`, {
        method: "POST",
        body: JSON.stringify({ seatIds: selected }),
      });
      setHoldTokens(data.holdTokens);
      setPassengers(Object.fromEntries(selected.map((id) => [id, { fullName: "", age: "", gender: "", phone: "" }])));
      return "Seats held for 10 minutes. Enter the passenger details to confirm.";
    }, "These seats could not be held. Please choose again.");
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!holdTokens) return;
    void action.run(async () => {
      const data = await apiRequest<{ bookingNumber?: string; bookingId?: string; id?: string }>("/bus-bookings/confirm", {
        method: "POST",
        body: JSON.stringify({
          holdTokens,
          passengers: selected.map((seatId) => {
            const person = passengers[seatId]!;
            return {
              seatId,
              fullName: person.fullName.trim(),
              age: person.age ? Number(person.age) : null,
              gender: person.gender || null,
              phone: person.phone.trim() || null,
            };
          }),
        }),
      });
      setBookedRef(data.bookingNumber ?? data.bookingId ?? data.id ?? "confirmed");
      setHoldTokens(null);
      setSelected([]);
      await loadSeats();
      return "Your seats are booked.";
    }, "The booking could not be confirmed. Your held seats may have expired.");
  }

  return (
    <div style={{ marginTop: "var(--space-6)" }}>
      <h3 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-3)" }}>Seats on {schedule.display_name}</h3>
      <div role="group" aria-label="Seats" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(56px, 1fr))", gap: 8, maxWidth: 360 }}>
        {seats.map((seat) => {
          const isSelected = selected.includes(seat.id);
          return (
            <button
              key={seat.id}
              type="button"
              className={isSelected ? "oss-btn oss-btn-primary" : "oss-btn oss-btn-outline"}
              disabled={seat.state !== "available" || Boolean(holdTokens)}
              aria-pressed={isSelected}
              onClick={() => toggle(seat)}
              style={{ minHeight: 44, padding: 0, fontSize: 12 }}
            >
              {seat.seat_code}
              <span className="oss-sr-only"> {seat.state}</span>
            </button>
          );
        })}
      </div>
      <p className="oss-muted" style={{ marginTop: "var(--space-3)" }}>
        Grey seats are booked or held. You can pick up to {maxSeatsPerBooking} seats.
      </p>
      {!holdTokens && selected.length > 0 && (
        <div style={{ marginTop: "var(--space-4)", display: "flex", gap: "var(--space-4)", alignItems: "center", flexWrap: "wrap" }}>
          <strong>{selected.length} seat{selected.length > 1 ? "s" : ""} · {rupees(totalMinor)}</strong>
          <button className="oss-btn oss-btn-primary" type="button" disabled={action.busy} onClick={hold}>
            {action.busy ? "Holding…" : "Hold seats"}
          </button>
        </div>
      )}
      {holdTokens && (
        <form onSubmit={confirm} className="oss-form-grid" style={{ marginTop: "var(--space-5)" }}>
          {selectedSeats.map((seat) => (
            <fieldset key={seat.id} className="oss-card" style={{ padding: "var(--space-4)", border: "1px solid var(--color-border)" }}>
              <legend>Seat {seat.seat_code}</legend>
              <div className="oss-form-grid">
                <Field label="Passenger name">
                  <input className="oss-input" required value={passengers[seat.id]?.fullName ?? ""} onChange={(event) => setPassengers((current) => ({ ...current, [seat.id]: { ...current[seat.id]!, fullName: event.target.value } }))} />
                </Field>
                <Field label="Age">
                  <input className="oss-input" inputMode="numeric" value={passengers[seat.id]?.age ?? ""} onChange={(event) => setPassengers((current) => ({ ...current, [seat.id]: { ...current[seat.id]!, age: event.target.value } }))} />
                </Field>
                <Field label="Phone">
                  <input className="oss-input" inputMode="tel" value={passengers[seat.id]?.phone ?? ""} onChange={(event) => setPassengers((current) => ({ ...current, [seat.id]: { ...current[seat.id]!, phone: event.target.value } }))} />
                </Field>
              </div>
            </fieldset>
          ))}
          <Feedback error={action.error} notice={action.notice} />
          <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy} style={{ justifySelf: "start" }}>
            {action.busy ? "Confirming…" : `Confirm and pay ${rupees(totalMinor)} on the bus`}
          </button>
        </form>
      )}
      {!holdTokens && bookedRef && <Feedback notice={`Booking ${bookedRef} confirmed. Pay the driver or conductor when you board.`} />}
      {!holdTokens && !bookedRef && (action.error || action.notice) && <Feedback error={action.error} notice={action.notice} />}
    </div>
  );
}

function OperatorWorkspace({ businessId }: { businessId: string }) {
  const [operatorId, setOperatorId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    try {
      const data = await apiRequest<{ items: { id: string }[] }>(`/bus-operators?businessId=${businessId}`);
      setOperatorId(data.items[0]?.id ?? null);
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load your bus operator.");
    } finally {
      setLoaded(true);
    }
  }

  useEffect(() => {
    setLoaded(false);
    void load();
  }, [businessId]);

  if (!loaded) return <p role="status">Loading…</p>;
  if (!operatorId) return <OperatorSetup businessId={businessId} onCreated={load} error={error} />;
  return <OperatorInventory operatorId={operatorId} />;
}

function OperatorSetup({ businessId, onCreated, error }: { businessId: string; onCreated: () => Promise<void>; error: string }) {
  const [operatorName, setOperatorName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const action = useAction();

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      await apiRequest<{ id: string }>("/bus-operators", {
        method: "POST",
        body: JSON.stringify({ businessId, operatorName: operatorName.trim(), contactPhone: contactPhone.trim() || null }),
      });
      await onCreated();
      return "Bus operator created. Add your buses next.";
    }, "The operator could not be created.");
  }

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)" }}>
      <p className="oss-muted" style={{ marginBottom: "var(--space-4)" }}>Create your bus operator once. Then add buses, routes and schedules.</p>
      <Feedback error={error || action.error} notice={action.notice} />
      <form className="oss-form-grid" onSubmit={create}>
        <Field label="Operator name"><input className="oss-input" required value={operatorName} onChange={(event) => setOperatorName(event.target.value)} /></Field>
        <Field label="Contact phone"><input className="oss-input" inputMode="tel" value={contactPhone} onChange={(event) => setContactPhone(event.target.value)} /></Field>
        <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy} style={{ justifySelf: "start" }}>Create operator</button>
      </form>
    </section>
  );
}

type Inventory = {
  buses: { id: string; registration_number: string; display_name: string; bus_type: string; capacity: number }[];
  routes: { id: string; name: string; origin: string; destination: string }[];
  schedules: { id: string; status: string; departure_at: string; origin: string; destination: string; display_name: string }[];
};

function OperatorInventory({ operatorId }: { operatorId: string }) {
  const [inventory, setInventory] = useState<Inventory>({ buses: [], routes: [], schedules: [] });
  const [loadError, setLoadError] = useState("");

  async function load() {
    try {
      setInventory(await apiRequest<Inventory>(`/bus-operators/${operatorId}/inventory`));
      setLoadError("");
    } catch (caught) {
      setLoadError(caught instanceof Error ? caught.message : "Could not load your buses.");
    }
  }

  useEffect(() => {
    void load();
  }, [operatorId]);

  return (
    <>
      <Feedback error={loadError} />
      <section className="oss-kpis" aria-label="Bus totals" style={{ marginBottom: "var(--space-6)" }}>
        <div className="oss-kpi"><span>Buses</span><strong>{inventory.buses.length}</strong></div>
        <div className="oss-kpi"><span>Routes</span><strong>{inventory.routes.length}</strong></div>
        <div className="oss-kpi"><span>Scheduled trips</span><strong>{inventory.schedules.length}</strong></div>
      </section>
      <div className="oss-admin-two">
        <AddBus operatorId={operatorId} onChanged={load} />
        <AddRoute operatorId={operatorId} onChanged={load} />
      </div>
      <div className="oss-admin-two" style={{ marginTop: "var(--space-5)" }}>
        <AddSchedule operatorId={operatorId} buses={inventory.buses} routes={inventory.routes} onChanged={load} />
        <section className="oss-card" style={{ padding: "var(--space-6)" }}>
          <h3 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Scheduled trips</h3>
          {!inventory.schedules.length && <p className="oss-muted">No trips yet.</p>}
          {inventory.schedules.map((schedule) => (
            <p key={schedule.id}>{formatDateTime(schedule.departure_at)} · {schedule.origin} → {schedule.destination} · {schedule.display_name} · <span className="oss-pill">{schedule.status}</span></p>
          ))}
        </section>
      </div>
    </>
  );
}

function AddBus({ operatorId, onChanged }: { operatorId: string; onChanged: () => Promise<void> }) {
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busType, setBusType] = useState("AC sleeper");
  const [rows, setRows] = useState("8");
  const [fare, setFare] = useState("");
  const action = useAction();

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      const rowCount = Math.min(40, Math.max(1, Number(rows) || 1));
      const fareMinor = rupeesToMinor(fare) ?? 0;
      const created = await apiRequest<{ id: string }>(`/bus-operators/${operatorId}/buses`, {
        method: "POST",
        body: JSON.stringify({
          registrationNumber: registrationNumber.trim().toUpperCase(),
          displayName: displayName.trim(),
          busType,
          capacity: rowCount * 4,
          amenities: [],
          seatLayout: {},
        }),
      });
      const seats: Array<Record<string, unknown>> = [];
      for (let row = 1; row <= rowCount; row += 1) {
        ["A", "B", "C", "D"].forEach((letter, column) => {
          seats.push({
            seatCode: `${row}${letter}`,
            seatType: busType.toLowerCase().includes("sleeper") ? "sleeper" : "seater",
            berth: null,
            rowNumber: row,
            columnNumber: column + 1,
            available: true,
            fareMinor,
          });
        });
      }
      await apiRequest<void>(`/buses/${created.id}/seats`, { method: "POST", body: JSON.stringify({ seats }) });
      setRegistrationNumber("");
      setDisplayName("");
      await onChanged();
      return `${displayName.trim()} added with ${seats.length} seats.`;
    }, "The bus could not be added.");
  }

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)" }}>
      <h3 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Add a bus</h3>
      <Feedback error={action.error} notice={action.notice} />
      <form className="oss-form-grid" onSubmit={add}>
        <Field label="Registration number"><input className="oss-input" required value={registrationNumber} onChange={(event) => setRegistrationNumber(event.target.value)} /></Field>
        <Field label="Display name"><input className="oss-input" required value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></Field>
        <Field label="Bus type">
          <select className="oss-input" value={busType} onChange={(event) => setBusType(event.target.value)}>
            {["AC sleeper", "Non-AC sleeper", "AC seater", "Non-AC seater"].map((type) => <option key={type} value={type}>{type}</option>)}
          </select>
        </Field>
        <Field label="Seat rows (4 seats each)" hint="Up to 40 rows.">
          <input className="oss-input" inputMode="numeric" value={rows} onChange={(event) => setRows(event.target.value)} />
        </Field>
        <Field label="Fare per seat (₹)"><input className="oss-input" inputMode="decimal" required value={fare} onChange={(event) => setFare(event.target.value)} /></Field>
        <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy} style={{ justifySelf: "start" }}>{action.busy ? "Adding…" : "Add bus"}</button>
      </form>
    </section>
  );
}

function AddRoute({ operatorId, onChanged }: { operatorId: string; onChanged: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [minutes, setMinutes] = useState("");
  const action = useAction();

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      const duration = Math.max(1, Number(minutes) || 0);
      await apiRequest<{ id: string }>(`/bus-operators/${operatorId}/routes`, {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          origin: origin.trim(),
          destination: destination.trim(),
          durationMinutes: duration,
          stops: [
            { name: origin.trim(), stopType: "origin", offsetMinutes: 0 },
            { name: destination.trim(), stopType: "destination", offsetMinutes: duration },
          ],
        }),
      });
      setName("");
      await onChanged();
      return `Route ${name.trim()} added.`;
    }, "The route could not be added.");
  }

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)" }}>
      <h3 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Add a route</h3>
      <Feedback error={action.error} notice={action.notice} />
      <form className="oss-form-grid" onSubmit={add}>
        <Field label="Route name"><input className="oss-input" required value={name} onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="From"><input className="oss-input" required value={origin} onChange={(event) => setOrigin(event.target.value)} /></Field>
        <Field label="To"><input className="oss-input" required value={destination} onChange={(event) => setDestination(event.target.value)} /></Field>
        <Field label="Journey time (minutes)"><input className="oss-input" inputMode="numeric" required value={minutes} onChange={(event) => setMinutes(event.target.value)} /></Field>
        <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy} style={{ justifySelf: "start" }}>{action.busy ? "Adding…" : "Add route"}</button>
      </form>
    </section>
  );
}

function AddSchedule({
  operatorId,
  buses,
  routes,
  onChanged,
}: {
  operatorId: string;
  buses: Inventory["buses"];
  routes: Inventory["routes"];
  onChanged: () => Promise<void>;
}) {
  const [routeId, setRouteId] = useState("");
  const [busId, setBusId] = useState("");
  const [departure, setDeparture] = useState("");
  const [arrival, setArrival] = useState("");
  const [publish, setPublish] = useState(true);
  const action = useAction();
  const ready = buses.length > 0 && routes.length > 0;

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      if (new Date(arrival) <= new Date(departure)) throw new Error("The bus must arrive after it leaves.");
      await apiRequest<{ id: string }>(`/bus-operators/${operatorId}/schedules`, {
        method: "POST",
        body: JSON.stringify({
          routeId,
          busId,
          departureAt: localToIso(departure),
          arrivalAt: localToIso(arrival),
          publish,
        }),
      });
      await onChanged();
      return publish ? "Trip published. Customers can book it now." : "Trip saved as a draft.";
    }, "The trip could not be scheduled.");
  }

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)" }}>
      <h3 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Schedule a trip</h3>
      {!ready && <p className="oss-muted" style={{ marginBottom: "var(--space-4)" }}>Add a bus and a route first.</p>}
      <Feedback error={action.error} notice={action.notice} />
      <form className="oss-form-grid" onSubmit={add}>
        <Field label="Route">
          <select className="oss-input" required value={routeId} onChange={(event) => setRouteId(event.target.value)}>
            <option value="">Choose a route</option>
            {routes.map((route) => <option key={route.id} value={route.id}>{route.name} ({route.origin} → {route.destination})</option>)}
          </select>
        </Field>
        <Field label="Bus">
          <select className="oss-input" required value={busId} onChange={(event) => setBusId(event.target.value)}>
            <option value="">Choose a bus</option>
            {buses.map((bus) => <option key={bus.id} value={bus.id}>{bus.display_name} ({bus.registration_number})</option>)}
          </select>
        </Field>
        <Field label="Leaves"><input className="oss-input" type="datetime-local" required value={departure} onChange={(event) => setDeparture(event.target.value)} /></Field>
        <Field label="Arrives"><input className="oss-input" type="datetime-local" required value={arrival} onChange={(event) => setArrival(event.target.value)} /></Field>
        <label className="oss-field" style={{ gridTemplateColumns: "auto 1fr", alignItems: "center" }}>
          <input type="checkbox" checked={publish} onChange={(event) => setPublish(event.target.checked)} />
          <span>Publish now so customers can book</span>
        </label>
        <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy || !ready} style={{ justifySelf: "start" }}>{action.busy ? "Saving…" : "Save trip"}</button>
      </form>
    </section>
  );
}
