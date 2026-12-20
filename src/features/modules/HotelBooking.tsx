import { useEffect, useState, type FormEvent } from "react";
import { apiRequest, rupees } from "../../api/api-client";
import {
  BusinessPicker,
  Feedback,
  Field,
  ModulePage,
  NoBusinessNotice,
  rupeesToMinor,
  useAction,
  useOwnedBusinesses,
} from "./moduleKit";

type Hotel = { id: string; name: string; city: string | null; property_type: string; business_name?: string };
type RoomType = { id: string; name: string; capacity_adults: number; capacity_children: number; bed_type: string | null; total_rooms: number };
type OwnedHotel = { id: string; name: string; city: string | null; status: string };
const hotelStatusLabels: Record<string, string> = {
  draft: "Draft",
  submitted: "Waiting for OSS approval",
  approved: "Live",
  active: "Live",
  rejected: "Not approved",
  suspended: "Suspended",
};

const mealPlans = [
  { value: "room_only", label: "Room only" },
  { value: "breakfast", label: "Breakfast" },
  { value: "breakfast_dinner", label: "Breakfast and dinner" },
  { value: "full_board", label: "Full board" },
];

export function HotelBookingPage() {
  const owned = useOwnedBusinesses();
  return (
    <ModulePage title="Hotel booking" lead="Find rooms in a city and hold them for your dates, or list your own hotel.">
      <MyReservations />
      <FindRooms />
      <section style={{ marginTop: "var(--space-8)" }} aria-labelledby="hotel-owner-heading">
        <h2 id="hotel-owner-heading" style={{ fontSize: "var(--text-h2)", marginBottom: "var(--space-4)" }}>Manage your hotel</h2>
        {owned.loading && <p role="status">Loading…</p>}
        {!owned.loading && !owned.businessId && <NoBusinessNotice error="Set up a business to list a hotel." />}
        {owned.businessId && (
          <>
            <BusinessPicker businesses={owned.businesses} value={owned.businessId} onChange={owned.setBusinessId} />
            <HotelOwner businessId={owned.businessId} />
          </>
        )}
      </section>
    </ModulePage>
  );
}

