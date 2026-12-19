import { useState, type FormEvent } from "react";
import { errorMessage } from "../../api/api-client";
import { MapPicker, type LatLng } from "../../ui/maps/MapPicker";
import { addressApi, type Address } from "../../api/portal-api";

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
    const form = new FormData(event.currentTarget);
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
      event.currentTarget.reset();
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
    <section style={{ display: "grid", gap: 10, borderTop: "1px solid #e3e6e0", paddingTop: 14 }}>
      <h3 style={{ margin: 0, fontSize: 15 }}>Delivery addresses</h3>
      {addresses.map((address) => (
        <div key={address.id} className="ui-cart-line">
          <span>{address.addressLine1}, {address.city} {address.pinCode}</span>
          <button type="button" className="ui-link" onClick={() => void remove(address.id)}>Delete</button>
        </div>
      ))}
      <form className="ui-form-grid" onSubmit={add}>
        <label className="ui-field">Full name<input name="fullName" required /></label>
        <label className="ui-field">Phone<input name="phone" placeholder="+91…" required /></label>
        <label className="ui-field ui-wide">Address<input name="addressLine1" required /></label>
        <label className="ui-field">City<input name="city" required /></label>
        <label className="ui-field">State<input name="state" required /></label>
        <label className="ui-field">Pincode<input name="pinCode" pattern="[0-9]{6}" required /></label>
        <div className="ui-wide">
          <MapPicker value={pin} onChange={setPin} label="Pin your delivery location on the map" height={220} />
        </div>
        <button type="submit" className="ui-btn ui-wide">Save address</button>
      </form>
    </section>
  );
}
