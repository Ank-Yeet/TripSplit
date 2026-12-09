"use client";
import { useMemo, useState } from "react";
import { ArrowRight, CalendarClock, HelpCircle, PartyPopper, Scale } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { EmptyState, ErrorState, Money, PersonAvatar, Section } from "@/components/common";
import { useHelpers, useTrip } from "./context";
import { SettlementList } from "./settlement";
import { explainMember, ledgerAtEndOfDay, liveExpenses, type WhyReason } from "@/lib/adapt";
import { addDays, formatDate, formatDateTime, tripDay } from "@/lib/dates";
import type { MemberRow } from "@/lib/types";
import { cn } from "@/lib/utils";

export function BalancesTab({ compact }: { compact?: boolean }) {
  const t = useTrip();
  const [why, setWhy] = useState<MemberRow | null>(null);
  const [asOf, setAsOf] = useState<number | null>(null); // null = now; else end of that trip day
  const { start_date, timezone } = t.trip;
  const lastDay = useMemo(() => Math.max(1, ...liveExpenses(t.expenses).map((e) => tripDay(Date.parse(e.spent_at), start_date, timezone))),
    [t.expenses, start_date, timezone]);
  const replay = useMemo(() => {
    if (asOf === null) return null;
    try {
      return {
        L: ledgerAtEndOfDay(t.members, t.expenses, asOf, start_date, timezone),
        prev: ledgerAtEndOfDay(t.members, t.expenses, asOf - 1, start_date, timezone),
      };
    } catch { return null; }
  }, [asOf, t.members, t.expenses, start_date, timezone]);
  if (!t.ledger) return <ErrorState message="We couldn't compute balances. One of the expenses may be invalid." onRetry={t.refetch} />;
  const L = replay?.L ?? t.ledger;
  const anyMoney = [...L.paid.values()].some((v) => v > 0);
  const showReplay = !compact && lastDay >= 2 && [...t.ledger.paid.values()].some((v) => v > 0);

  return (
    <div className="space-y-6">
      {showReplay && (
        <DayReplay lastDay={lastDay} asOf={asOf} onChange={setAsOf}
          label={asOf === null ? "Now" : `End of Day ${asOf} · ${formatDate(`${addDays(start_date, asOf - 1)}T12:00:00Z`, "UTC")}`} />
      )}
      <Section title="Balances">
        {!anyMoney ? (
          <EmptyState icon={Scale} title="Nothing to settle yet" body="Balances appear as soon as someone adds an expense." />
        ) : (
          <ul className="divide-y divide-neutral-100 overflow-hidden rounded-xl bg-white ring-1 ring-neutral-200">
            {t.members.map((m) => {
              const net = L.net.get(m.id) ?? 0;
              return (
                <li key={m.id}>
                  <button onClick={() => setWhy(m)} className="flex w-full items-center gap-3 p-3 text-left hover:bg-neutral-50 focus-visible:bg-neutral-50 focus-visible:outline-none"
                    aria-label={`Why does ${m.display_name} have this balance?`}>
                    <PersonAvatar id={m.id} name={m.display_name} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{m.display_name}{m.id === t.me.id && <span className="text-neutral-500"> (you)</span>}</span>
                      {!compact && (
                        <span className="block text-xs text-neutral-500">
                          paid <Money paise={L.paid.get(m.id) ?? 0} currency={t.trip.base_currency} /> · share <Money paise={L.consumed.get(m.id) ?? 0} currency={t.trip.base_currency} />
                          {replay && net !== (replay.prev.net.get(m.id) ?? 0) && (
                            <> · <Money paise={net - (replay.prev.net.get(m.id) ?? 0)} currency={t.trip.base_currency} signed /> on Day {asOf}</>
                          )}
                        </span>
                      )}
                    </span>
                    <span className="text-right">
                      <span className={cn("block text-xs", net > 0 ? "text-success" : net < 0 ? "text-danger" : "text-neutral-500")}>
                        {net > 0 ? "is owed" : net < 0 ? "owes" : "settled"}
                      </span>
                      <Money paise={net} currency={t.trip.base_currency}
                        className={cn("font-semibold", net > 0 ? "text-success" : net < 0 ? "text-danger" : "text-neutral-400")} />
                    </span>
                    <HelpCircle className="size-4 shrink-0 text-neutral-400" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {anyMoney && !compact && <p className="text-xs text-neutral-500">Tap a person to see “Why?” — every expense they were in or out of.</p>}
      </Section>

      {anyMoney && (
        <Section title="Settle now" action={L.optimal.length > 0 && <Badge variant="secondary">{L.optimal.length} transfer{L.optimal.length > 1 ? "s" : ""} — {L.exact ? "proven minimum" : "near-minimum"}</Badge>}>
          {L.optimal.length === 0 ? (
            <EmptyState icon={PartyPopper} title="All square" body="Nobody owes anybody anything." />
          ) : compact || replay ? (
            <>
            {replay && <p className="text-sm text-neutral-500">How everyone would have settled at the end of Day {asOf}. To pay, go back to <button className="font-medium text-primary underline" onClick={() => setAsOf(null)}>now</button>.</p>}
            <ul className="space-y-1 rounded-xl bg-white p-3 text-sm ring-1 ring-neutral-200">
              {L.optimal.map((x, i) => <TransferLine key={i} from={x.from} to={x.to} amount={x.amount} />)}
            </ul>
            </>
          ) : <SettlementList />}
        </Section>
      )}
      {why && <WhySheet member={why} onClose={() => setWhy(null)} />}
    </div>
  );
}

function DayReplay({ lastDay, asOf, onChange, label }: {
  lastDay: number; asOf: number | null; onChange: (d: number | null) => void; label: string;
}) {
  const now = lastDay + 1; // slider's last notch = live balances
  const v = asOf ?? now;
  return (
    <div className="rounded-xl bg-white p-3 ring-1 ring-neutral-200">
      <div className="flex items-center gap-2">
        <CalendarClock className="size-4 text-primary" aria-hidden />
        <label htmlFor="replay" className="flex-1 text-sm font-medium">Replay balances: <span className="text-primary">{label}</span></label>
        {asOf !== null && <Button variant="ghost" size="sm" onClick={() => onChange(null)}>Back to now</Button>}
      </div>
      <input id="replay" type="range" min={1} max={now} step={1} value={v} className="mt-2 h-11 w-full accent-primary"
        aria-valuetext={label} onChange={(e) => { const d = Number(e.target.value); onChange(d === now ? null : d); }} />
      <div className="flex justify-between text-xs text-neutral-500"><span>Day 1</span><span>Now</span></div>
    </div>
  );
}

export function TransferLine({ from, to, amount }: { from: string; to: string; amount: number }) {
  const t = useTrip();
  const { name } = useHelpers();
  return (
    <li className="flex items-center gap-2">
      <span className="font-medium">{name(from)}</span><ArrowRight className="size-3.5 text-neutral-400" aria-label="pays" />
      <span className="flex-1 font-medium">{name(to)}</span>
      <Money paise={amount} currency={t.trip.base_currency} className="font-semibold" />
    </li>
  );
}

const REASON_STYLE: Record<WhyReason, string> = {
  included: "bg-green-50 text-green-800",
  "admin included": "bg-amber-50 text-amber-900",
  "not yet joined": "bg-neutral-100 text-neutral-600",
  left: "bg-neutral-100 text-neutral-600",
  "not selected": "bg-neutral-100 text-neutral-600",
};

function WhySheet({ member, onClose }: { member: MemberRow; onClose: () => void }) {
  const t = useTrip();
  const { name, day } = useHelpers();
  const lines = explainMember(member.id, t.members, t.expenses);
  const L = t.ledger!;
  const net = L.net.get(member.id) ?? 0;
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="mx-auto max-h-[90dvh] max-w-xl overflow-y-auto rounded-t-2xl">
        <SheetHeader>
          <SheetTitle>Why does {member.display_name} {net > 0 ? "get money back" : net < 0 ? "owe money" : "owe nothing"}?</SheetTitle>
          <SheetDescription>
            Paid <Money paise={L.paid.get(member.id) ?? 0} currency={t.trip.base_currency} /> − share <Money paise={L.consumed.get(member.id) ?? 0} currency={t.trip.base_currency} /> ={" "}
            <Money paise={net} currency={t.trip.base_currency} signed className={net > 0 ? "text-success" : net < 0 ? "text-danger" : ""} />
            {" "}· joined Day {day(member.joined_at)}{member.left_at ? `, left Day ${day(member.left_at)}` : ""}
          </SheetDescription>
        </SheetHeader>
        <ul className="space-y-1 px-4 pb-6">
          {lines.length === 0 && <li className="text-sm text-neutral-500">No expenses yet.</li>}
          {lines.map((l) => (
            <li key={l.expense.id} className="flex items-center gap-3 rounded-lg p-2 odd:bg-neutral-50">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{l.expense.title}</span>
                <span className="block text-xs text-neutral-500">
                  Day {day(l.expense.spent_at)} · {formatDateTime(l.expense.spent_at)} · <Money paise={l.expense.amount_paise} currency={t.trip.base_currency} /> paid by {name(l.expense.paid_by)}
                </span>
              </span>
              <span className="text-right">
                <span className={cn("block rounded px-1.5 py-0.5 text-xs", REASON_STYLE[l.reason])}>{l.reason}</span>
                {l.share > 0 && <Money paise={l.share} currency={t.trip.base_currency} className="block text-sm font-semibold" />}
                {l.paid > 0 && <span className="block text-xs text-success">paid <Money paise={l.paid} currency={t.trip.base_currency} /></span>}
              </span>
            </li>
          ))}
        </ul>
        <div className="px-4 pb-4"><Button variant="outline" className="w-full" onClick={onClose}>Close</Button></div>
      </SheetContent>
    </Sheet>
  );
}
