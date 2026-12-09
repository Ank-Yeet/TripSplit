"use client";
import { useState } from "react";
import dynamic from "next/dynamic";
import { useQueryClient } from "@tanstack/react-query";
import {
  DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, Clock, GripVertical, List, Loader2, Map as MapIcon, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState, ListSkeleton, Section } from "@/components/common";
import { report, useHelpers, useTrip } from "./context";
import { ConfirmDialog } from "./confirm";
import { OptimiseRouteButton } from "./optimise-route";
import { tripKeys } from "@/hooks/use-trip";
import { addStop, moveStop, removeStop, setLegMode, updateStop } from "@/server/route";
import { MODE_META } from "@/lib/meta";
import { byPosition, indexAfter, planInsert } from "@/lib/positions";
import { formatDateTime, formatDuration, fromLocalInput, toLocalInput } from "@/lib/dates";
import { TRAVEL_MODES, type LegRow, type StopRow, type TravelMode } from "@/lib/types";
import { cn } from "@/lib/utils";

const MapView = dynamic(() => import("./map-view").then((m) => m.MapView), {
  ssr: false, loading: () => <ListSkeleton rows={3} />,
});

export function RouteTab() {
  const t = useTrip();
  const qc = useQueryClient();
  const [view, setView] = useState<"list" | "map">("list");
  const [editing, setEditing] = useState<StopRow | null>(null);
  const [insertAfter, setInsertAfter] = useState<string | null | undefined>(undefined); // undefined = closed
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const stops = t.stops;
  const legOf = (a: string, b: string) => t.legs.find((l) => l.from_stop === a && l.to_stop === b);
  const editable = !t.readOnly;

  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = stops.findIndex((s) => s.id === active.id), to = stops.findIndex((s) => s.id === over.id);
    const moved = arrayMove(stops, from, to);
    const afterId = moved[to - 1]?.id ?? null;
    const stop = stops[from];
    // Optimistic: compute the same key the server will and reorder locally.
    const others = stops.filter((s) => s.id !== stop.id);
    const plan = planInsert(others, indexAfter(others, afterId));
    const key = tripKeys.stops(t.trip.id);
    const prev = qc.getQueryData<StopRow[]>(key);
    qc.setQueryData<StopRow[]>(key, (old) => (old ?? []).map((s) => {
      if (s.id === stop.id) return { ...s, position: plan.position };
      const u = plan.updates.find((x) => x.id === s.id);
      return u ? { ...s, position: u.position } : s;
    }).sort(byPosition));
    const r = await moveStop({ stop_id: stop.id, version: stop.version, after_id: afterId });
    if (!report(r)) qc.setQueryData(key, prev);
    qc.invalidateQueries({ queryKey: tripKeys.stops(t.trip.id) });
    qc.invalidateQueries({ queryKey: tripKeys.legs(t.trip.id) });
  };

  return (
    <div className="space-y-4">
      <Section title={`Route · ${stops.length} stop${stops.length === 1 ? "" : "s"}`} action={
        <div className="flex rounded-lg bg-neutral-100 p-1" role="tablist" aria-label="Route view">
          {(["list", "map"] as const).map((v) => (
            <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)}
              className={cn("flex h-9 items-center gap-1 rounded-md px-3 text-sm font-medium", view === v ? "bg-white shadow-sm" : "text-neutral-600")}>
              {v === "list" ? <List className="size-4" /> : <MapIcon className="size-4" />}{v === "list" ? "List" : "Map"}
            </button>
          ))}
        </div>
      }>
        {view === "map" ? <MapView /> : (
          <>
            {editable && stops.length >= 3 && <div className="flex justify-end"><OptimiseRouteButton /></div>}
            {stops.length === 0 && (
              <EmptyState icon={MapPin} title="No stops yet" body="Add where you're starting from and where you're going." />
            )}
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
              <SortableContext items={stops.map((s) => s.id)} strategy={verticalListSortingStrategy}>
                <ol className="space-y-0">
                  {stops.map((s, i) => (
                    <li key={s.id}>
                      <StopCard stop={s} index={i} editable={editable} onEdit={() => setEditing(s)} />
                      {i < stops.length - 1 && (
                        <LegConnector from={s} to={stops[i + 1]} leg={legOf(s.id, stops[i + 1].id)} editable={editable}
                          inserting={insertAfter === s.id} onInsert={() => setInsertAfter(s.id)} onCancel={() => setInsertAfter(undefined)} />
                      )}
                    </li>
                  ))}
                </ol>
              </SortableContext>
            </DndContext>
            {editable && <AddStopInline afterId={undefined} placeholder={stops.length ? "Add a stop at the end…" : "Starting point, e.g. Delhi"} />}
            {stops.length > 1 && editable && <p className="text-xs text-neutral-500">Tip: drag the handle (or focus it and use Space + arrow keys) to reorder stops.</p>}
          </>
        )}
      </Section>
      {editing && <StopDialog stop={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function StopCard({ stop, index, editable, onEdit }: { stop: StopRow; index: number; editable: boolean; onEdit: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: stop.id, disabled: !editable });
  const { day } = useHelpers();
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("flex items-center gap-2 rounded-xl bg-white p-2 ring-1 ring-neutral-200", isDragging && "z-10 shadow-lg ring-primary")}>
      {editable && (
        <button {...attributes} {...listeners} aria-label={`Reorder ${stop.name}`}
          className="flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none active:cursor-grabbing">
          <GripVertical className="size-5" />
        </button>
      )}
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-white">{index + 1}</span>
      <button onClick={onEdit} className="min-w-0 flex-1 rounded-lg p-1 text-left hover:bg-neutral-50 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none">
        <p className="truncate font-semibold">{stop.name}</p>
        <p className="flex flex-wrap gap-x-2 text-xs text-neutral-500">
          {stop.arrive_at && <span>Arrive Day {day(stop.arrive_at)}, {formatDateTime(stop.arrive_at)}</span>}
          {stop.depart_at && <span>Leave Day {day(stop.depart_at)}, {formatDateTime(stop.depart_at)}</span>}
          {stop.stay_minutes ? <span className="inline-flex items-center gap-0.5"><Clock className="size-3" />{formatDuration(stop.stay_minutes)}</span> : null}
          {stop.notes && <span className="truncate">· {stop.notes}</span>}
        </p>
      </button>
      {editable && <Button variant="ghost" size="icon" onClick={onEdit} aria-label={`Edit ${stop.name}`}><Pencil className="size-4" /></Button>}
    </div>
  );
}

