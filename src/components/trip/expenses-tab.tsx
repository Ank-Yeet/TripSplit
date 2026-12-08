"use client";
import { Lock, Plus, Receipt, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Money, Section } from "@/components/common";
import { useHelpers, useTrip } from "./context";
import type { ExpenseSheetState } from "./expense-form";
import { liveExpenses } from "@/lib/adapt";
import { shares } from "@/lib/ledger";
import { CATEGORY_META } from "@/lib/meta";
import { formatDateTime } from "@/lib/dates";
import type { ExpenseRow } from "@/lib/types";
import { cn } from "@/lib/utils";

export function ExpensesTab({ onAdd }: { onAdd: (s: ExpenseSheetState) => void }) {
  const t = useTrip();
  const { day } = useHelpers();
  const live = liveExpenses(t.expenses);
  const fixed = live.filter((e) => e.is_fixed);
  const total = live.reduce((a, e) => a + e.amount_paise, 0);
  const mine = t.ledger?.consumed.get(t.me.id) ?? 0;

  const groups = new Map<number, ExpenseRow[]>();
  for (const e of live) {
    const d = day(e.spent_at);
    groups.set(d, [...(groups.get(d) ?? []), e]);
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-white p-4 ring-1 ring-neutral-200">
          <p className="text-xs text-neutral-500">Trip total</p>
          <Money paise={total} currency={t.trip.base_currency} className="text-xl font-bold" />
        </div>
        <div className="rounded-xl bg-white p-4 ring-1 ring-neutral-200">
          <p className="text-xs text-neutral-500">Your share</p>
          <Money paise={mine} currency={t.trip.base_currency} className="text-xl font-bold" />
        </div>
      </div>

      <Section title="Fixed costs" action={!t.readOnly && (
        <Button size="sm" variant="outline" onClick={() => onAdd({ mode: "full", fixed: true })}><Lock /> Plan fixed cost</Button>
      )}>
        {fixed.length === 0 ? (
          <p className="rounded-xl bg-white p-4 text-sm text-neutral-500 ring-1 ring-neutral-200">
            Hotels, cabs, rentals or tickets you already know about. Enter them up front with who pays.
          </p>
        ) : (
          <ul className="divide-y divide-neutral-100 overflow-hidden rounded-xl bg-white ring-1 ring-neutral-200">
            {fixed.map((e) => <ExpenseItem key={e.id} e={e} onOpen={() => onAdd({ mode: "full", expense: e })} />)}
          </ul>
        )}
      </Section>

      <Section title={`All expenses · ${live.length}`}>
        {live.length === 0 ? (
          <EmptyState icon={Receipt} title="No expenses yet"
            body="Add the first one. It's split equally among everyone on the trip at that time."
            action={!t.readOnly && <Button onClick={() => onAdd({ mode: "quick" })}><Plus /> Add expense</Button>} />
        ) : (
          <div className="space-y-4">
            {[...groups.entries()].map(([d, list]) => (
              <div key={d}>
                <h3 className="mb-1.5 flex items-baseline justify-between px-1 text-sm font-semibold">
                  <span>{d < 1 ? "Before the trip" : `Day ${d}`}</span>
                  <Money paise={list.reduce((a, e) => a + e.amount_paise, 0)} currency={t.trip.base_currency} className="text-xs font-normal text-neutral-500" />
                </h3>
                <ul className="divide-y divide-neutral-100 overflow-hidden rounded-xl bg-white ring-1 ring-neutral-200">
                  {list.map((e) => <ExpenseItem key={e.id} e={e} onOpen={() => onAdd({ mode: "full", expense: e })} />)}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

function ExpenseItem({ e, onOpen }: { e: ExpenseRow; onOpen: () => void }) {
  const t = useTrip();
  const { name } = useHelpers();
  const M = CATEGORY_META[e.category];
  const pending = e.id.startsWith("temp-");
  const le = t.ledger?.expenses.find((x) => x.id === e.id);
  let myShare = 0;
  try { myShare = le ? shares(le, t.ledger!.members).get(t.me.id) ?? 0 : 0; } catch { myShare = 0; }
  const override = e.expense_participants?.some((p) => p.admin_override);
  const count = e.scope === "CUSTOM" ? e.expense_participants.length : null;
  return (
    <li>
      <button onClick={onOpen} disabled={pending}
        className={cn("flex w-full items-center gap-3 p-3 text-left hover:bg-neutral-50 focus-visible:bg-neutral-50 focus-visible:outline-none", pending && "opacity-60")}>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full" style={{ background: M.color + "1a", color: M.color }}>
          <M.icon className="size-5" aria-label={M.label} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5 font-medium">
            <span className="truncate">{e.title}</span>
            {e.is_fixed && <Badge variant="secondary">Fixed</Badge>}
            {override && <Badge variant="outline" className="border-amber-300 text-amber-900"><ShieldAlert className="size-3" />Admin included</Badge>}
            {pending && <Badge variant="outline">Saving…</Badge>}
          </span>
          <span className="block truncate text-xs text-neutral-500">
            {e.paid_by === t.me.id ? "You" : name(e.paid_by)} paid · {formatDateTime(e.spent_at)}
            {count !== null ? ` · ${count} ${count === 1 ? "person" : "people"}` : " · everyone"}{e.split !== "equal" ? ` · ${e.split}` : ""}
          </span>
        </span>
        <span className="text-right">
          <Money paise={e.amount_paise} currency={t.trip.base_currency} className="block font-semibold" />
          {myShare > 0 && <span className="block text-xs text-neutral-500">your share <Money paise={myShare} currency={t.trip.base_currency} /></span>}
        </span>
      </button>
    </li>
  );
}
