"use client";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, ChevronDown, Copy, IndianRupee, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Money, PersonAvatar } from "@/components/common";
import { report, useHelpers, useTrip } from "./context";
import { tripKeys } from "@/hooks/use-trip";
import { markSettlementPaid, unmarkSettlementPaid } from "@/server/expenses";
import { upiLink } from "@/lib/summary";
import { formatMoney, paiseToDecimalString } from "@/lib/money";
import { cn } from "@/lib/utils";

/** Settlement plan rows with UPI + mark as paid, plus "How we computed this". */
export function SettlementList() {
  const t = useTrip();
  const { name } = useHelpers();
  const qc = useQueryClient();
  const L = t.ledger!;
  const [open, setOpen] = useState(false);
  const paidRows = [...t.settlements];

  const findPaid = (from: string, to: string, amount: number) =>
    paidRows.find((p) => p.from_member === from && p.to_member === to && p.amount_paise === amount);

  const mark = async (from: string, to: string, amount: number) => {
    const r = await markSettlementPaid({ trip_id: t.trip.id, from_member: from, to_member: to, amount_paise: amount });
    if (report(r, "Marked as paid")) qc.invalidateQueries({ queryKey: tripKeys.settlements(t.trip.id) });
  };
  const unmark = async (id: string) => {
    if (report(await unmarkSettlementPaid(t.trip.id, id), "Unmarked")) qc.invalidateQueries({ queryKey: tripKeys.settlements(t.trip.id) });
  };

  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {L.optimal.map((x) => {
          const payee = t.members.find((m) => m.id === x.to)!;
          const paid = findPaid(x.from, x.to, x.amount);
          return (
            <li key={`${x.from}-${x.to}`} className={cn("rounded-xl bg-white p-3 ring-1 ring-neutral-200", paid && "bg-green-50 ring-green-200")}>
              <div className="flex items-center gap-2">
                <PersonAvatar id={x.from} name={name(x.from)} size={30} />
                <ArrowRight className="size-4 text-neutral-400" aria-hidden />
                <PersonAvatar id={x.to} name={name(x.to)} size={30} />
                <p className="min-w-0 flex-1 text-sm">
                  <b>{name(x.from)}</b> pays <b>{name(x.to)}</b>
                </p>
                <Money paise={x.amount} currency={t.trip.base_currency} className="font-bold" />
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {paid ? (
                  <>
                    <span className="inline-flex h-9 items-center gap-1 text-sm font-medium text-success"><Check className="size-4" /> Paid</span>
                    <Button variant="ghost" size="sm" onClick={() => unmark(paid.id)}><Undo2 /> Undo</Button>
                  </>
                ) : (
                  <>
                    {payee.upi_id && t.trip.base_currency === "INR" ? (
                      <a className={buttonVariants({ size: "sm" })}
                        href={upiLink({ upi: payee.upi_id, payeeName: payee.display_name, paise: x.amount, tripName: t.trip.name })}>
                        <IndianRupee /> Pay via UPI
                      </a>
                    ) : (
                      <Button size="sm" variant="outline" onClick={async () => {
                        try { await navigator.clipboard.writeText(paiseToDecimalString(x.amount)); toast.success(`Copied ${formatMoney(x.amount, t.trip.base_currency)}`); }
                        catch { toast.error("Couldn't copy"); }
                      }}><Copy /> Copy amount</Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => mark(x.from, x.to, x.amount)}><Check /> Mark as paid</Button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="rounded-xl bg-white ring-1 ring-neutral-200">
        <button onClick={() => setOpen(!open)} aria-expanded={open}
          className="flex h-12 w-full items-center justify-between px-3 text-sm font-medium">
          How we computed this <ChevronDown className={cn("size-4 transition", open && "rotate-180")} />
        </button>
        {open && (
          <div className="space-y-3 border-t border-neutral-100 p-3 text-sm text-neutral-700">
            <p>
              1. Everyone&apos;s <b>net balance</b> = what they paid − their share of each expense they were part of.
              Nets always add up to zero.
            </p>
            <p>
              2. We split people into the <b>largest possible number of separate groups whose balances cancel out</b>.
              Each group of <i>k</i> people needs exactly <i>k − 1</i> payments, so more groups means fewer payments.
              Minimum = (people with a non-zero balance) − (number of groups).
            </p>
            <div>
              <p className="font-medium">Groups found ({L.groups.length}):</p>
              <ul className="mt-1 space-y-1">
                {L.groups.map((g, i) => (
                  <li key={i} className="rounded bg-neutral-50 px-2 py-1">
                    {g.map((id) => `${name(id)} (${(L.net.get(id) ?? 0) > 0 ? "+" : "−"}${formatMoney(Math.abs(L.net.get(id) ?? 0), t.trip.base_currency)})`).join(", ")}
                  </li>
                ))}
              </ul>
            </div>
            <p>
              3. Result: <b>{L.optimal.length}</b> payment{L.optimal.length === 1 ? "" : "s"}. The simple “biggest debtor pays biggest creditor”
              method would need <b>{L.greedy.length}</b>.
              {L.greedy.length > L.optimal.length && " The exact method saves payments here."}
            </p>
            <p className="text-xs text-neutral-500">
              {L.paired > 0 && <>First, {L.paired} pair{L.paired > 1 ? "s" : ""} who owe and are owed exactly the same amount settle directly (this never costs an extra payment). </>}
              Finding the minimum is NP-hard in general, so the exact search runs on up to 20 remaining people with a balance; beyond that we fall back to the greedy method (at most n − 1 payments){L.exact ? "" : ", which is what happened here"}.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
