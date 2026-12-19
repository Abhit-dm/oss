import { useEffect, useState } from "react";

/**
 * The delivery pincode is the core filter. It is kept on the device so the
 * header, the shop and the homepage always agree, and survives reloads.
 */
const STORAGE_KEY = "oss.pincode";
const CHANGE_EVENT = "oss:pincode-change";

export const isValidPincode = (value: string): boolean => /^[0-9]{6}$/.test(value);

export function readPincode(): string | null {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored && isValidPincode(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function writePincode(value: string | null): void {
  try {
    if (value) window.localStorage.setItem(STORAGE_KEY, value);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be blocked (private mode). The filter then lasts for this page only.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function usePincode(): string | null {
  const [pincode, setPincode] = useState<string | null>(() => readPincode());

  useEffect(() => {
    const sync = () => setPincode(readPincode());
    window.addEventListener(CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return pincode;
}
