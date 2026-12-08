"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, Loader2, ShieldAlert, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { AvatarStack, Money, PersonAvatar } from "@/components/common";
import { report, useHelpers, useTrip } from "./context";
import { tripKeys } from "@/hooks/use-trip";
import { saveExpense, setExpenseDeleted } from "@/server/expenses";
import { toLedgerMember, validateExpense, type ExpenseInput } from "@/lib/adapt";
import { isActiveAt } from "@/lib/ledger";
import { CATEGORY_META, QUICK_PICKS } from "@/lib/meta";
import { formatMoney, paiseToDecimalString, parseToPaise } from "@/lib/money";
import { fromLocalInput, toLocalInput } from "@/lib/dates";
import { CATEGORIES, type Category, type ExpenseRow, type MemberRow, type SplitType } from "@/lib/types";
import { cn } from "@/lib/utils";

export type ExpenseSheetState =
  | null
  | { mode: "quick" }
  | { mode: "full"; expense?: ExpenseRow; fixed?: boolean; draft?: Draft };

export interface Draft {
  amount: string; title: string; category: Category; when: string; paid_by: string;
  custom: boolean; split: SplitType; selected: string[]; exact: Record<string, string>; weights: Record<string, string>;
  stop_id: string; is_fixed: boolean;
}

function draftFrom(e: ExpenseRow | undefined, me: MemberRow, members: MemberRow[], fixed?: boolean): Draft {
  if (!e) {
    const now = Date.now();
    return {
      amount: "", title: "", category: fixed ? "stay" : "food", when: toLocalInput(now), paid_by: me.id,
      custom: !!fixed, split: "equal",
      selected: members.filter((m) => isActiveAt(toLedgerMember(m), now)).map((m) => m.id),
      exact: {}, weights: {}, stop_id: "", is_fixed: !!fixed,
    };
  }
  const parts = e.expense_participants ?? [];
  return {
    amount: paiseToDecimalString(e.amount_paise), title: e.title, category: e.category, when: toLocalInput(Date.parse(e.spent_at)),
    paid_by: e.paid_by, custom: e.scope === "CUSTOM", split: e.split,
    selected: e.scope === "CUSTOM" ? parts.map((p) => p.member_id)
      : members.filter((m) => isActiveAt(toLedgerMember(m), Date.parse(e.spent_at))).map((m) => m.id),
    exact: Object.fromEntries(parts.map((p) => [p.member_id, p.exact_paise !== null ? paiseToDecimalString(p.exact_paise) : ""])),
    weights: Object.fromEntries(parts.map((p) => [p.member_id, String(p.weight ?? 1)])),
    stop_id: e.stop_id ?? "", is_fixed: e.is_fixed,
  };
}

export function ExpenseSheet({ state, onClose }: { state: ExpenseSheetState; onClose: () => void }) {
  const [reopen, setReopen] = useState<ExpenseSheetState>(null);
  const s = state ?? reopen;
  return (
    <Sheet open={!!s} onOpenChange={(o) => { if (!o) { setReopen(null); onClose(); } }}>
      <SheetContent side="bottom" className="mx-auto max-h-[92dvh] max-w-xl overflow-y-auto rounded-t-2xl pb-[env(safe-area-inset-bottom)]">
        {s && <ExpenseForm key={s.mode + ((s.mode === "full" && s.expense?.id) || "") } state={s}
          onClose={() => { setReopen(null); onClose(); }}
          onRestore={(d) => setReopen({ mode: "full", draft: d })} />}
      </SheetContent>
    </Sheet>
  );
}

