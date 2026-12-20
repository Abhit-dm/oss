import { useEffect, useState, type FormEvent } from "react";
import { apiRequest } from "../../api/api-client";
import {
  BusinessPicker,
  Feedback,
  Field,
  ModulePage,
  NoBusinessNotice,
  formatDateTime,
  localToIso,
  useAction,
  useOwnedBusinesses,
} from "./moduleKit";

type Vehicle = { id: string; name: string; registration_number: string; category: string; status: string };
type Driver = { id: string; full_name: string; phone: string | null; employment_status?: string; availability_status?: string };
type Trip = {
  id: string;
  trip_category: string;
  pickup_location: string;
  destination_location: string;
  scheduled_start: string;
  status: string;
  vehicle_name: string;
  driver_name: string;
};

const tripStatuses = ["assigned", "accepted", "started", "in_progress", "completed", "cancelled", "failed"];

export function FleetPage() {
  const owned = useOwnedBusinesses();
  return (
    <ModulePage title="Fleet" lead="Vehicles, drivers and trips for your business.">
      {owned.loading && <p role="status">Loading…</p>}
      {!owned.loading && !owned.businessId && <NoBusinessNotice error={owned.error} />}
      {owned.businessId && (
        <>
          <BusinessPicker businesses={owned.businesses} value={owned.businessId} onChange={owned.setBusinessId} />
          <FleetWorkspace businessId={owned.businessId} />
        </>
      )}
    </ModulePage>
  );
}

function FleetWorkspace({ businessId }: { businessId: string }) {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loadError, setLoadError] = useState("");

  async function load() {
    try {
      const [vehicleList, driverList, tripList] = await Promise.all([
        apiRequest<{ items: Vehicle[] }>(`/fleet/vehicles?businessId=${businessId}`),
        apiRequest<{ items: Driver[] }>(`/fleet/drivers?businessId=${businessId}`),
        apiRequest<{ items: Trip[] }>(`/fleet/trips?businessId=${businessId}`),
      ]);
      setVehicles(vehicleList.items);
      setDrivers(driverList.items);
      setTrips(tripList.items);
      setLoadError("");
    } catch (caught) {
      setLoadError(caught instanceof Error ? caught.message : "Could not load the fleet.");
    }
  }

  useEffect(() => {
    void load();
  }, [businessId]);

  return (
    <>
      <Feedback error={loadError} />
      <section className="oss-kpis" aria-label="Fleet totals" style={{ marginBottom: "var(--space-6)" }}>
        <div className="oss-kpi"><span>Vehicles</span><strong>{vehicles.length}</strong></div>
        <div className="oss-kpi"><span>Drivers</span><strong>{drivers.length}</strong></div>
        <div className="oss-kpi"><span>Trips</span><strong>{trips.length}</strong></div>
        <div className="oss-kpi"><span>Trips in progress</span><strong>{trips.filter((trip) => trip.status === "started" || trip.status === "in_progress").length}</strong></div>
      </section>
      <div className="oss-admin-two">
        <VehicleSection businessId={businessId} vehicles={vehicles} onChanged={load} />
        <DriverSection businessId={businessId} drivers={drivers} onChanged={load} />
      </div>
      <TripSection businessId={businessId} vehicles={vehicles} drivers={drivers} trips={trips} onChanged={load} />
    </>
  );
}

