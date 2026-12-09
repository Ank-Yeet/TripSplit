"use client";
import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Info, Loader2, Route as RouteIcon, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { report, useTrip } from "./context";
import { tripKeys } from "@/hooks/use-trip";
import { reorderStops, saveStopCoords } from "@/server/route";
import { MAX_OPTIMISE_STOPS, pathKm, shortestOrder, type LatLng } from "@/lib/route-opt";
import { cn } from "@/lib/utils";

const km = (x: number) => `${Math.round(x).toLocaleString("en-IN")} km`;

/** "Optimise route": geocode any unplaced stops, run Held-Karp, preview, apply in one write. */
export function OptimiseRouteButton() {
  const t = useTrip();
  const [open, setOpen] = useState(false);
  if (t.readOnly || t.stops.length < 3) return null;
  const tooMany = t.stops.length > MAX_OPTIMISE_STOPS;
  return (
    <>
      <Button variant="outline" size="sm" disabled={tooMany} onClick={() => setOpen(true)}
        title={tooMany ? `Works for up to ${MAX_OPTIMISE_STOPS} stops` : undefined}>
        <Sparkles /> Optimise route
      </Button>
      {open && <OptimiseDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function OptimiseDialog({ onClose }: { onClose: () => void }) {
  const t = useTrip();
  const qc = useQueryClient();
  const [stops] = useState(t.stops); // snapshot: the order we optimise from
  const [coords, setCoords] = useState<Record<string, LatLng | null>>(() =>
    Object.fromEntries(stops.filter((s) => s.lat !== null && s.lng !== null).map((s) => [s.id, { lat: s.lat!, lng: s.lng! }])));
  const [fixEnd, setFixEnd] = useState(true);
  const [busy, setBusy] = useState(false);

  // Geocode stops that have never been placed on the map (server route throttles to 1 req/s and caches).
  useEffect(() => {
    let alive = true;
    (async () => {
      for (const s of stops) {
        if (s.id in coords) continue;
        try {
          const res = await fetch(`/api/geocode?q=${encodeURIComponent(s.name)}`);
          const j = await res.json();
          if (!alive) return;
          const p = res.ok && j.result ? { lat: j.result.lat, lng: j.result.lng } : null;
          setCoords((c) => ({ ...c, [s.id]: p }));
          if (p) void saveStopCoords(s.id, p.lat, p.lng);
        } catch {
          if (alive) setCoords((c) => ({ ...c, [s.id]: null }));
        }
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pending = stops.filter((s) => !(s.id in coords)).length;
  const missing = stops.filter((s) => coords[s.id] === null);
  const ready = pending === 0 && missing.length === 0;

  const result = useMemo(() => {
    if (!ready) return null;
    const pts = stops.map((s) => coords[s.id]!);
    const best = shortestOrder(pts, fixEnd);
    const now = pathKm(pts, pts.map((_, i) => i));
    const changed = best.order.some((x, i) => x !== i) && now - best.km > 0.5;
    return { order: best.order.map((i) => stops[i]), km: best.km, now, changed };
  }, [ready, stops, coords, fixEnd]);

  const apply = async () => {
    if (!result) return;
    setBusy(true);
    const r = await reorderStops({
      trip_id: t.trip.id, from: stops.map((s) => s.id), order: result.order.map((s) => s.id), saved_km: result.now - result.km,
    });
    setBusy(false);
    qc.invalidateQueries({ queryKey: tripKeys.stops(t.trip.id) });
    qc.invalidateQueries({ queryKey: tripKeys.legs(t.trip.id) });
    if (report(r, `Route reordered, about ${km(result.now - result.km)} shorter`)) onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><RouteIcon className="size-5 text-primary" /> Optimise route</DialogTitle>
          <DialogDescription>
            Finds the shortest order that visits every stop once, starting from {stops[0].name}. It checks every possible order
            exactly (Held-Karp), using straight-line distances.
          </DialogDescription>
        </DialogHeader>

        <label className="flex min-h-11 items-center gap-3 rounded-lg bg-neutral-50 px-3 text-sm">
          <input type="checkbox" className="size-5 accent-primary" checked={fixEnd} onChange={(e) => setFixEnd(e.target.checked)} />
          <span>Keep <b>{stops[stops.length - 1].name}</b> as the final stop</span>
        </label>

        {pending > 0 && (
          <p role="status" className="flex items-center gap-2 text-sm text-neutral-600">
            <Loader2 className="size-4 animate-spin" /> Finding {pending} place{pending > 1 ? "s" : ""} on the map…
          </p>
        )}
        {missing.length > 0 && (
          <p className="flex items-start gap-1.5 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
            <Info className="mt-0.5 size-4 shrink-0" />
            Couldn&apos;t find {missing.map((s) => s.name).join(", ")} on the map. Rename {missing.length > 1 ? "them" : "it"} more specifically
            (e.g. “Ajmer, Rajasthan”) and try again.
          </p>
        )}

        {result && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-lg bg-neutral-50 p-2"><p className="text-xs text-neutral-500">Current order</p><p className="font-semibold">{km(result.now)}</p></div>
              <div className={cn("rounded-lg p-2", result.changed ? "bg-green-50" : "bg-neutral-50")}>
                <p className="text-xs text-neutral-500">Shortest order</p>
                <p className={cn("font-semibold", result.changed && "text-success")}>{km(result.km)}</p>
              </div>
            </div>
            {result.changed ? (
              <ol className="flex flex-wrap items-center gap-1 text-sm" aria-label="Suggested order">
                {result.order.map((s, i) => (
                  <li key={s.id} className="flex items-center gap-1">
                    {i > 0 && <ArrowRight className="size-3.5 text-neutral-400" aria-hidden />}
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 font-medium">{i + 1}. {s.name}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="rounded-lg bg-green-50 p-2 text-sm text-green-900">Your current order is already the shortest. Nice planning!</p>
            )}
            <p className="text-xs text-neutral-500">Travel modes for new pairs of neighbouring stops start empty. Pick them after applying.</p>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={apply} disabled={!result?.changed || busy}>
            {busy && <Loader2 className="animate-spin" />}Apply new order
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