function FindRooms() {
  const [city, setCity] = useState("");
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  const [openHotel, setOpenHotel] = useState<string | null>(null);

  async function search(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setError("");
    try {
      const data = await apiRequest<{ items: Hotel[] }>(`/hotels${city.trim() ? `?city=${encodeURIComponent(city.trim())}` : ""}`);
      setHotels(data.items);
      setSearched(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The search could not be completed.");
    }
  }

  useEffect(() => {
    void search();
    // Load the list once on open; later searches run from the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)" }}>
      <form onSubmit={search} className="oss-form-grid" style={{ gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "end" }}>
        <Field label="City"><input className="oss-input" value={city} onChange={(event) => setCity(event.target.value)} placeholder="All cities" /></Field>
        <button className="oss-btn oss-btn-primary" type="submit">Search hotels</button>
      </form>
      <Feedback error={error} />
      {searched && !hotels.length && <p className="oss-muted" style={{ marginTop: "var(--space-4)" }}>No approved hotels found here yet.</p>}
      <ul className="oss-role-list" style={{ marginTop: "var(--space-5)" }}>
        {hotels.map((hotel) => (
          <li key={hotel.id} className="oss-card" style={{ padding: "var(--space-4)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "var(--space-4)", flexWrap: "wrap", alignItems: "center" }}>
              <div>
                <strong>{hotel.name}</strong>
                <p className="oss-muted">{hotel.property_type}{hotel.city ? ` · ${hotel.city}` : ""}{hotel.business_name ? ` · ${hotel.business_name}` : ""}</p>
              </div>
              <button className="oss-btn oss-btn-outline" type="button" onClick={() => setOpenHotel(openHotel === hotel.id ? null : hotel.id)}>
                {openHotel === hotel.id ? "Hide rooms" : "See rooms"}
              </button>
            </div>
            {openHotel === hotel.id && <RoomList hotelId={hotel.id} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

function RoomList({ hotelId }: { hotelId: string }) {
  const [rooms, setRooms] = useState<RoomType[]>([]);
  const [error, setError] = useState("");
  const [roomId, setRoomId] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ items: RoomType[] }>(`/hotels/${hotelId}/rooms`)
      .then((data) => setRooms(data.items))
      .catch((caught) => setError(caught instanceof Error ? caught.message : "Rooms could not be loaded."));
  }, [hotelId]);

  return (
    <div style={{ marginTop: "var(--space-4)" }}>
      <Feedback error={error} />
      {!rooms.length && !error && <p className="oss-muted">No rooms are listed yet.</p>}
      {rooms.map((room) => (
        <div key={room.id} style={{ display: "flex", justifyContent: "space-between", gap: "var(--space-3)", flexWrap: "wrap", padding: "var(--space-3) 0", borderTop: "1px solid var(--color-border)" }}>
          <div>
            <strong>{room.name}</strong>
            <p className="oss-muted">{room.capacity_adults} adults · {room.capacity_children} children{room.bed_type ? ` · ${room.bed_type}` : ""}</p>
          </div>
          <button className="oss-btn oss-btn-outline" type="button" onClick={() => setRoomId(roomId === room.id ? null : room.id)}>
            {roomId === room.id ? "Close" : "Hold rooms"}
          </button>
          {roomId === room.id && <HoldForm roomTypeId={room.id} />}
        </div>
      ))}
    </div>
  );
}

function HoldForm({ roomTypeId }: { roomTypeId: string }) {
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [rooms, setRooms] = useState("1");
  const [adults, setAdults] = useState("2");
  const [children, setChildren] = useState("0");
  const [mealPlan, setMealPlan] = useState("room_only");
  const [holdToken, setHoldToken] = useState<string | null>(null);
  const action = useAction();

  function hold(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      if (new Date(checkOut) <= new Date(checkIn)) throw new Error("Check-out must be after check-in.");
      const data = await apiRequest<{ holdToken: string; subtotalMinor: number; expiresInSeconds: number }>(`/hotel-room-types/${roomTypeId}/holds`, {
        method: "POST",
        body: JSON.stringify({
          checkIn,
          checkOut,
          rooms: Number(rooms),
          adults: Number(adults),
          children: Number(children),
          mealPlan,
        }),
      });
      setHoldToken(data.holdToken);
      return `Rooms held for ${Math.round(data.expiresInSeconds / 60)} minutes. Estimated total ${rupees(data.subtotalMinor)}.`;
    }, "These rooms are not available for those dates.");
  }

  return (
    <>
      <form onSubmit={hold} className="oss-form-grid" style={{ width: "100%", marginTop: "var(--space-3)", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
        <Field label="Check in"><input className="oss-input" type="date" required value={checkIn} onChange={(event) => setCheckIn(event.target.value)} /></Field>
        <Field label="Check out"><input className="oss-input" type="date" required value={checkOut} onChange={(event) => setCheckOut(event.target.value)} /></Field>
        <Field label="Rooms"><input className="oss-input" inputMode="numeric" value={rooms} onChange={(event) => setRooms(event.target.value)} /></Field>
        <Field label="Adults"><input className="oss-input" inputMode="numeric" value={adults} onChange={(event) => setAdults(event.target.value)} /></Field>
        <Field label="Children"><input className="oss-input" inputMode="numeric" value={children} onChange={(event) => setChildren(event.target.value)} /></Field>
        <Field label="Meals">
          <select className="oss-input" value={mealPlan} onChange={(event) => setMealPlan(event.target.value)}>
            {mealPlans.map((plan) => <option key={plan.value} value={plan.value}>{plan.label}</option>)}
          </select>
        </Field>
        <div style={{ gridColumn: "1 / -1" }}>
          <Feedback error={action.error} notice={action.notice} />
          <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy}>{action.busy ? "Holding…" : "Hold these rooms"}</button>
        </div>
      </form>
      {holdToken && <ConfirmReservation holdToken={holdToken} />}
    </>
  );
}

/** Turns a live hold into a reservation. Payment is settled at the hotel until online payment is set up. */
function ConfirmReservation({ holdToken }: { holdToken: string }) {
  const [guestName, setGuestName] = useState("");
  const [requests, setRequests] = useState("");
  const [confirmed, setConfirmed] = useState<{ reservationNumber: string; payableMinor: number } | null>(null);
  const action = useAction();

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      const data = await apiRequest<{ reservationNumber: string; payableMinor: number }>(`/hotel-holds/${holdToken}/confirm`, {
        method: "POST",
        body: JSON.stringify({ primaryGuestName: guestName.trim(), specialRequests: requests.trim() || null }),
      });
      setConfirmed(data);
      return `Reservation ${data.reservationNumber} is sent to the hotel. The hotel will confirm it. Total ${rupees(data.payableMinor)}, payable at the hotel.`;
    }, "The reservation could not be confirmed. The hold may have expired; hold the rooms again.");
  }

  if (confirmed) return <Feedback notice={`Reservation ${confirmed.reservationNumber} is waiting for the hotel to confirm.`} />;

  return (
    <form onSubmit={confirm} className="oss-form-grid" style={{ width: "100%", marginTop: "var(--space-3)", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
      <Field label="Guest name"><input className="oss-input" required value={guestName} onChange={(event) => setGuestName(event.target.value)} /></Field>
      <Field label="Special requests (optional)"><input className="oss-input" value={requests} onChange={(event) => setRequests(event.target.value)} /></Field>
      <div style={{ gridColumn: "1 / -1" }}>
        <Feedback error={action.error} notice={action.notice} />
        <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy}>{action.busy ? "Confirming…" : "Confirm reservation"}</button>
      </div>
    </form>
  );
}

type Reservation = {
  id: string;
  reservation_number: string;
  hotel_name: string;
  room_name: string;
  check_in: string;
  check_out: string;
  rooms: number;
  payable_minor: string | number;
  status: string;
  primary_guest_name?: string;
};

/** The signed-in customer's reservations. Hidden when nobody is signed in. */
function MyReservations() {
  const [items, setItems] = useState<Reservation[] | null>(null);

  useEffect(() => {
    apiRequest<{ items: Reservation[] }>("/hotel-reservations")
      .then((data) => setItems(data.items))
      .catch(() => setItems(null));
  }, []);

  if (!items?.length) return null;
  return (
    <section className="oss-card" style={{ padding: "var(--space-6)", marginBottom: "var(--space-6)" }}>
      <h2 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Your hotel bookings</h2>
      <ReservationTable rows={items} />
    </section>
  );
}

function ReservationTable({ rows }: { rows: Reservation[] }) {
  return (
    <div className="oss-table-wrap">
      <table className="oss-table">
        <thead><tr><th>Reference</th><th>Hotel</th><th>Room</th><th>Stay</th><th>Rooms</th><th>Total</th><th>Status</th></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>{row.reservation_number}</td>
              <td>{row.hotel_name}</td>
              <td>{row.room_name}</td>
              <td>{row.check_in} → {row.check_out}</td>
              <td>{row.rooms}</td>
              <td>{rupees(row.payable_minor)}</td>
              <td style={{ textTransform: "capitalize" }}>{row.status.replace(/_/g, " ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function HotelOwner({ businessId }: { businessId: string }) {
  const [hotels, setHotels] = useState<OwnedHotel[]>([]);
  const [hotelId, setHotelId] = useState("");
  const [loadError, setLoadError] = useState("");

  async function load() {
    try {
      const data = await apiRequest<{ items: OwnedHotel[] }>(`/hotels/owned?businessId=${businessId}`);
      setHotels(data.items);
      setHotelId((current) => current || data.items[0]?.id || "");
      setLoadError("");
    } catch (caught) {
      setLoadError(caught instanceof Error ? caught.message : "Could not load your hotels.");
    }
  }

  useEffect(() => {
    void load();
  }, [businessId]);

  async function sendForApproval(id: string) {
    setLoadError("");
    try {
      await apiRequest<void>(`/hotels/${id}/submit`, { method: "POST" });
      await load();
    } catch (caught) {
      setLoadError(caught instanceof Error ? caught.message : "The hotel could not be sent for approval.");
    }
  }

  return (
    <>
      <Feedback error={loadError} />
      <div className="oss-admin-two">
        <AddHotel businessId={businessId} onCreated={async (id) => { await load(); setHotelId(id); }} />
        <section className="oss-card" style={{ padding: "var(--space-6)" }}>
          <h3 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Your hotels</h3>
          {!hotels.length && <p className="oss-muted">No hotels yet. New hotels wait for approval before customers can see them.</p>}
          {hotels.map((hotel) => (
            <p key={hotel.id} style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap", alignItems: "center" }}>
              <button className="oss-btn oss-btn-ghost" type="button" onClick={() => setHotelId(hotel.id)} aria-pressed={hotelId === hotel.id}>{hotel.name}</button>
              <span className="oss-muted">{hotel.city ?? "—"} · {hotelStatusLabels[hotel.status] ?? hotel.status}</span>
              {(hotel.status === "draft" || hotel.status === "rejected") && (
                <button className="oss-btn oss-btn-outline" type="button" onClick={() => void sendForApproval(hotel.id)}>Send for approval</button>
              )}
            </p>
          ))}
        </section>
      </div>
      {hotelId && <RoomTypeManager hotelId={hotelId} />}
      <OwnerReservations businessId={businessId} />
    </>
  );
}

function AddHotel({ businessId, onCreated }: { businessId: string; onCreated: (id: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const [propertyType, setPropertyType] = useState("hotel");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [checkInTime, setCheckInTime] = useState("12:00");
  const [checkOutTime, setCheckOutTime] = useState("11:00");
  const action = useAction();

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      const created = await apiRequest<{ id: string }>("/hotels", {
        method: "POST",
        body: JSON.stringify({
          businessId,
          name: name.trim(),
          propertyType,
          city: city.trim() || null,
          address: address.trim() || null,
          postalCode: postalCode.trim() || null,
          checkInTime,
          checkOutTime,
        }),
      });
      await onCreated(created.id);
      setName("");
      return `${name.trim()} saved as a draft. It goes live after approval.`;
    }, "The hotel could not be saved.");
  }

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)" }}>
      <h3 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Add a hotel</h3>
      <Feedback error={action.error} notice={action.notice} />
      <form className="oss-form-grid" onSubmit={create}>
        <Field label="Hotel name"><input className="oss-input" required value={name} onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="Type">
          <select className="oss-input" value={propertyType} onChange={(event) => setPropertyType(event.target.value)}>
            {["hotel", "guest house", "homestay", "resort", "lodge"].map((type) => <option key={type} value={type}>{type}</option>)}
          </select>
        </Field>
        <Field label="City"><input className="oss-input" value={city} onChange={(event) => setCity(event.target.value)} /></Field>
        <Field label="Postal code"><input className="oss-input" inputMode="numeric" value={postalCode} onChange={(event) => setPostalCode(event.target.value)} /></Field>
        <Field label="Address"><input className="oss-input" value={address} onChange={(event) => setAddress(event.target.value)} /></Field>
        <Field label="Check-in time"><input className="oss-input" type="time" value={checkInTime} onChange={(event) => setCheckInTime(event.target.value)} /></Field>
        <Field label="Check-out time"><input className="oss-input" type="time" value={checkOutTime} onChange={(event) => setCheckOutTime(event.target.value)} /></Field>
        <button className="oss-btn oss-btn-primary" type="submit" disabled={action.busy} style={{ justifySelf: "start" }}>{action.busy ? "Saving…" : "Save hotel"}</button>
      </form>
    </section>
  );
}

function RoomTypeManager({ hotelId }: { hotelId: string }) {
  const [rooms, setRooms] = useState<RoomType[]>([]);
  const [roomId, setRoomId] = useState("");
  const [name, setName] = useState("");
  const [adults, setAdults] = useState("2");
  const [children, setChildren] = useState("0");
  const [bedType, setBedType] = useState("");
  const [totalRooms, setTotalRooms] = useState("1");
  const [loadError, setLoadError] = useState("");
  const create = useAction();

  async function load() {
    try {
      const data = await apiRequest<{ items: RoomType[] }>(`/hotels/${hotelId}/room-types`);
      setRooms(data.items);
      setRoomId((current) => current || data.items[0]?.id || "");
      setLoadError("");
    } catch (caught) {
      setLoadError(caught instanceof Error ? caught.message : "Could not load room types.");
    }
  }

  useEffect(() => {
    setRoomId("");
    void load();
  }, [hotelId]);

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void create.run(async () => {
      await apiRequest<{ id: string }>(`/hotels/${hotelId}/room-types`, {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          capacityAdults: Number(adults),
          capacityChildren: Number(children),
          bedType: bedType.trim() || null,
          amenities: [],
          totalRooms: Number(totalRooms),
        }),
      });
      setName("");
      await load();
      return `Room type ${name.trim()} added.`;
    }, "The room type could not be added.");
  }

  return (
    <div className="oss-admin-two" style={{ marginTop: "var(--space-5)" }}>
      <section className="oss-card" style={{ padding: "var(--space-6)" }}>
        <h3 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Room types</h3>
        <Feedback error={loadError} />
        {rooms.map((room) => <p key={room.id}>{room.name} · {room.total_rooms} rooms · {room.capacity_adults} adults</p>)}
        <form className="oss-form-grid" onSubmit={add} style={{ marginTop: "var(--space-4)" }}>
          <Field label="Name"><input className="oss-input" required value={name} onChange={(event) => setName(event.target.value)} /></Field>
          <Field label="Adults"><input className="oss-input" inputMode="numeric" value={adults} onChange={(event) => setAdults(event.target.value)} /></Field>
          <Field label="Children"><input className="oss-input" inputMode="numeric" value={children} onChange={(event) => setChildren(event.target.value)} /></Field>
          <Field label="Bed type"><input className="oss-input" value={bedType} onChange={(event) => setBedType(event.target.value)} /></Field>
          <Field label="Rooms of this type"><input className="oss-input" inputMode="numeric" value={totalRooms} onChange={(event) => setTotalRooms(event.target.value)} /></Field>
          <Feedback error={create.error} notice={create.notice} />
          <button className="oss-btn oss-btn-primary" type="submit" disabled={create.busy} style={{ justifySelf: "start" }}>Add room type</button>
        </form>
      </section>
      {roomId && <DateSettings roomTypeId={roomId} roomTypes={rooms} onChangeRoom={setRoomId} />}
    </div>
  );
}

function DateSettings({ roomTypeId, roomTypes, onChangeRoom }: { roomTypeId: string; roomTypes: RoomType[]; onChangeRoom: (id: string) => void }) {
  const [stayDate, setStayDate] = useState("");
  const [totalRooms, setTotalRooms] = useState("");
  const [blockedRooms, setBlockedRooms] = useState("0");
  const [basePrice, setBasePrice] = useState("");
  const [extraAdult, setExtraAdult] = useState("0");
  const [extraChild, setExtraChild] = useState("0");
  const [mealPlan, setMealPlan] = useState("room_only");
  const [mealPrice, setMealPrice] = useState("0");
  const inventory = useAction();
  const rates = useAction();

  function saveInventory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void inventory.run(async () => {
      await apiRequest<void>(`/hotel-room-types/${roomTypeId}/inventory`, {
        method: "PUT",
        body: JSON.stringify({ stayDate, totalRooms: Number(totalRooms), blockedRooms: Number(blockedRooms) }),
      });
      return `Rooms for ${stayDate} saved.`;
    }, "The rooms could not be saved.");
  }

  function saveRates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void rates.run(async () => {
      const base = rupeesToMinor(basePrice);
      if (base === null) throw new Error("Enter the room price.");
      await apiRequest<void>(`/hotel-room-types/${roomTypeId}/rates`, {
        method: "PUT",
        body: JSON.stringify({
          stayDate,
          basePriceMinor: base,
          extraAdultMinor: rupeesToMinor(extraAdult) ?? 0,
          extraChildMinor: rupeesToMinor(extraChild) ?? 0,
          mealPlan,
          mealPriceMinor: rupeesToMinor(mealPrice) ?? 0,
        }),
      });
      return `Price for ${stayDate} saved.`;
    }, "The price could not be saved.");
  }

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)" }}>
      <h3 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Rooms and prices by date</h3>
      <Field label="Room type">
        <select className="oss-input" value={roomTypeId} onChange={(event) => onChangeRoom(event.target.value)}>
          {roomTypes.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
        </select>
      </Field>
      <Field label="Date"><input className="oss-input" type="date" required value={stayDate} onChange={(event) => setStayDate(event.target.value)} /></Field>
      <form className="oss-form-grid" onSubmit={saveInventory} style={{ marginTop: "var(--space-4)" }}>
        <Field label="Rooms available"><input className="oss-input" inputMode="numeric" required value={totalRooms} onChange={(event) => setTotalRooms(event.target.value)} /></Field>
        <Field label="Rooms blocked"><input className="oss-input" inputMode="numeric" value={blockedRooms} onChange={(event) => setBlockedRooms(event.target.value)} /></Field>
        <Feedback error={inventory.error} notice={inventory.notice} />
        <button className="oss-btn oss-btn-outline" type="submit" disabled={inventory.busy || !stayDate} style={{ justifySelf: "start" }}>Save rooms</button>
      </form>
      <form className="oss-form-grid" onSubmit={saveRates} style={{ marginTop: "var(--space-4)" }}>
        <Field label="Room price (₹)"><input className="oss-input" inputMode="decimal" required value={basePrice} onChange={(event) => setBasePrice(event.target.value)} /></Field>
        <Field label="Extra adult (₹)"><input className="oss-input" inputMode="decimal" value={extraAdult} onChange={(event) => setExtraAdult(event.target.value)} /></Field>
        <Field label="Extra child (₹)"><input className="oss-input" inputMode="decimal" value={extraChild} onChange={(event) => setExtraChild(event.target.value)} /></Field>
        <Field label="Meals">
          <select className="oss-input" value={mealPlan} onChange={(event) => setMealPlan(event.target.value)}>
            {mealPlans.map((plan) => <option key={plan.value} value={plan.value}>{plan.label}</option>)}
          </select>
        </Field>
        <Field label="Meal price per night (₹)"><input className="oss-input" inputMode="decimal" value={mealPrice} onChange={(event) => setMealPrice(event.target.value)} /></Field>
        <Feedback error={rates.error} notice={rates.notice} />
        <button className="oss-btn oss-btn-primary" type="submit" disabled={rates.busy || !stayDate} style={{ justifySelf: "start" }}>Save price</button>
      </form>
    </section>
  );
}

