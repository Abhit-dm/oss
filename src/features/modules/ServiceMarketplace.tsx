import { useEffect, useState, type FormEvent } from "react";
import { apiRequest, rupees } from "../../api/api-client";
import { BusinessPicker, Feedback, Field, ModulePage, NoBusinessNotice, rupeesToMinor, useAction, useOwnedBusinesses } from "./moduleKit";

type ServiceListing = { id: string; name: string; description: string | null; pricing_type: string; regular_price_minor: string | number | null; duration_minutes: number; business_name?: string };
type OwnedService = { id: string; name: string; status: string; approval_status: string; pricing_type: string; duration_minutes: number };
type Provider = { id: string; name: string; skills?: string[]; experience?: string | null; phone?: string | null };
type Slot = { startsAt: string; endsAt: string; label: string };

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function ServiceMarketplacePage() {
  const owned = useOwnedBusinesses();
  return (
    <ModulePage title="Services" lead="Book a local service, or manage the services your business offers.">
      <BookService />
      <section style={{ marginTop: "var(--space-8)" }} aria-labelledby="service-owner-heading">
        <h2 id="service-owner-heading" style={{ fontSize: "var(--text-h2)", marginBottom: "var(--space-4)" }}>Manage your services</h2>
        {owned.loading && <p role="status">Loading…</p>}
        {!owned.loading && !owned.businessId && <NoBusinessNotice error="Set up a business to offer services." />}
        {owned.businessId && (
          <>
            <BusinessPicker businesses={owned.businesses} value={owned.businessId} onChange={owned.setBusinessId} />
            <ServiceOwner businessId={owned.businessId} />
          </>
        )}
      </section>
    </ModulePage>
  );
}

