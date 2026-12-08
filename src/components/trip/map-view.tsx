"use client";
import { useEffect, useMemo, useState } from "react";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from "react-leaflet";
import { Info } from "lucide-react";
import { useTrip } from "./context";
import { MODE_META } from "@/lib/meta";
import { saveStopCoords } from "@/server/route";

function numberedIcon(n: number) {
  return L.divIcon({
    className: "",
    html: `<div style="background:#0F766E;color:#fff;width:28px;height:28px;border-radius:9999px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.3)">${n}</div>`,
    iconSize: [28, 28], iconAnchor: [14, 14],
  });
}

function Fit({ points }: { points: [number, number][] }) {
  const map = useMap();
  const key = points.map((p) => p.join(",")).join("|");
  useEffect(() => {
    if (points.length === 1) map.setView(points[0], 9);
    else if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [30, 30] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

export function MapView() {
  const t = useTrip();
  const [coords, setCoords] = useState<Record<string, [number, number] | null>>({});
  const [failed, setFailed] = useState<string[]>([]);

  // Geocode stops without coordinates, one at a time (the server route throttles to 1 req/s).
  useEffect(() => {
    let alive = true;
    (async () => {
      for (const s of t.stops) {
        if (s.lat !== null && s.lng !== null) continue;
        if (s.id in coords) continue;
        try {
          const res = await fetch(`/api/geocode?q=${encodeURIComponent(s.name)}`);
          const j = await res.json();
          if (!alive) return;
          if (res.ok && j.result) {
            setCoords((c) => ({ ...c, [s.id]: [j.result.lat, j.result.lng] }));
            if (!t.readOnly) void saveStopCoords(s.id, j.result.lat, j.result.lng);
          } else {
            setCoords((c) => ({ ...c, [s.id]: null }));
            setFailed((f) => [...f, s.name]);
          }
        } catch {
          if (!alive) return;
          setCoords((c) => ({ ...c, [s.id]: null }));
          setFailed((f) => [...f, s.name]);
        }
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.stops.map((s) => s.id + s.name + s.lat).join()]);

  const placed = useMemo(() => t.stops.map((s, i) => {
    const p: [number, number] | null = s.lat !== null && s.lng !== null ? [s.lat, s.lng] : coords[s.id] ?? null;
    return { stop: s, index: i, p };
  }), [t.stops, coords]);
  const points = placed.filter((x) => x.p).map((x) => x.p!) as [number, number][];

  const lines = placed.slice(0, -1).map((a, i) => {
    const b = placed[i + 1];
    if (!a.p || !b.p) return null;
    const leg = t.legs.find((l) => l.from_stop === a.stop.id && l.to_stop === b.stop.id);
    const meta = leg ? MODE_META[leg.mode] : null;
    return { key: a.stop.id + b.stop.id, positions: [a.p, b.p] as [number, number][], color: meta?.color ?? "#a3a3a3", dash: meta?.dash ?? (meta ? undefined : "4 6"), label: meta?.label ?? "No mode" };
  }).filter(Boolean) as { key: string; positions: [number, number][]; color: string; dash?: string; label: string }[];

  const pending = t.stops.filter((s) => s.lat === null && !(s.id in coords)).length;

  return (
    <div className="space-y-2">
      <div className="h-[420px] overflow-hidden rounded-xl ring-1 ring-neutral-200">
        <MapContainer center={[22.5, 78.9]} zoom={4} className="h-full w-full" scrollWheelZoom={false}>
          <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          {lines.map((l) => <Polyline key={l.key} positions={l.positions} pathOptions={{ color: l.color, weight: 5, dashArray: l.dash }} />)}
          {placed.filter((x) => x.p).map((x) => (
            <Marker key={x.stop.id} position={x.p!} icon={numberedIcon(x.index + 1)}>
              <Popup>{x.index + 1}. {x.stop.name}</Popup>
            </Marker>
          ))}
          <Fit points={points} />
        </MapContainer>
      </div>
      <ul className="flex flex-wrap gap-3 text-xs text-neutral-600" aria-label="Map legend">
        {Object.entries(MODE_META).map(([k, m]) => (
          <li key={k} className="flex items-center gap-1">
            <svg width="22" height="6" aria-hidden><line x1="0" y1="3" x2="22" y2="3" stroke={m.color} strokeWidth="4" strokeDasharray={m.dash} /></svg>
            {m.label}
          </li>
        ))}
      </ul>
      {pending > 0 && <p className="text-xs text-neutral-500">Finding {pending} place{pending > 1 ? "s" : ""} on the map…</p>}
      {failed.length > 0 && (
        <p className="flex items-start gap-1.5 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          Couldn&apos;t find {failed.join(", ")} on the map, so {failed.length > 1 ? "they aren't" : "it isn't"} plotted. Try a more specific name (e.g. “Ajmer, Rajasthan”).
        </p>
      )}
    </div>
  );
}