function OwnerReservations({ businessId }: { businessId: string }) {
  const [items, setItems] = useState<Reservation[]>([]);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  function load() {
    apiRequest<{ items: Reservation[] }>(`/hotels/reservations?businessId=${businessId}`)
      .then((data) => { setItems(data.items); setError(""); })
      .catch((caught) => setError(caught instanceof Error ? caught.message : "Reservations could not be loaded."));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId]);

  async function decide(reservationId: string, decision: "confirm" | "reject") {
    setBusyId(reservationId);
    setError("");
    try {
      await apiRequest(`/hotel-reservations/${reservationId}/${decision}`, { method: "POST" });
      load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The reservation could not be updated.");
    } finally {
      setBusyId(null);
    }
  }

  const pending = items.filter((item) => item.status === "pending_confirmation");

  return (
    <section className="oss-card" style={{ padding: "var(--space-6)", marginTop: "var(--space-5)" }}>
      <h3 style={{ fontSize: "var(--text-h3)", marginBottom: "var(--space-4)" }}>Reservations</h3>
      <Feedback error={error} />
      {!items.length && !error && <p className="oss-muted">No reservations yet.</p>}
      {pending.length > 0 && (
        <div style={{ display: "grid", gap: "var(--space-2)", marginBottom: "var(--space-4)" }}>
          <strong>Waiting for your confirmation</strong>
          {pending.map((item) => (
            <div key={item.id} className="oss-card" style={{ padding: "var(--space-3)", display: "flex", justifyContent: "space-between", gap: "var(--space-3)", flexWrap: "wrap" }}>
              <span>{item.reservation_number} · {item.room_name} · {item.check_in} to {item.check_out} · {item.rooms} room(s)</span>
              <span style={{ display: "flex", gap: "var(--space-2)" }}>
                <button type="button" className="oss-btn oss-btn-primary" disabled={busyId === item.id} onClick={() => void decide(item.id, "confirm")}>Confirm</button>
                <button type="button" className="oss-btn oss-btn-ghost" disabled={busyId === item.id} onClick={() => void decide(item.id, "reject")}>Reject</button>
              </span>
            </div>
          ))}
        </div>
      )}
      {items.length > 0 && <ReservationTable rows={items} />}
    </section>
  );
}
