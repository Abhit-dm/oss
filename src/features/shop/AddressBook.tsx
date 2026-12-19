import { useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { errorMessage } from "../../api/api-client";
import { addressApi, type Address } from "../../api/portal-api";
import { MapPicker, type LatLng } from "../../ui/maps/MapPicker";

export function AddressBook({
  addresses,
  onChange,
  onError,
}: {
  addresses: Address[];
  onChange: (next: Address[]) => void;
  onError: (message: string) => void;
}) {
  const [pin, setPin] = useState<LatLng | null>(null);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      await addressApi.create({
        fullName: String(form.get("fullName")),
        phone: String(form.get("phone")),
        addressLine1: String(form.get("addressLine1")),
        city: String(form.get("city")),
        state: String(form.get("state")),
        pinCode: String(form.get("pinCode")),
        isDefault: addresses.length === 0,
        latitude: pin?.latitude ?? null,
        longitude: pin?.longitude ?? null,
      });
      formElement.reset();
      setPin(null);
      onChange(await addressApi.list());
    } catch (caught) {
      onError(errorMessage(caught, "Could not save the address."));
    }
  }

  async function remove(addressId: string) {
    try {
      await addressApi.remove(addressId);
      onChange(await addressApi.list());
    } catch (caught) {
      onError(errorMessage(caught, "Could not delete the address."));
    }
  }

  return (
    <section style={{ display: "grid", gap: "var(--space-3)", borderTop: "1px solid var(--color-border)", paddingTop: "var(--space-4)" }}>
      <h3 style={{ fontSize: "var(--text-small)" }}>Delivery addresses</h3>
      {addresses.map((address) => (
        <div key={address.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: "var(--text-small)" }}>
          <span>{address.addressLine1}, {address.city} {address.pinCode}</span>
          <button type="button" className="oss-icon-btn" aria-label={`Delete address ${address.addressLine1}`} onClick={() => void remove(address.id)}>
            <Trash2 size={18} aria-hidden="true" />
          </button>
        </div>
      ))}
      <form style={{ display: "grid", gap: "var(--space-3)" }} onSubmit={add}>
        <label className="oss-field">Full name<input className="oss-input" name="fullName" required /></label>
        <label className="oss-field">Phone<input className="oss-input" name="phone" placeholder="+91…" required /></label>
        <label className="oss-field">Address<input className="oss-input" name="addressLine1" required /></label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-3)" }}>
          <label className="oss-field">City<input className="oss-input" name="city" required /></label>
          <label className="oss-field">State<input className="oss-input" name="state" required /></label>
        </div>
        <label className="oss-field">Pincode<input className="oss-input" name="pinCode" pattern="[0-9]{6}" required /></label>
        <MapPicker value={pin} onChange={setPin} label="Pin your delivery location on the map" height={200} />
        <button type="submit" className="oss-btn oss-btn-outline oss-btn-block">Save address</button>
      </form>
    </section>
  );
}