function LegConnector({ from, to, leg, editable, inserting, onInsert, onCancel }: {
  from: StopRow; to: StopRow; leg?: LegRow; editable: boolean; inserting: boolean; onInsert: () => void; onCancel: () => void;
}) {
  const t = useTrip();
  const qc = useQueryClient();
  const meta = leg ? MODE_META[leg.mode] : null;
  const Icon = meta?.icon;
  const pick = async (mode: TravelMode) => {
    const key = tripKeys.legs(t.trip.id);
    const prev = qc.getQueryData<LegRow[]>(key);
    qc.setQueryData<LegRow[]>(key, (old) => [
      ...(old ?? []).filter((l) => !(l.from_stop === from.id && l.to_stop === to.id)),
      { trip_id: t.trip.id, from_stop: from.id, to_stop: to.id, mode, notes: null, updated_at: new Date().toISOString() },
    ]);
    const r = await setLegMode({ trip_id: t.trip.id, from_stop: from.id, to_stop: to.id, mode });
    if (!report(r)) qc.setQueryData(key, prev);
    qc.invalidateQueries({ queryKey: key });
  };
  return (
    <div className="relative ml-[3.6rem] flex flex-col gap-1 border-l-2 border-dashed py-2 pl-4" style={{ borderColor: meta?.color ?? "#d4d4d4" }}>
      <div className="flex flex-wrap items-center gap-2">
        {editable ? (
          <DropdownMenu>
            <DropdownMenuTrigger render={
              <button className={cn("inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium ring-1 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none",
                meta ? "text-white ring-transparent" : "bg-white text-neutral-600 ring-neutral-300 ring-dashed")}
                style={meta ? { background: meta.color } : undefined}
                aria-label={`Travel mode from ${from.name} to ${to.name}: ${meta?.label ?? "not chosen"}`} />
            }>
              {Icon && <Icon className="size-4" />}{meta?.label ?? "Choose mode"}<ChevronDown className="size-3.5 opacity-70" />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-44">
              {TRAVEL_MODES.map((m) => {
                const M = MODE_META[m];
                return (
                  <DropdownMenuItem key={m} onClick={() => pick(m)}>
                    <M.icon style={{ color: M.color }} /> {M.label}{leg?.mode === m ? " ✓" : ""}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-white" style={{ background: meta?.color ?? "#a3a3a3" }}>
            {Icon && <Icon className="size-4" />}{meta?.label ?? "No mode"}
          </span>
        )}
        {editable && !inserting && (
          <Button variant="ghost" size="sm" onClick={onInsert} className="text-primary"><Plus /> Insert stop</Button>
        )}
      </div>
      {inserting && <AddStopInline afterId={from.id} placeholder={`Between ${from.name} and ${to.name}…`} autoFocus onDone={onCancel} />}
    </div>
  );
}

function AddStopInline({ afterId, placeholder, autoFocus, onDone }: {
  afterId: string | null | undefined; placeholder: string; autoFocus?: boolean; onDone?: () => void;
}) {
  const t = useTrip();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const r = await addStop({ trip_id: t.trip.id, name, after_id: afterId });
    setBusy(false);
    if (report(r, `${name.trim()} added`)) {
      setName("");
      onDone?.();
      qc.invalidateQueries({ queryKey: tripKeys.stops(t.trip.id) });
      qc.invalidateQueries({ queryKey: tripKeys.legs(t.trip.id) });
    }
  };
  return (
    <form onSubmit={submit} className="flex gap-2 pt-2">
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={placeholder} aria-label="Stop name"
        autoFocus={autoFocus} maxLength={80} onKeyDown={(e) => e.key === "Escape" && onDone?.()} />
      <Button type="submit" disabled={busy || !name.trim()}>{busy ? <Loader2 className="animate-spin" /> : <Plus />} Add</Button>
      {onDone && <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>}
    </form>
  );
}

function StopDialog({ stop, onClose }: { stop: StopRow; onClose: () => void }) {
  const t = useTrip();
  const qc = useQueryClient();
  const fresh = t.stops.find((s) => s.id === stop.id);
  const [base, setBase] = useState(stop);
  const [d, setD] = useState({
    name: stop.name,
    arrive: stop.arrive_at ? toLocalInput(Date.parse(stop.arrive_at)) : "",
    depart: stop.depart_at ? toLocalInput(Date.parse(stop.depart_at)) : "",
    stay: stop.stay_minutes ? String(Math.round(stop.stay_minutes / 60 * 10) / 10) : "",
    notes: stop.notes ?? "",
  });
  const [conflictNote, setConflictNote] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [busy, setBusy] = useState(false);
  const computed = d.arrive && d.depart ? Math.round((Date.parse(fromLocalInput(d.depart)) - Date.parse(fromLocalInput(d.arrive))) / 60000) : null;
  const readOnly = t.readOnly;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await updateStop({
      stop_id: stop.id, version: base.version, name: d.name,
      arrive_at: d.arrive ? fromLocalInput(d.arrive) : null, depart_at: d.depart ? fromLocalInput(d.depart) : null,
      stay_minutes: computed ?? (d.stay ? Math.round(Number(d.stay) * 60) : null), notes: d.notes || null,
    });
    setBusy(false);
    if (r.ok) { onClose(); qc.invalidateQueries({ queryKey: tripKeys.stops(t.trip.id) }); return; }
    report(r);
    if (r.code === "CONFLICT") {
      await qc.invalidateQueries({ queryKey: tripKeys.stops(t.trip.id) });
      const latest = qc.getQueryData<StopRow[]>(tripKeys.stops(t.trip.id))?.find((s) => s.id === stop.id);
      if (latest) {
        setBase(latest);
        setConflictNote(`Latest saved version: “${latest.name}”${latest.notes ? `, notes: ${latest.notes}` : ""}. Your draft is kept — save again to overwrite.`);
      }
    }
  };
  const del = async () => {
    const r = await removeStop(stop.id);
    if (report(r, `${stop.name} removed`)) {
      onClose();
      qc.invalidateQueries({ queryKey: tripKeys.stops(t.trip.id) });
      qc.invalidateQueries({ queryKey: tripKeys.legs(t.trip.id) });
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form onSubmit={save} className="space-y-4">
          <DialogHeader><DialogTitle>{readOnly ? stop.name : `Edit ${stop.name}`}</DialogTitle></DialogHeader>
          {!fresh && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">Someone removed this stop.</p>}
          {conflictNote && <p role="status" className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">{conflictNote}</p>}
          <fieldset disabled={readOnly} className="space-y-4">
            <div className="space-y-1.5"><Label htmlFor="s-name">Name</Label><Input id="s-name" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} maxLength={80} /></div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="s-arr">Arrive</Label><Input id="s-arr" type="datetime-local" value={d.arrive} onChange={(e) => setD({ ...d, arrive: e.target.value })} /></div>
              <div className="space-y-1.5"><Label htmlFor="s-dep">Depart</Label><Input id="s-dep" type="datetime-local" value={d.depart} onChange={(e) => setD({ ...d, depart: e.target.value })} /></div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="s-stay">Stay (hours)</Label>
              {computed !== null ? (
                <p id="s-stay" className="flex h-11 items-center rounded-lg bg-neutral-50 px-3 text-sm">{computed >= 0 ? formatDuration(computed) : "Departure is before arrival"} <span className="ml-2 text-neutral-500">(from arrive/depart)</span></p>
              ) : (
                <Input id="s-stay" type="number" inputMode="decimal" min={0} step={0.5} value={d.stay} onChange={(e) => setD({ ...d, stay: e.target.value })} />
              )}
            </div>
            <div className="space-y-1.5"><Label htmlFor="s-notes">Notes</Label><Textarea id="s-notes" value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} maxLength={500} /></div>
          </fieldset>
          <DialogFooter className="flex-row justify-between gap-2 sm:justify-between">
            {!readOnly && <Button type="button" variant="destructive" onClick={() => setConfirmDel(true)}><Trash2 /> Remove</Button>}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose}>{readOnly ? "Close" : "Cancel"}</Button>
              {!readOnly && <Button type="submit" disabled={busy || !fresh}>{busy && <Loader2 className="animate-spin" />}Save</Button>}
            </div>
          </DialogFooter>
        </form>
        <ConfirmDialog open={confirmDel} onOpenChange={setConfirmDel} destructive title={`Remove ${stop.name}?`}
          body="The legs to and from this stop are removed too. If the stops either side had a leg before, its mode comes back."
          confirm="Remove stop" onConfirm={del} />
      </DialogContent>
    </Dialog>
  );
}
