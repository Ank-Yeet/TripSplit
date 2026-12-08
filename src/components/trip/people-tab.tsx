"use client";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, MoreHorizontal, Pencil, Shield, ShieldOff, Undo2, UserPlus, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState, Money, PersonAvatar, Section } from "@/components/common";
import { report, useHelpers, useTrip } from "./context";
import { tripKeys } from "@/hooks/use-trip";
import { addPlaceholder, setLeftAt, setRole, updateProfile } from "@/server/members";
import { expensesDroppedByLeaving } from "@/lib/adapt";
import { formatDateTime, fromLocalInput, toLocalInput } from "@/lib/dates";
import type { MemberRow } from "@/lib/types";

export function PeopleTab({ onInvite }: { onInvite: () => void }) {
  const t = useTrip();
  const { day } = useHelpers();
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: tripKeys.all(t.trip.id) });
  const [leaving, setLeaving] = useState<MemberRow | null>(null);
  const [editing, setEditing] = useState<MemberRow | null>(null);
  const [adding, setAdding] = useState(false);
  const canAdmin = t.isAdmin && !t.readOnly;

  return (
    <div className="space-y-6">
      <Section title={`People · ${t.members.length}`} action={
        <div className="flex gap-2">
          {canAdmin && <Button variant="outline" size="sm" onClick={() => setAdding(true)}><UserPlus /> Add</Button>}
          <Button size="sm" onClick={onInvite}>Invite</Button>
        </div>
      }>
        {t.members.length <= 1 && (
          <EmptyState icon={Users} title="It's just you so far"
            body="Share the invite link. Friends who join later won't be charged for earlier expenses."
            action={<Button onClick={onInvite}>Invite friends</Button>} />
        )}
        <ul className="divide-y divide-neutral-100 overflow-hidden rounded-xl bg-white ring-1 ring-neutral-200">
          {t.members.map((m) => {
            const isMe = m.id === t.me.id;
            const net = t.ledger?.net.get(m.id) ?? 0;
            return (
              <li key={m.id} className="flex items-center gap-3 p-3">
                <PersonAvatar id={m.id} name={m.display_name} size={40} dim={!!m.left_at && Date.parse(m.left_at) <= Date.now()} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 font-medium">
                    {m.display_name}{isMe && <span className="text-neutral-500">(you)</span>}
                    {m.role === "admin" && <Badge variant="secondary">Admin</Badge>}
                    {!m.user_id && <Badge variant="outline">Not joined yet</Badge>}
                  </p>
                  <p className="text-xs text-neutral-500">
                    Joined Day {day(m.joined_at)} · {formatDateTime(m.joined_at)}
                    {m.left_at && <> · <span className="text-red-700">Left Day {day(m.left_at)}</span></>}
                    {m.upi_id && <> · UPI {m.upi_id}</>}
                  </p>
                </div>
                <Money paise={net} currency={t.trip.base_currency} signed
                  className={net > 0 ? "text-sm font-semibold text-success" : net < 0 ? "text-sm font-semibold text-danger" : "text-sm text-neutral-400"} />
                {(canAdmin || isMe) && (
                  <DropdownMenu>
                    <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`Actions for ${m.display_name}`} />}>
                      <MoreHorizontal />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-52">
                      {(isMe || t.isAdmin) && <DropdownMenuItem onClick={() => setEditing(m)}><Pencil /> Edit name / UPI</DropdownMenuItem>}
                      {canAdmin && !m.left_at && <DropdownMenuItem onClick={() => setLeaving(m)}><LogOut /> Mark as left…</DropdownMenuItem>}
                      {canAdmin && m.left_at && (
                        <DropdownMenuItem onClick={async () => {
                          if (report(await setLeftAt({ member_id: m.id, version: m.version, left_at: null }), `${m.display_name} is back on the trip`)) refresh();
                        }}><Undo2 /> Undo “left”</DropdownMenuItem>
                      )}
                      {canAdmin && m.user_id && (m.role === "admin"
                        ? <DropdownMenuItem onClick={async () => { if (report(await setRole({ member_id: m.id, version: m.version, role: "member" }), "Role updated")) refresh(); }}><ShieldOff /> Make member</DropdownMenuItem>
                        : <DropdownMenuItem onClick={async () => { if (report(await setRole({ member_id: m.id, version: m.version, role: "admin" }), "Role updated")) refresh(); }}><Shield /> Make admin</DropdownMenuItem>)}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-neutral-500">
          Admins can edit trip settings, mark people as left, include people outside their dates in an expense, and close the trip.
          Everyone can edit the route and add expenses.
        </p>
      </Section>

      {leaving && <LeaveDialog member={leaving} onClose={() => setLeaving(null)} onDone={refresh} />}
      {editing && <ProfileDialog member={editing} onClose={() => setEditing(null)} onDone={refresh} />}
      {adding && <PlaceholderDialog onClose={() => setAdding(false)} onDone={refresh} />}
    </div>
  );
}

function LeaveDialog({ member, onClose, onDone }: { member: MemberRow; onClose: () => void; onDone: () => void }) {
  const t = useTrip();
  const { day } = useHelpers();
  const [when, setWhen] = useState(toLocalInput(Date.now()));
  const [busy, setBusy] = useState(false);
  const iso = when ? fromLocalInput(when) : null;
  const dropped = iso ? expensesDroppedByLeaving(member, iso, t.expenses) : [];
  const save = async () => {
    if (!iso) return;
    setBusy(true);
    const r = await setLeftAt({ member_id: member.id, version: member.version, left_at: iso });
    setBusy(false);
    if (report(r, `${member.display_name} marked as left`)) { onDone(); onClose(); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Mark {member.display_name} as left</DialogTitle>
          <DialogDescription>They won&apos;t share “everyone” expenses from this moment on. You can undo this.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="left-at">Left at</Label>
          <Input id="left-at" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        </div>
        <div className="rounded-lg bg-neutral-50 p-3 text-sm">
          {dropped.length === 0 ? <p className="text-neutral-600">No existing expenses change.</p> : (
            <>
              <p className="mb-1 font-medium">These {dropped.length} expense{dropped.length > 1 ? "s" : ""} will no longer include them:</p>
              <ul className="max-h-40 space-y-1 overflow-y-auto">
                {dropped.map((e) => (
                  <li key={e.id} className="flex justify-between gap-2">
                    <span className="truncate">Day {day(e.spent_at)} · {e.title}</span>
                    <Money paise={e.amount_paise} currency={t.trip.base_currency} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={busy || !iso}>Mark as left</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ProfileDialog({ member, onClose, onDone }: { member: MemberRow; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(member.display_name);
  const [upi, setUpi] = useState(member.upi_id ?? "");
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await updateProfile({ member_id: member.id, version: member.version, display_name: name, upi_id: upi || null });
    setBusy(false);
    if (report(r, "Saved")) { onDone(); onClose(); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={save} className="space-y-4">
          <DialogHeader><DialogTitle>Edit {member.display_name}</DialogTitle></DialogHeader>
          <div className="space-y-2"><Label htmlFor="p-name">Name</Label><Input id="p-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></div>
          <div className="space-y-2">
            <Label htmlFor="p-upi">UPI ID (optional)</Label>
            <Input id="p-upi" value={upi} onChange={(e) => setUpi(e.target.value)} placeholder="name@okbank" inputMode="email" autoCapitalize="none" />
            <p className="text-xs text-neutral-500">Friends who owe you get a “Pay via UPI” button.</p>
          </div>
          <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>Save</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PlaceholderDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const t = useTrip();
  const [name, setName] = useState("");
  const [when, setWhen] = useState(toLocalInput(Date.now()));
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await addPlaceholder({ trip_id: t.trip.id, display_name: name, joined_at: fromLocalInput(when) });
    setBusy(false);
    if (report(r, `${name} added`)) { onDone(); onClose(); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={save} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Add someone who hasn&apos;t joined yet</DialogTitle>
            <DialogDescription>When they join with the same name, they take over this spot.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2"><Label htmlFor="ph-name">Name</Label><Input id="ph-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus /></div>
          <div className="space-y-2"><Label htmlFor="ph-when">Joins the trip at</Label><Input id="ph-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></div>
          <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy || !name.trim()}>Add</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
