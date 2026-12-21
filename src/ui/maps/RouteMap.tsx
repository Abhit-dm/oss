import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

type MapStop = {
  sequence: number;
  latitude: number | null;
  longitude: number | null;
  groupLabel: string | null;
  status: string;
};

type Props = {
  pickup: { latitude: number; longitude: number } | null;
  stops: MapStop[];
  height?: number;
};

// Same free OpenStreetMap tiles as MapPicker; attribution is shown as their policy requires.
const TILE_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/**
 * Read-only map of a route: the store, then each stop in visiting order.
 * Lines join the stops in straight lines. They are not road directions, and no live location is shown.
 */
export function RouteMap({ pickup, stops, height = 260 }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const located = stops.filter((stop) => stop.latitude !== null && stop.longitude !== null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || (!pickup && located.length === 0)) return;
    const map = L.map(container, { scrollWheelZoom: false });
    L.tileLayer(TILE_URL, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(map);

    const path: L.LatLngTuple[] = [];
    if (pickup) {
      const store: L.LatLngTuple = [pickup.latitude, pickup.longitude];
      path.push(store);
      L.marker(store, { icon: L.divIcon({ className: "route-pin route-pin-store", html: "S", iconSize: [26, 26] }) })
        .bindTooltip("Store")
        .addTo(map);
    }
    for (const stop of located) {
      const position: L.LatLngTuple = [stop.latitude!, stop.longitude!];
      path.push(position);
      const label = `Stop ${stop.sequence}${stop.groupLabel ? ` · Group ${stop.groupLabel}` : ""}`;
      L.marker(position, {
        icon: L.divIcon({
          className: `route-pin ${stop.status === "delivered" ? "route-pin-done" : ""}`,
          html: String(stop.sequence),
          iconSize: [26, 26],
        }),
      }).bindTooltip(label).addTo(map);
    }
    if (path.length > 1) L.polyline(path, { color: "#1f6f5b", weight: 3, dashArray: "6 6" }).addTo(map);
    if (path.length > 0) map.fitBounds(L.latLngBounds(path), { padding: [24, 24] });
    else map.setView([12.9716, 77.5946], 12);
    return () => {
      map.remove();
    };
    // Rebuilt when the route's points change; the map is cheap to rebuild.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify({ pickup, stops: located })]);

  if (!pickup && located.length === 0) return null;
  return (
    <div style={{ display: "grid", gap: 4, marginBottom: 12 }}>
      <div ref={containerRef} style={{ height, width: "100%", borderRadius: 8 }} aria-label="Route map" />
      <span className="oss-muted" style={{ fontSize: 12 }}>Straight-line order between points. Follow the stop numbers, not the lines.</span>
    </div>
  );
}
