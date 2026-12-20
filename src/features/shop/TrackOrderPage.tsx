import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerIconRetina from "leaflet/dist/images/marker-icon-2x.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
import { errorMessage } from "../../api/api-client";
import { trackingApi, type OrderTracking } from "../../api/portal-api";
import { Header } from "../../ui/Header";

L.Icon.Default.mergeOptions({ iconUrl: markerIcon, iconRetinaUrl: markerIconRetina, shadowUrl: markerShadow });

const REFRESH_MS = 15_000;
const TILE_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

// Each step is reached once the delivery reaches one of these statuses.
const steps: { label: string; reachedAt: string[] }[] = [
  { label: "Order placed", reachedAt: ["assigned", "accepted", "reaching_pickup", "arrived_pickup", "picked_up", "on_the_way", "reaching_customer", "delivered"] },
  { label: "Delivery partner accepted", reachedAt: ["accepted", "reaching_pickup", "arrived_pickup", "picked_up", "on_the_way", "reaching_customer", "delivered"] },
  { label: "Picked up from the shop", reachedAt: ["picked_up", "on_the_way", "reaching_customer", "delivered"] },
  { label: "On the way", reachedAt: ["on_the_way", "reaching_customer", "delivered"] },
  { label: "Delivered", reachedAt: ["delivered"] },
];

export function TrackOrderPage() {
  const orderId = new URLSearchParams(window.location.search).get("order") ?? "";
  const [tracking, setTracking] = useState<OrderTracking | null>(null);
  const [error, setError] = useState(orderId ? "" : "Open a tracking link from your orders.");
  const [updated, setUpdated] = useState<Date | null>(null);

  useEffect(() => {
    if (!orderId) return;
    let active = true;
    async function load() {
      try {
        const result = await trackingApi.order(orderId);
        if (!active) return;
        setTracking(result);
        setUpdated(new Date());
        setError("");
      } catch (caught) {
        if (active) setError(errorMessage(caught, "We could not load this order. It may belong to another account."));
      }
    }
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [orderId]);

  const reached = tracking?.deliveryStatus ?? null;
  const location = tracking?.location ?? null;

  return (
    <>
      <Header />
      <main className="oss-page">
        <div className="oss-page-head">
          <div>
            <h1>{tracking ? `Order ${tracking.orderNumber}` : "Track your order"}</h1>
            <span className="oss-muted">Pay cash when your order arrives. Your location is shared only while a delivery is on its way.</span>
          </div>
        </div>
        {error && <p className="oss-alert oss-alert-error" role="alert">{error}</p>}
        {!tracking && !error && <p className="oss-muted" role="status">Loading your order…</p>}
        {tracking && (
          <div className="oss-track">
            <section className="oss-card" aria-labelledby="progress-title">
              <h2 id="progress-title" className="oss-wizard-title">Progress</h2>
              <ol className="oss-track-steps">
                {steps.map((step) => {
                  const done = step.label === "Order placed" || (reached !== null && step.reachedAt.includes(reached));
                  return <li key={step.label} className={done ? "done" : ""}>{step.label}</li>;
                })}
              </ol>
              <p className="oss-muted oss-admin-hint">
                {tracking.driverFirstName ? `Delivery partner: ${tracking.driverFirstName}.` : "A delivery partner is not assigned yet."}
                {updated ? ` Updated ${updated.toLocaleTimeString("en-IN")}.` : ""}
              </p>
            </section>
            <section className="oss-card" aria-labelledby="map-title">
              <h2 id="map-title" className="oss-wizard-title">Delivery partner location</h2>
              {location
                ? <LiveMap latitude={location.latitude} longitude={location.longitude} />
                : <p className="oss-muted">The location appears here once the delivery partner starts moving.</p>}
              {location && (
                <p className="oss-muted oss-admin-hint">Last location at {new Date(location.capturedAt).toLocaleTimeString("en-IN")}.</p>
              )}
            </section>
          </div>
        )}
      </main>
    </>
  );
}

function LiveMap({ latitude, longitude }: { latitude: number; longitude: number }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, { scrollWheelZoom: false }).setView([latitude, longitude], 16);
    L.tileLayer(TILE_URL, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(map);
    markerRef.current = L.marker([latitude, longitude]).addTo(map);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    markerRef.current?.setLatLng([latitude, longitude]);
    mapRef.current?.panTo([latitude, longitude]);
  }, [latitude, longitude]);

  return <div ref={containerRef} className="oss-track-map" role="region" aria-label="Map of the delivery partner's last location" />;
}