function VehicleSection({ businessId, vehicles, onChanged }: { businessId: string; vehicles: Vehicle[]; onChanged: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [category, setCategory] = useState("car");
  const [manufacturer, setManufacturer] = useState("");
  const [model, setModel] = useState("");
  const [seats, setSeats] = useState("");
  const [fuelType, setFuelType] = useState("petrol");
  const [ownership, setOwnership] = useState("owned");
  const action = useAction();

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      await apiRequest<{ id: string }>("/fleet/vehicles", {
        method: "POST",
        body: JSON.stringify({
          businessId,
          name: name.trim(),
          registrationNumber: registrationNumber.trim().toUpperCase(),
          category,
          manufacturer: manufacturer.trim() || null,
          model: model.trim() || null,
          seatingCapacity: seats ? Number(seats) : null,
          fuelType,
          ownershipType: ownership,
        }),
      });
      setName("");
      setRegistrationNumber("");
      await onChanged();
      return `${name.trim()} added to your fleet.`;
    }, "The vehicle could not be added.");
  }

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)" }}>
      <h2 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Vehicles</h2>
      <Feedback error={action.error} notice={action.notice} />
      {vehicles.length > 0 && (
        <div className="oss-table-wrap" style={{ marginBottom: "var(--space-5)" }}>
          <table className="oss-table">
            <thead><tr><th>Name</th><th>Number</th><th>Type</th><th>Status</th></tr></thead>
            <tbody>
              {vehicles.map((vehicle) => (
                <tr key={vehicle.id}><td>{vehicle.name}</td><td>{vehicle.registration_number}</td><td>{vehicle.category}</td><td>{vehicle.status}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <form className="oss-form-grid" onSubmit={add}>
        <Field label="Name"><input className="oss-input" required value={name} onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="Registration number"><input className="oss-input" required value={registrationNumber} onChange={(event) => setRegistrationNumber(event.target.value)} /></Field>
        <Field label="Type">
          <select className="oss-input" value={category} onChange={(event) => setCategory(event.target.value)}>
            {["car", "van", "auto", "bike", "truck", "bus"].map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </Field>
        <Field label="Seats"><input className="oss-input" inputMode="numeric" value={seats} onChange={(event) => setSeats(event.target.value)} /></Field>
        <Field label="Manufacturer"><input className="oss-input" value={manufacturer} onChange={(event) => setManufacturer(event.target.value)} /></Field>
        <Field label="Model"><input className="oss-input" value={model} onChange={(event) => setModel(event.target.value)} /></Field>
        <Field label="Fuel">
          <select className="oss-input" value={fuelType} onChange={(event) => setFuelType(event.target.value)}>
            {["petrol", "diesel", "cng", "electric", "other"].map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </Field>
        <Field label="Ownership">
          <select className="oss-input" value={ownership} onChange={(event) => setOwnership(event.target.value)}>
            {["owned", "leased", "rented"].map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </Field>
        <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy} style={{ justifySelf: "start" }}>
          {action.busy ? "Adding…" : "Add vehicle"}
        </button>
      </form>
    </section>
  );
}

function DriverSection({ businessId, drivers, onChanged }: { businessId: string; drivers: Driver[]; onChanged: () => Promise<void> }) {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [licenceNumber, setLicenceNumber] = useState("");
  const [licenceCategory, setLicenceCategory] = useState("");
  const [licenceExpiry, setLicenceExpiry] = useState("");
  const action = useAction();

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      await apiRequest<{ id: string }>("/fleet/drivers", {
        method: "POST",
        body: JSON.stringify({
          businessId,
          fullName: fullName.trim(),
          phone: phone.trim() || null,
          licenceNumber: licenceNumber.trim() || null,
          licenceCategory: licenceCategory.trim() || null,
          licenceExpiry: licenceExpiry || null,
        }),
      });
      setFullName("");
      setPhone("");
      setLicenceNumber("");
      await onChanged();
      return "Driver added.";
    }, "The driver could not be added.");
  }

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)" }}>
      <h2 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Drivers</h2>
      <Feedback error={action.error} notice={action.notice} />
      {drivers.length > 0 && (
        <div className="oss-table-wrap" style={{ marginBottom: "var(--space-5)" }}>
          <table className="oss-table">
            <thead><tr><th>Name</th><th>Phone</th><th>Availability</th></tr></thead>
            <tbody>
              {drivers.map((driver) => (
                <tr key={driver.id}><td>{driver.full_name}</td><td>{driver.phone ?? "—"}</td><td>{driver.availability_status ?? "—"}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <form className="oss-form-grid" onSubmit={add}>
        <Field label="Full name"><input className="oss-input" required value={fullName} onChange={(event) => setFullName(event.target.value)} /></Field>
        <Field label="Phone"><input className="oss-input" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} /></Field>
        <Field label="Licence number"><input className="oss-input" value={licenceNumber} onChange={(event) => setLicenceNumber(event.target.value)} /></Field>
        <Field label="Licence class"><input className="oss-input" value={licenceCategory} onChange={(event) => setLicenceCategory(event.target.value)} /></Field>
        <Field label="Licence valid until"><input className="oss-input" type="date" value={licenceExpiry} onChange={(event) => setLicenceExpiry(event.target.value)} /></Field>
        <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy} style={{ justifySelf: "start" }}>
          {action.busy ? "Adding…" : "Add driver"}
        </button>
      </form>
    </section>
  );
}

function TripSection({
  businessId,
  vehicles,
  drivers,
  trips,
  onChanged,
}: {
  businessId: string;
  vehicles: Vehicle[];
  drivers: Driver[];
  trips: Trip[];
  onChanged: () => Promise<void>;
}) {
  const [vehicleId, setVehicleId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [tripCategory, setTripCategory] = useState("passenger");
  const [pickup, setPickup] = useState("");
  const [destination, setDestination] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [purpose, setPurpose] = useState("");
  const action = useAction();
  const ready = vehicles.length > 0 && drivers.length > 0;

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      if (!vehicleId || !driverId) throw new Error("Choose a vehicle and a driver.");
      if (new Date(end) <= new Date(start)) throw new Error("The trip must end after it starts.");
      await apiRequest<{ id: string }>("/fleet/trips", {
        method: "POST",
        body: JSON.stringify({
          businessId,
          vehicleId,
          driverId,
          tripCategory,
          pickupLocation: pickup.trim(),
          destinationLocation: destination.trim(),
          scheduledStart: localToIso(start),
          expectedEnd: localToIso(end),
          purpose: purpose.trim() || null,
        }),
      });
      setPickup("");
      setDestination("");
      setPurpose("");
      await onChanged();
      return "Trip scheduled.";
    }, "The trip could not be scheduled.");
  }

  async function changeStatus(trip: Trip, status: string) {
    await action.run(async () => {
      await apiRequest<void>(`/fleet/trips/${trip.id}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
      await onChanged();
      return `Trip moved to ${status.replace("_", " ")}.`;
    }, "The trip status could not be changed.");
  }

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)", marginTop: "var(--space-5)" }}>
      <h2 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Trips</h2>
      {!ready && <p className="oss-muted" style={{ marginBottom: "var(--space-4)" }}>Add at least one vehicle and one driver before you schedule a trip.</p>}
      {trips.length > 0 && (
        <div className="oss-table-wrap" style={{ marginBottom: "var(--space-5)" }}>
          <table className="oss-table">
            <thead><tr><th>Starts</th><th>Route</th><th>Vehicle</th><th>Driver</th><th>Status</th></tr></thead>
            <tbody>
              {trips.map((trip) => (
                <tr key={trip.id}>
                  <td>{formatDateTime(trip.scheduled_start)}</td>
                  <td>{trip.pickup_location} → {trip.destination_location}</td>
                  <td>{trip.vehicle_name}</td>
                  <td>{trip.driver_name}</td>
                  <td>
                    <label className="oss-sr-only" htmlFor={`trip-${trip.id}`}>Status for trip</label>
                    <select id={`trip-${trip.id}`} className="oss-input" value={trip.status} disabled={action.busy} onChange={(event) => void changeStatus(trip, event.target.value)}>
                      {tripStatuses.map((status) => <option key={status} value={status}>{status.replace("_", " ")}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Feedback error={action.error} notice={action.notice} />
      <form className="oss-form-grid" onSubmit={create}>
        <Field label="Vehicle">
          <select className="oss-input" required value={vehicleId} onChange={(event) => setVehicleId(event.target.value)}>
            <option value="">Choose a vehicle</option>
            {vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.name} ({vehicle.registration_number})</option>)}
          </select>
        </Field>
        <Field label="Driver">
          <select className="oss-input" required value={driverId} onChange={(event) => setDriverId(event.target.value)}>
            <option value="">Choose a driver</option>
            {drivers.map((driver) => <option key={driver.id} value={driver.id}>{driver.full_name}</option>)}
          </select>
        </Field>
        <Field label="Trip type">
          <select className="oss-input" value={tripCategory} onChange={(event) => setTripCategory(event.target.value)}>
            {["passenger", "goods", "school", "staff"].map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </Field>
        <Field label="Pickup"><input className="oss-input" required value={pickup} onChange={(event) => setPickup(event.target.value)} /></Field>
        <Field label="Destination"><input className="oss-input" required value={destination} onChange={(event) => setDestination(event.target.value)} /></Field>
        <Field label="Starts"><input className="oss-input" type="datetime-local" required value={start} onChange={(event) => setStart(event.target.value)} /></Field>
        <Field label="Expected end"><input className="oss-input" type="datetime-local" required value={end} onChange={(event) => setEnd(event.target.value)} /></Field>
        <Field label="Purpose (optional)"><input className="oss-input" value={purpose} onChange={(event) => setPurpose(event.target.value)} /></Field>
        <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy || !ready} style={{ justifySelf: "start" }}>
          {action.busy ? "Scheduling…" : "Schedule trip"}
        </button>
      </form>
    </section>
  );
}