function BookService() {
  const [services, setServices] = useState<ServiceListing[]>([]);
  const [serviceId, setServiceId] = useState("");
  const [providers, setProviders] = useState<Provider[]>([]);
  const [providerId, setProviderId] = useState("");
  const [date, setDate] = useState("");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [startsAt, setStartsAt] = useState("");
  const [notes, setNotes] = useState("");
  const [loadError, setLoadError] = useState("");
  const action = useAction();

  // Free times come from the server, so only a real, open slot can be booked.
  useEffect(() => {
    setStartsAt("");
    setSlots([]);
    if (!serviceId || !providerId || !date) return;
    apiRequest<{ items: Slot[] }>(`/services/${serviceId}/slots?providerId=${providerId}&date=${date}`)
      .then((data) => setSlots(data.items))
      .catch((caught) => action.setError(caught instanceof Error ? caught.message : "Free times could not be loaded."));
    // action is stable enough for this lookup; re-run only when the choice changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serviceId, providerId, date]);

  useEffect(() => {
    apiRequest<{ items: ServiceListing[] }>("/services")
      .then((data) => setServices(data.items))
      .catch((caught) => setLoadError(caught instanceof Error ? caught.message : "Services could not be loaded."));
  }, []);

  async function choose(id: string) {
    setServiceId(id);
    setProviderId("");
    setProviders([]);
    try {
      const data = await apiRequest<{ items: Provider[] }>(`/services/${id}/providers`);
      setProviders(data.items);
      setProviderId(data.items[0]?.id ?? "");
    } catch (caught) {
      action.setError(caught instanceof Error ? caught.message : "Providers could not be loaded.");
    }
  }

  function book(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      await apiRequest<{ id: string }>("/service-appointments", {
        method: "POST",
        body: JSON.stringify({ serviceId, providerId, startsAt, notes: notes.trim() || null }),
      });
      setStartsAt("");
      setNotes("");
      setDate("");
      return "Appointment booked. The business will confirm it with you.";
    }, "The appointment could not be booked. Sign in and check the time.");
  }

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)" }}>
      <h2 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Book a service</h2>
      <Feedback error={loadError} />
      {!services.length && !loadError && <p className="oss-muted">No services are open for booking yet.</p>}
      {services.length > 0 && (
        <ul className="oss-role-list">
          {services.map((service) => (
            <li key={service.id} className="oss-card" style={{ padding: "var(--space-4)", display: "flex", justifyContent: "space-between", gap: "var(--space-4)", flexWrap: "wrap", alignItems: "center" }}>
              <div>
                <strong>{service.name}</strong>
                <p className="oss-muted">{service.business_name ?? "Local provider"} · {service.duration_minutes} min · {service.regular_price_minor ? `${rupees(service.regular_price_minor)} ${service.pricing_type === "hourly" ? "per hour" : ""}` : "Price on request"}</p>
              </div>
              <button className="oss-btn oss-btn-outline" type="button" onClick={() => void choose(service.id)} aria-pressed={serviceId === service.id}>
                {serviceId === service.id ? "Selected" : "Book this"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {serviceId && (
        <form className="oss-form-grid" onSubmit={book} style={{ marginTop: "var(--space-5)" }}>
          {!providers.length && <p className="oss-muted">No one is assigned to this service yet.</p>}
          {providers.length > 0 && (
            <Field label="Provider">
              <select className="oss-input" required value={providerId} onChange={(event) => setProviderId(event.target.value)}>
                {providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
              </select>
            </Field>
          )}
          <Field label="Date (India time)"><input className="oss-input" type="date" required value={date} min={new Date().toISOString().slice(0, 10)} onChange={(event) => setDate(event.target.value)} /></Field>
          {date && (
            <div role="radiogroup" aria-label="Free times">
              {slots.length === 0 && <p className="oss-muted">No free times on this day. Try another date.</p>}
              {slots.map((slot) => (
                <button key={slot.startsAt} type="button" className={startsAt === slot.startsAt ? "oss-btn oss-btn-primary" : "oss-btn oss-btn-outline"} aria-pressed={startsAt === slot.startsAt} onClick={() => setStartsAt(slot.startsAt)} style={{ margin: 4 }}>
                  {slot.label}
                </button>
              ))}
            </div>
          )}
          <Field label="Notes (optional)"><input className="oss-input" value={notes} onChange={(event) => setNotes(event.target.value)} /></Field>
          <Feedback error={action.error} notice={action.notice} />
          <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy || !providerId || !startsAt} style={{ justifySelf: "start" }}>{action.busy ? "Booking…" : "Book appointment"}</button>
        </form>
      )}
    </section>
  );
}

function ServiceOwner({ businessId }: { businessId: string }) {
  const [services, setServices] = useState<OwnedService[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [loadError, setLoadError] = useState("");

  async function load() {
    try {
      const [serviceList, providerList] = await Promise.all([
        apiRequest<{ items: OwnedService[] }>(`/services?businessId=${businessId}`),
        apiRequest<{ items: Provider[] }>(`/service-providers?businessId=${businessId}`),
      ]);
      setServices(serviceList.items);
      setProviders(providerList.items);
      setLoadError("");
    } catch (caught) {
      setLoadError(caught instanceof Error ? caught.message : "Could not load your services.");
    }
  }

  useEffect(() => {
    void load();
  }, [businessId]);

  return (
    <>
      <Feedback error={loadError} />
      <div className="oss-admin-two">
        <AddService businessId={businessId} services={services} onChanged={load} />
        <AddProvider businessId={businessId} onChanged={load} />
      </div>
      <div className="oss-admin-two" style={{ marginTop: "var(--space-5)" }}>
        <AssignAndSchedule services={services} providers={providers} onChanged={load} />
      </div>
    </>
  );
}

function AddService({ businessId, services, onChanged }: { businessId: string; services: OwnedService[]; onChanged: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [pricingType, setPricingType] = useState("fixed");
  const [price, setPrice] = useState("");
  const [duration, setDuration] = useState("30");
  const [location, setLocation] = useState("");
  const action = useAction();
  const update = useAction();

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      await apiRequest<{ id: string }>("/services", {
        method: "POST",
        body: JSON.stringify({
          businessId,
          name: name.trim(),
          description: description.trim() || null,
          pricingType,
          regularPriceMinor: rupeesToMinor(price),
          durationMinutes: Number(duration),
          location: location.trim() || null,
        }),
      });
      setName("");
      setDescription("");
      await onChanged();
      return `${name.trim()} saved as a draft. Activate it below when you are ready.`;
    }, "The service could not be saved.");
  }

  function setStatus(serviceId: string, status: string) {
    void update.run(async () => {
      await apiRequest<void>(`/services/${serviceId}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
      await onChanged();
      return "Done. New services go live once OSS has approved them.";
    }, "The service status could not be changed.");
  }

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)" }}>
      <h3 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Your services</h3>
      {services.map((service) => (
        <div key={service.id} style={{ display: "flex", justifyContent: "space-between", gap: "var(--space-3)", alignItems: "center", padding: "var(--space-2) 0", borderTop: "1px solid var(--color-border)" }}>
          <span>{service.name} · {service.duration_minutes} min</span>
          <span style={{ display: "flex", gap: "var(--space-2)", alignItems: "center" }}>
            {service.approval_status === "pending" && <span className="oss-pill">Awaiting OSS approval</span>}
            {service.approval_status === "rejected" && <span className="oss-pill oss-pill-danger">Not approved</span>}
            <select className="oss-input" aria-label={`Status of ${service.name}`} value={service.status} disabled={update.busy} onChange={(event) => setStatus(service.id, event.target.value)} style={{ width: 190 }}>
              <option value="draft">Draft</option>
              <option value="active">{service.approval_status === "approved" ? "Live for customers" : "Request to go live"}</option>
              <option value="inactive">Paused</option>
            </select>
          </span>
        </div>
      ))}
      <Feedback error={update.error} notice={update.notice} />
      <h4 style={{ margin: "var(--space-5) 0 var(--space-3)" }}>Add a service</h4>
      <Feedback error={action.error} notice={action.notice} />
      <form className="oss-form-grid" onSubmit={add}>
        <Field label="Service name"><input className="oss-input" required value={name} onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="Description"><input className="oss-input" value={description} onChange={(event) => setDescription(event.target.value)} /></Field>
        <Field label="Pricing">
          <select className="oss-input" value={pricingType} onChange={(event) => setPricingType(event.target.value)}>
            <option value="fixed">Fixed price</option>
            <option value="hourly">Per hour</option>
            <option value="visit">Per visit</option>
            <option value="starting">Starts at</option>
            <option value="quotation">Quote on request</option>
          </select>
        </Field>
        <Field label="Price (₹)"><input className="oss-input" inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} /></Field>
        <Field label="Duration (minutes)"><input className="oss-input" inputMode="numeric" required value={duration} onChange={(event) => setDuration(event.target.value)} /></Field>
        <Field label="Where"><input className="oss-input" value={location} onChange={(event) => setLocation(event.target.value)} /></Field>
        <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy} style={{ justifySelf: "start" }}>{action.busy ? "Saving…" : "Save service"}</button>
      </form>
    </section>
  );
}

function AddProvider({ businessId, onChanged }: { businessId: string; onChanged: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [skills, setSkills] = useState("");
  const [experience, setExperience] = useState("");
  const [phone, setPhone] = useState("");
  const action = useAction();

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      await apiRequest<{ id: string }>("/service-providers", {
        method: "POST",
        body: JSON.stringify({
          businessId,
          name: name.trim(),
          skills: skills.split(",").map((skill) => skill.trim()).filter(Boolean),
          experience: experience.trim() || null,
          phone: phone.trim() || null,
        }),
      });
      setName("");
      setSkills("");
      await onChanged();
      return "Provider added. Assign them to a service and set their hours.";
    }, "The provider could not be added.");
  }

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)" }}>
      <h3 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Add a provider</h3>
      <Feedback error={action.error} notice={action.notice} />
      <form className="oss-form-grid" onSubmit={add}>
        <Field label="Name"><input className="oss-input" required value={name} onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="Skills" hint="Separate with commas."><input className="oss-input" value={skills} onChange={(event) => setSkills(event.target.value)} /></Field>
        <Field label="Experience"><input className="oss-input" value={experience} onChange={(event) => setExperience(event.target.value)} /></Field>
        <Field label="Phone"><input className="oss-input" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} /></Field>
        <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy} style={{ justifySelf: "start" }}>{action.busy ? "Adding…" : "Add provider"}</button>
      </form>
    </section>
  );
}

function AssignAndSchedule({ services, providers, onChanged }: { services: OwnedService[]; providers: Provider[]; onChanged: () => Promise<void> }) {
  const [serviceId, setServiceId] = useState("");
  const [assignProviderId, setAssignProviderId] = useState("");
  const [scheduleProviderId, setScheduleProviderId] = useState("");
  const [weekday, setWeekday] = useState("1");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("18:00");
  const assign = useAction();
  const schedule = useAction();

  function assignProvider(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void assign.run(async () => {
      await apiRequest<void>(`/services/${serviceId}/providers/${assignProviderId}`, { method: "POST" });
      await onChanged();
      return "Provider assigned to the service.";
    }, "The provider could not be assigned.");
  }

  function addHours(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void schedule.run(async () => {
      await apiRequest<{ providerId: string }>(`/service-providers/${scheduleProviderId}/schedules`, {
        method: "POST",
        body: JSON.stringify({ weekday: Number(weekday), startTime, endTime }),
      });
      return `Hours saved for ${weekdays[Number(weekday)]}.`;
    }, "The hours could not be saved.");
  }

  return (
    <>
      <section className="oss-card" style={{ padding: "var(--space-6)" }}>
        <h3 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Assign a provider</h3>
        <Feedback error={assign.error} notice={assign.notice} />
        <form className="oss-form-grid" onSubmit={assignProvider}>
          <Field label="Service">
            <select className="oss-input" required value={serviceId} onChange={(event) => setServiceId(event.target.value)}>
              <option value="">Choose a service</option>
              {services.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
            </select>
          </Field>
          <Field label="Provider">
            <select className="oss-input" required value={assignProviderId} onChange={(event) => setAssignProviderId(event.target.value)}>
              <option value="">Choose a provider</option>
              {providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
            </select>
          </Field>
          <button className="oss-btn oss-btn-outline" type="submit" disabled={assign.busy || !serviceId || !assignProviderId} style={{ justifySelf: "start" }}>Assign</button>
        </form>
      </section>
      <section className="oss-card" style={{ padding: "var(--space-6)" }}>
        <h3 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Working hours</h3>
        <Feedback error={schedule.error} notice={schedule.notice} />
        <form className="oss-form-grid" onSubmit={addHours}>
          <Field label="Provider">
            <select className="oss-input" required value={scheduleProviderId} onChange={(event) => setScheduleProviderId(event.target.value)}>
              <option value="">Choose a provider</option>
              {providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
            </select>
          </Field>
          <Field label="Day">
            <select className="oss-input" value={weekday} onChange={(event) => setWeekday(event.target.value)}>
              {weekdays.map((day, index) => <option key={day} value={index}>{day}</option>)}
            </select>
          </Field>
          <Field label="Starts"><input className="oss-input" type="time" required value={startTime} onChange={(event) => setStartTime(event.target.value)} /></Field>
          <Field label="Ends"><input className="oss-input" type="time" required value={endTime} onChange={(event) => setEndTime(event.target.value)} /></Field>
          <button className="oss-btn oss-btn-primary" type="submit" disabled={schedule.busy || !scheduleProviderId} style={{ justifySelf: "start" }}>Save hours</button>
        </form>
      </section>
    </>
  );
}
