import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerIconRetina from "leaflet/dist/images/marker-icon-2x.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

// Bundlers break Leaflet's default marker lookup, so the marker images are supplied explicitly.
L.Icon.Default.mergeOptions({ iconUrl: markerIcon, iconRetinaUrl: markerIconRetina, shadowUrl: markerShadow });

export type LatLng = { latitude: number; longitude: number };

type Props = {
  value: LatLng | null;
  /** When provided, clicking the map moves the pin and reports the new position. */
  onChange?: (value: LatLng) => void;
  height?: number;
  label: string;
};

// Free OpenStreetMap tiles. Fine for testing and small volumes; the tile usage policy requires attribution, which is shown.
const TILE_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const DEFAULT_CENTER: L.LatLngTuple = [12.9716, 77.5946];

/** Interactive map for picking a point (or showing one read-only). */
export function MapPicker({ value, onChange, height = 260, label }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const center: L.LatLngTuple = value ? [value.latitude, value.longitude] : DEFAULT_CENTER;
    const map = L.map(containerRef.current, { scrollWheelZoom: false }).setView(center, value ? 16 : 13);
    L.tileLayer(TILE_URL, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(map);
    map.on("click", (event: L.LeafletMouseEvent) => {
      onChangeRef.current?.({ latitude: round(event.latlng.lat), longitude: round(event.latlng.lng) });
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // The map is created once; later value changes are applied by the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!value) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    const position: L.LatLngTuple = [value.latitude, value.longitude];
    if (markerRef.current) {
      markerRef.current.setLatLng(position);
    } else {
      markerRef.current = L.marker(position).addTo(map);
    }
    map.panTo(position);
  }, [value]);

  return (
    <div className="map-picker">
      <div ref={containerRef} role="application" aria-label={label} style={{ height, width: "100%", borderRadius: 8 }} />
      <p className="portal-muted map-picker-hint">
        {onChange ? "Click the map to place the pin." : "Map shows the pinned location."}
        {value ? ` (${value.latitude.toFixed(5)}, ${value.longitude.toFixed(5)})` : " No location pinned yet."}
      </p>
    </div>
  );
}

function round(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}