function ExpenseForm({ state, onClose, onRestore }: {
  state: NonNullable<ExpenseSheetState>; onClose: () => void; onRestore: (d: Draft) => void;
}) {
  const t = useTrip();
  const { day } = useHelpers();
  const qc = useQueryClient();
  const editing = state.mode === "full" ? state.expense : undefined;
  const [base, setBase] = useState(editing);
  const [d, setD] = useState<Draft>(() => (state.mode === "full" && state.draft) || draftFrom(editing, t.me, t.members, state.mode === "full" ? state.fixed : false));
  const [expanded, setExpanded] = useState(state.mode === "full");
  const [busy, setBusy] = useState(false);
  const [conflictNote, setConflictNote] = useState<string | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!editing) setTimeout(() => amountRef.current?.focus(), 50); }, [editing]);

  const canEdit = !t.readOnly && (!editing || t.isAdmin || editing.created_by === t.me.id);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const amount = parseToPaise(d.amount);
  const spentIso = d.when ? fromLocalInput(d.when) : new Date().toISOString();
  const spentMs = Date.parse(spentIso);
  const activeAt = (m: MemberRow) => isActiveAt(toLedgerMember(m), spentMs);
  const activeNow = t.members.filter(activeAt);
  const scopeCustom = d.custom || d.split !== "equal";

  const input: ExpenseInput | null = amount ? {
    id: editing?.id ?? "draft", title: d.title, amount_paise: amount, category: d.category, spent_at: spentIso, paid_by: d.paid_by,
    scope: scopeCustom ? "CUSTOM" : "ALL_ACTIVE", split: d.split,
    participants: scopeCustom ? d.selected.map((id) => ({
      member_id: id,
      exact_paise: d.split === "exact" ? parseToPaise(d.exact[id] ?? "") ?? 0 : null,
      weight: d.split === "shares" ? Math.max(0, Math.floor(Number(d.weights[id] ?? "1")) || 0) : null,
    })) : [],
  } : null;

  // Same validation as the server: the ledger computes the preview.
  const preview = useMemo(() => {
    if (!input) return { error: d.amount ? "Enter a valid amount like 1,234.50" : null, shares: null as Map<string, number> | null };
    try { return { error: null, shares: validateExpense(input, t.members) }; }
    catch (e) { return { error: (e as Error).message, shares: null }; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(input), t.members]);

  const exactSum = d.split === "exact" ? d.selected.reduce((a, id) => a + (parseToPaise(d.exact[id] ?? "") ?? 0), 0) : 0;
  const remaining = (amount ?? 0) - exactSum;
  const overrides = scopeCustom ? d.selected.filter((id) => { const m = t.members.find((x) => x.id === id); return m && !activeAt(m); }) : [];
  const canSave = canEdit && !!input && !preview.error && d.title.trim().length > 0 && (d.split !== "exact" || remaining === 0)
    && (t.isAdmin || overrides.length === 0);

  const toggle = (id: string) => {
    const on = d.selected.includes(id);
    setD((x) => ({ ...x, custom: true, selected: on ? x.selected.filter((y) => y !== id) : [...x.selected, id] }));
  };
  const statusLabel = (m: MemberRow) => {
    const lm = toLedgerMember(m);
    if (spentMs < lm.joinedAt) return `Joined Day ${day(m.joined_at)}`;
    if (lm.leftAt !== null && spentMs >= lm.leftAt) return `Left Day ${day(m.left_at!)}`;
    return null;
  };

  const save = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canSave || !input) return;
    setBusy(true);
    const payload = {
      trip_id: t.trip.id, id: base?.id, version: base?.version, title: d.title, amount_paise: amount!, category: d.category,
      spent_at: spentIso, paid_by: d.paid_by, scope: input.scope, split: d.split, is_fixed: d.is_fixed,
      stop_id: d.stop_id || null, participants: input.participants,
    };
    const key = tripKeys.expenses(t.trip.id);
    const prev = qc.getQueryData<ExpenseRow[]>(key);
    if (!base) {
      // Optimistic add: show it immediately, roll back if the server says no.
      const temp: ExpenseRow = {
        id: `temp-${Date.now()}`, trip_id: t.trip.id, title: d.title.trim(), amount_paise: amount!, category: d.category,
        spent_at: spentIso, paid_by: d.paid_by, scope: input.scope, split: d.split, is_fixed: d.is_fixed, stop_id: d.stop_id || null,
        created_by: t.me.id, version: 1, created_at: new Date().toISOString(), deleted_at: null,
        expense_participants: input.participants.map((p) => ({ expense_id: "temp", member_id: p.member_id, exact_paise: p.exact_paise, weight: p.weight, admin_override: overrides.includes(p.member_id) })),
      };
      qc.setQueryData<ExpenseRow[]>(key, (old) => [temp, ...(old ?? [])]);
      onClose();
      const r = await saveExpense(payload);
      setBusy(false);
      if (!report(r, `Added ${d.title.trim()} · ${formatMoney(amount!, t.trip.base_currency)}`)) {
        qc.setQueryData(key, prev);
        onRestore(d);
      }
      qc.invalidateQueries({ queryKey: key });
      return;
    }
    const r = await saveExpense(payload);
    setBusy(false);
    if (r.ok) { toast.success("Expense updated"); qc.invalidateQueries({ queryKey: key }); onClose(); return; }
    report(r);
    if (r.code === "CONFLICT") {
      await qc.invalidateQueries({ queryKey: key });
      const latest = qc.getQueryData<ExpenseRow[]>(key)?.find((x) => x.id === base.id);
      if (latest) {
        setBase(latest);
        setConflictNote(`Latest saved: “${latest.title}” · ${formatMoney(latest.amount_paise, t.trip.base_currency)}. Your draft is kept below — review it and save again, or close to keep theirs.`);
      }
    }
  };

  const del = async () => {
    if (!base) return;
    const r = await setExpenseDeleted(base.id, true);
    if (!report(r)) return;
    qc.invalidateQueries({ queryKey: tripKeys.expenses(t.trip.id) });
    onClose();
    toast(`Deleted “${base.title}”`, {
      action: { label: "Undo", onClick: async () => {
        if (report(await setExpenseDeleted(base.id, false), "Restored")) qc.invalidateQueries({ queryKey: tripKeys.expenses(t.trip.id) });
      } },
      duration: 8000,
    });
  };

  const people = t.members;
  return (
    <form onSubmit={save} className="flex flex-col gap-5 px-4 pb-4">
      <SheetHeader className="px-0 pb-0">
        <SheetTitle>{editing ? (canEdit ? "Edit expense" : "Expense") : d.is_fixed ? "Plan a fixed cost" : "Add expense"}</SheetTitle>
        <SheetDescription>{editing && !canEdit ? "Only the person who added this (or an admin) can change it." : "Amounts are split to the exact paisa."}</SheetDescription>
      </SheetHeader>
      {conflictNote && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{conflictNote}</p>}

      <fieldset disabled={!canEdit} className="flex flex-col gap-5">
        {/* 1. Amount */}
        <div className="space-y-1.5">
          <Label htmlFor="amount">Amount ({t.trip.base_currency})</Label>
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-2xl text-neutral-400">
              {new Intl.NumberFormat("en-IN", { style: "currency", currency: t.trip.base_currency }).formatToParts(0).find((p) => p.type === "currency")?.value}
            </span>
            <Input ref={amountRef} id="amount" inputMode="decimal" autoComplete="off" placeholder="0.00" value={d.amount}
              onChange={(e) => set("amount", e.target.value)} className="money h-14 pl-10 text-2xl font-semibold md:text-2xl"
              aria-invalid={!!d.amount && !amount} />
          </div>
          {d.amount && !amount && <p className="text-sm text-danger">Enter a valid amount like 1,234.50</p>}
        </div>

        {/* 2. Title + category */}
        <div className="space-y-2">
          <Label htmlFor="title">What for?</Label>
          <Input id="title" value={d.title} onChange={(e) => set("title", e.target.value)} placeholder="Dinner, cab, tickets…" maxLength={80} />
          {!editing && (
            <div className="flex flex-wrap gap-1.5" aria-label="Quick picks">
              {QUICK_PICKS.map((q) => (
                <button type="button" key={q.title} onClick={() => setD((x) => ({ ...x, title: q.title, category: q.category }))}
                  className="h-9 rounded-full bg-neutral-100 px-3 text-sm hover:bg-neutral-200 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none">{q.title}</button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Category">
            {CATEGORIES.map((c) => {
              const M = CATEGORY_META[c];
              const on = d.category === c;
              return (
                <button type="button" role="radio" aria-checked={on} key={c} onClick={() => set("category", c)}
                  className={cn("inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm ring-1 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none",
                    on ? "bg-primary text-white ring-primary" : "bg-white ring-neutral-200")}>
                  <M.icon className="size-4" />{M.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Payer */}
        <div className="space-y-2">
          <Label id="payer-label">Paid by</Label>
          <div className="flex gap-2 overflow-x-auto pb-1" role="radiogroup" aria-labelledby="payer-label">
            {people.map((m) => {
              const on = d.paid_by === m.id;
              return (
                <button type="button" role="radio" aria-checked={on} key={m.id} onClick={() => set("paid_by", m.id)}
                  className={cn("flex h-11 shrink-0 items-center gap-2 rounded-full py-1 pr-3 pl-1 text-sm ring-1 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none",
                    on ? "bg-accent-soft font-semibold ring-primary" : "bg-white ring-neutral-200")}>
                  <PersonAvatar id={m.id} name={m.display_name} size={30} />{m.id === t.me.id ? "Me" : m.display_name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Split summary / customise */}
        {!expanded ? (
          <button type="button" onClick={() => setExpanded(true)}
            className="flex items-center gap-3 rounded-xl bg-neutral-50 p-3 text-left ring-1 ring-neutral-200 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none">
            <AvatarStack people={activeNow.map((m) => ({ id: m.id, name: m.display_name }))} />
            <span className="flex-1 text-sm">Split equally among everyone here now ({activeNow.length})
              {amount && activeNow.length ? <span className="block text-xs text-neutral-500">≈ {formatMoney(Math.floor(amount / activeNow.length), t.trip.base_currency)} each</span> : null}
            </span>
            <span className="text-sm font-medium text-primary">Customise <ChevronDown className="inline size-4" /></span>
          </button>
        ) : (
          <div className="space-y-4 rounded-xl bg-neutral-50 p-3 ring-1 ring-neutral-200">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="when">When</Label>
                <Input id="when" type="datetime-local" value={d.when} onChange={(e) => {
                  const v = e.target.value;
                  setD((x) => {
                    const ms = v ? Date.parse(fromLocalInput(v)) : Date.now();
                    return x.custom ? { ...x, when: v } : { ...x, when: v, selected: t.members.filter((m) => isActiveAt(toLedgerMember(m), ms)).map((m) => m.id) };
                  });
                }} className="bg-white" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="stop">Stop (optional)</Label>
                <select id="stop" value={d.stop_id} onChange={(e) => set("stop_id", e.target.value)}
                  className="h-11 w-full rounded-lg border border-input bg-white px-2.5 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
                  <option value="">None</option>
                  {t.stops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label id="split-label">Split</Label>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-white p-1 ring-1 ring-neutral-200" role="radiogroup" aria-labelledby="split-label">
                {(["equal", "exact", "shares"] as const).map((s) => (
                  <button type="button" role="radio" aria-checked={d.split === s} key={s}
                    onClick={() => setD((x) => ({ ...x, split: s, custom: s !== "equal" ? true : x.custom }))}
                    className={cn("h-10 rounded-md text-sm font-medium capitalize", d.split === s ? "bg-primary text-white" : "text-neutral-600")}>
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">{scopeCustom ? "Split between" : "Everyone here at that time"}</span>
                {scopeCustom && d.split === "equal" && (
                  <button type="button" className="text-sm text-primary underline" onClick={() => setD((x) => ({
                    ...x, custom: false, selected: t.members.filter((m) => isActiveAt(toLedgerMember(m), spentMs)).map((m) => m.id),
                  }))}>Reset to everyone</button>
                )}
              </div>
              <ul className="space-y-1">
                {people.map((m) => {
                  const active = activeAt(m);
                  const on = scopeCustom ? d.selected.includes(m.id) : active;
                  const locked = !active && !t.isAdmin;
                  const status = statusLabel(m);
                  const share = preview.shares?.get(m.id);
                  return (
                    <li key={m.id} className={cn("flex items-center gap-2 rounded-lg bg-white p-2 ring-1 ring-neutral-200", !active && "bg-neutral-100")}>
                      <label className={cn("flex min-h-11 flex-1 items-center gap-2", locked ? "cursor-not-allowed" : "cursor-pointer")}>
                        <input type="checkbox" className="size-5 accent-[#0F766E]" checked={on} disabled={locked}
                          onChange={() => toggle(m.id)} aria-describedby={status ? `st-${m.id}` : undefined} />
                        <PersonAvatar id={m.id} name={m.display_name} size={28} dim={!active} />
                        <span className={cn("text-sm", !active && "text-neutral-500")}>{m.display_name}</span>
                        {status && <span id={`st-${m.id}`} className="rounded bg-neutral-200 px-1.5 py-0.5 text-xs text-neutral-600">{status}</span>}
                        {on && !active && <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900"><ShieldAlert className="size-3" />Admin override</span>}
                      </label>
                      {on && d.split === "exact" && (
                        <Input aria-label={`${m.display_name}'s amount`} inputMode="decimal" className="h-10 w-28 bg-white text-right money" placeholder="0.00"
                          value={d.exact[m.id] ?? ""} onChange={(e) => setD((x) => ({ ...x, exact: { ...x.exact, [m.id]: e.target.value } }))} />
                      )}
                      {on && d.split === "shares" && (
                        <Input aria-label={`${m.display_name}'s shares`} type="number" min={1} max={1000} inputMode="numeric" className="h-10 w-20 bg-white text-right"
                          value={d.weights[m.id] ?? "1"} onChange={(e) => setD((x) => ({ ...x, weights: { ...x.weights, [m.id]: e.target.value } }))} />
                      )}
                      {on && d.split !== "exact" && share !== undefined && <Money paise={share} currency={t.trip.base_currency} className="w-24 text-right text-sm text-neutral-600" />}
                    </li>
                  );
                })}
              </ul>
              {!t.isAdmin && t.members.some((m) => !activeAt(m)) && (
                <p className="text-xs text-neutral-500">Greyed-out people weren&apos;t on the trip at this time. Only an admin can include them.</p>
              )}
              {d.split === "exact" && amount ? (
                <p role="status" className={cn("rounded-lg p-2 text-sm font-medium money", remaining === 0 ? "bg-green-50 text-success" : "bg-red-50 text-danger")}>
                  {remaining === 0 ? <><Check className="inline size-4" /> Adds up to the total</> :
                    remaining > 0 ? <>{formatMoney(remaining, t.trip.base_currency)} remaining</> : <>{formatMoney(-remaining, t.trip.base_currency)} over</>}
                </p>
              ) : null}
            </div>

            <label className="flex min-h-11 items-center justify-between gap-3">
              <span className="text-sm"><span className="font-medium">Fixed cost</span><span className="block text-xs text-neutral-500">Pre-booked hotel, cab, rental or tickets</span></span>
              <Switch checked={d.is_fixed} onCheckedChange={(v) => setD((x) => ({ ...x, is_fixed: !!v, custom: v ? true : x.custom }))} />
            </label>
          </div>
        )}

        {preview.error && d.amount && amount && d.split !== "exact" && <p className="text-sm text-danger">{preview.error}</p>}
      </fieldset>

      <div className="sticky bottom-0 -mx-4 flex gap-2 border-t border-neutral-100 bg-white px-4 pt-3">
        {editing && canEdit && <Button type="button" variant="destructive" onClick={del} aria-label="Delete expense"><Trash2 /></Button>}
        <Button type="button" variant="outline" className="flex-1" onClick={onClose}>{canEdit ? "Cancel" : "Close"}</Button>
        {canEdit && (
          <Button type="submit" className="flex-[2]" disabled={!canSave || busy}>
            {busy && <Loader2 className="animate-spin" />}{editing ? "Save changes" : amount ? `Save ${formatMoney(amount, t.trip.base_currency)}` : "Save"}
          </Button>
        )}
      </div>
    </form>
  );
}
