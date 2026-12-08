"use client";
import { Suspense } from "react";
import Link from "next/link";
import {
  Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { ChevronLeft, Download, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NameGate } from "@/components/name-gate";
import { EmptyState, ErrorState, Money, PageSkeleton, Section } from "@/components/common";
import { useTripData, useTripRealtime } from "@/hooks/use-trip";
import { TripProvider, useTrip, type Ctx } from "./context";
import { SettlementList } from "./settlement";
import { expensesCsv, tripSummary } from "@/lib/summary";
import { CATEGORY_META } from "@/lib/meta";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { BarChart3 } from "lucide-react";

const rupees = (p: number) => p / 100; // chart axis only; all sums are done in paise first

function Body() {
  const t = useTrip();
  const S = tripSummary(t.trip, t.members, t.expenses);
  const cur = t.trip.base_currency;
  const fmt = (v: number) => formatMoney(Math.round(v * 100), cur);
  const fmtShort = (v: number) => new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(v);

  const downloadCsv = () => {
    const blob = new Blob([expensesCsv(t.trip, t.members, t.expenses)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${t.trip.name.replace(/[^\w-]+/g, "_")}_expenses.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const name = (id: string) => t.members.find((m) => m.id === id)?.display_name ?? "?";
  const summaryText = [
    `🧳 ${t.trip.name} — TripSplit summary`,
    `Total: ${formatMoney(S.total, cur)} · ${t.members.length} people · avg ${formatMoney(S.average, cur)}`,
    "",
    S.ledger.optimal.length ? `Settle up (${S.ledger.optimal.length} payment${S.ledger.optimal.length > 1 ? "s" : ""}):` : "Everyone is settled!",
    ...S.ledger.optimal.map((x) => `• ${name(x.from)} pays ${name(x.to)} ${formatMoney(x.amount, cur)}`),
  ].join("\n");
  const share = async () => {
    const wa = `https://wa.me/?text=${encodeURIComponent(summaryText)}`;
    if (navigator.share) { try { await navigator.share({ text: summaryText }); return; } catch { /* fall through */ } }
    try { await navigator.clipboard.writeText(summaryText); toast.success("Summary copied", { action: { label: "Open WhatsApp", onClick: () => window.open(wa, "_blank") } }); }
    catch { window.open(wa, "_blank"); }
  };

  if (S.total === 0) {
    return <EmptyState icon={BarChart3} title="No expenses to analyse" body="Once the group adds expenses, the charts and settlement show up here." />;
  }

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { label: "Total trip cost", v: S.total },
          { label: "Average per person", v: S.average },
          { label: "Expenses", raw: String(S.byDay.length && t.expenses.filter((e) => !e.deleted_at).length) },
        ].map((x) => (
          <div key={x.label} className="rounded-xl bg-white p-4 ring-1 ring-neutral-200">
            <p className="text-xs text-neutral-500">{x.label}</p>
            {x.raw ? <p className="text-2xl font-bold">{x.raw}</p> : <Money paise={x.v!} currency={cur} className="text-2xl font-bold" />}
          </div>
        ))}
      </div>

      <Section title="Settlement plan" action={S.ledger.optimal.length > 0 && (
        <Badge className="bg-primary text-white">{S.ledger.optimal.length} transfer{S.ledger.optimal.length > 1 ? "s" : ""} — proven minimum</Badge>
      )}>
        {S.ledger.optimal.length === 0 ? <p className="rounded-xl bg-white p-4 ring-1 ring-neutral-200">Everyone is square. 🎉</p> : <SettlementList />}
      </Section>

      <div className="grid gap-8 lg:grid-cols-2">
        <Section title="Spending by category">
          <div className="rounded-xl bg-white p-3 ring-1 ring-neutral-200">
            <div className="h-64">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={S.byCategory.map((c) => ({ name: CATEGORY_META[c.category].label, value: rupees(c.amount), color: CATEGORY_META[c.category].color }))}
                    dataKey="value" nameKey="name" innerRadius="55%" outerRadius="85%" paddingAngle={2}
                    label={({ percent }) => `${Math.round((percent ?? 0) * 100)}%`}>
                    {S.byCategory.map((c) => <Cell key={c.category} fill={CATEGORY_META[c.category].color} />)}
                  </Pie>
                  <Tooltip formatter={(v) => fmt(Number(v))} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <table className="mt-2 w-full text-sm">
              <caption className="sr-only">Spending by category</caption>
              <thead><tr className="text-left text-neutral-500"><th className="py-1 font-medium">Category</th><th className="text-right font-medium">Amount</th><th className="text-right font-medium">Share</th></tr></thead>
              <tbody>
                {S.byCategory.map((c) => (
                  <tr key={c.category} className="border-t border-neutral-100">
                    <td className="py-1.5"><span className="mr-2 inline-block size-2.5 rounded-full" style={{ background: CATEGORY_META[c.category].color }} />{CATEGORY_META[c.category].label}</td>
                    <td className="text-right"><Money paise={c.amount} currency={cur} /></td>
                    <td className="text-right text-neutral-500">{Math.round((c.amount / S.total) * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section title="Spending by day">
          <div className="h-80 rounded-xl bg-white p-3 ring-1 ring-neutral-200">
            <ResponsiveContainer>
              <ComposedChart data={S.byDay.map((d) => ({ label: d.label, Spent: rupees(d.amount), Cumulative: rupees(d.cumulative) }))}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis yAxisId="l" tickFormatter={fmtShort} tick={{ fontSize: 12 }} width={44} />
                <YAxis yAxisId="r" orientation="right" tickFormatter={fmtShort} tick={{ fontSize: 12 }} width={44} />
                <Tooltip formatter={(v) => fmt(Number(v))} />
                <Legend />
                <Bar yAxisId="l" dataKey="Spent" fill="#0F766E" radius={[6, 6, 0, 0]} />
                <Line yAxisId="r" dataKey="Cumulative" stroke="#D97706" strokeWidth={2} strokeDasharray="5 4" dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Section>
      </div>

      <Section title="Paid vs consumed">
        <div className="rounded-xl bg-white p-3 ring-1 ring-neutral-200">
          <div className="h-72">
            <ResponsiveContainer>
              <BarChart data={S.perPerson.map((p) => ({ name: p.name, Paid: rupees(p.paid), Consumed: rupees(p.consumed) }))}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tickFormatter={fmtShort} tick={{ fontSize: 12 }} width={44} />
                <Tooltip formatter={(v) => fmt(Number(v))} />
                <Legend />
                <Bar dataKey="Paid" fill="#0F766E" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Consumed" fill="#94A3B8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <table className="mt-2 w-full text-sm">
            <caption className="sr-only">Paid, consumed and net per person</caption>
            <thead><tr className="text-left text-neutral-500"><th className="py-1 font-medium">Person</th><th className="text-right font-medium">Paid</th><th className="text-right font-medium">Consumed</th><th className="text-right font-medium">Net</th></tr></thead>
            <tbody>
              {S.perPerson.map((p) => (
                <tr key={p.id} className="border-t border-neutral-100">
                  <td className="py-1.5">{p.name}</td>
                  <td className="text-right"><Money paise={p.paid} currency={cur} /></td>
                  <td className="text-right"><Money paise={p.consumed} currency={cur} /></td>
                  <td className={`text-right font-semibold ${p.net > 0 ? "text-success" : p.net < 0 ? "text-danger" : ""}`}><Money paise={p.net} currency={cur} signed /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Export">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={downloadCsv}><Download /> Expenses CSV</Button>
          <Button onClick={share}><Share2 /> Share summary</Button>
        </div>
      </Section>
    </div>
  );
}

function Shell({ tripId, userId }: { tripId: string; userId: string }) {
  const data = useTripData(tripId, userId);
  useTripRealtime(tripId, data.me);
  if (data.isLoading) return <PageSkeleton />;
  if (data.error || !data.trip || !data.me) {
    return <main className="mx-auto max-w-md p-6"><ErrorState message="This trip doesn't exist, or you're not a member." onRetry={data.refetch} /></main>;
  }
  const ctx: Ctx = { ...data, trip: data.trip, me: data.me, userId };
  return (
    <TripProvider value={ctx}>
      <header className="sticky top-0 z-30 border-b border-neutral-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-2 px-2 py-2">
          <Link href={`/trip/${tripId}?tab=balances`} aria-label="Back to trip" className="inline-flex size-11 items-center justify-center rounded-lg hover:bg-neutral-100"><ChevronLeft className="size-5" /></Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-bold">{data.trip.name} · Summary</h1>
            <p className="text-xs text-neutral-500">
              {formatDate(data.trip.start_date + "T00:00:00Z", "UTC")} – {formatDate(data.trip.end_date + "T00:00:00Z", "UTC")}
              {data.trip.status === "closed" ? ` · Closed ${data.trip.closed_at ? formatDate(data.trip.closed_at) : ""}` : " · Live (trip still open)"}
            </p>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl p-4 pb-16"><Body /></main>
    </TripProvider>
  );
}

export function SummaryPage({ tripId }: { tripId: string }) {
  return <Suspense fallback={<PageSkeleton />}><NameGate>{(u) => <Shell tripId={tripId} userId={u.id} />}</NameGate></Suspense>;
}
