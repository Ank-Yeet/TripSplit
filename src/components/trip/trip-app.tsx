"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  Activity as ActivityIcon, BarChart3, ChevronLeft, Lock, LockOpen, MapPinned, MoreVertical, Plus, Receipt, Scale,
  Share2, Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { NameGate } from "@/components/name-gate";
import { AvatarStack, ErrorState, PageSkeleton } from "@/components/common";
import { tripKeys, useTripData, useTripRealtime } from "@/hooks/use-trip";
import { TripProvider, report, type Ctx } from "./context";
import { RouteTab } from "./route-tab";
import { ExpensesTab } from "./expenses-tab";
import { BalancesTab } from "./balances-tab";
import { PeopleTab } from "./people-tab";
import { ActivityFeed } from "./activity-feed";
import { ExpenseSheet, type ExpenseSheetState } from "./expense-form";
import { InviteSheet } from "./invite-sheet";
import { ConfirmDialog } from "./confirm";
import { setTripStatus } from "@/server/trips";
import { formatDate, tripDay, tripLength } from "@/lib/dates";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "route", label: "Route", icon: MapPinned },
  { key: "expenses", label: "Expenses", icon: Receipt },
  { key: "balances", label: "Balances", icon: Scale },
  { key: "people", label: "People", icon: Users },
] as const;
type TabKey = (typeof TABS)[number]["key"] | "activity";

function Shell({ tripId, userId }: { tripId: string; userId: string }) {
  const data = useTripData(tripId, userId);
  const online = useTripRealtime(tripId, data.me);
  const router = useRouter();
  const search = useSearchParams();
  const qc = useQueryClient();
  const tab = (search.get("tab") as TabKey) || "expenses";
  const setTab = (t: TabKey) => router.replace(`/trip/${tripId}?tab=${t}`, { scroll: false });
  const [sheet, setSheet] = useState<ExpenseSheetState>(null);
  const [invite, setInvite] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);

  if (data.isLoading) return <PageSkeleton />;
  if (data.error || !data.trip) {
    return (
      <main className="mx-auto max-w-md space-y-4 p-6">
        <ErrorState message={data.error?.message === "Not found" || !data.trip
          ? "This trip doesn't exist, or you're not a member. Ask a friend for the invite link."
          : undefined} onRetry={data.refetch} />
        <p className="text-center"><Link href="/" className="text-primary underline">Back home</Link></p>
      </main>
    );
  }
  if (!data.me) {
    return (
      <main className="mx-auto max-w-md space-y-4 p-6 text-center">
        <ErrorState message="You're not a member of this trip. Use the invite link to join." />
        <Link href={`/join/${data.trip.join_code}`} className="text-primary underline">Join with code {data.trip.join_code}</Link>
      </main>
    );
  }

  const ctx: Ctx = { ...data, trip: data.trip, me: data.me, userId };
  const { trip, isAdmin, readOnly } = ctx;
  const today = tripDay(Date.now(), trip.start_date, trip.timezone);
  const len = tripLength(trip.start_date, trip.end_date);
  const dayLabel = today < 1 ? `Starts in ${1 - today} day${1 - today === 1 ? "" : "s"}` : today > len ? "Trip ended" : `Day ${today} of ${len}`;

  const toggleClosed = async () => {
    const r = await setTripStatus(trip.id, readOnly ? "active" : "closed");
    if (report(r, readOnly ? "Trip reopened" : "Trip closed. Here's your summary.")) {
      await qc.invalidateQueries({ queryKey: tripKeys.all(trip.id) });
      if (!readOnly) router.push(`/trip/${trip.id}/summary`);
    }
  };

  const main = (t: TabKey) => {
    switch (t) {
      case "route": return <RouteTab />;
      case "balances": return <BalancesTab />;
      case "people": return <PeopleTab onInvite={() => setInvite(true)} />;
      case "activity": return <ActivityFeed />;
      default: return <ExpensesTab onAdd={(s) => setSheet(s)} />;
    }
  };

  return (
    <TripProvider value={ctx}>
      <div className="min-h-dvh pb-28 lg:pb-8">
        <header className="sticky top-0 z-30 border-b border-neutral-200 bg-white/90 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center gap-2 px-2 py-2">
            <Link href="/" aria-label="All trips" className="inline-flex size-11 items-center justify-center rounded-lg hover:bg-neutral-100">
              <ChevronLeft className="size-5" />
            </Link>
            <div className="min-w-0 flex-1">
              <h1 className="truncate font-bold">{trip.name}</h1>
              <p className="truncate text-xs text-neutral-500">
                {formatDate(trip.start_date + "T00:00:00Z", "UTC")} – {formatDate(trip.end_date + "T00:00:00Z", "UTC")} · {readOnly ? "Closed" : dayLabel}
              </p>
            </div>
            {online.length > 0 && (
              <span className="hidden items-center gap-1 sm:flex" title={`Viewing now: ${online.map((o) => o.name).join(", ")}`}>
                <span className="size-2 rounded-full bg-green-500" aria-hidden />
                <AvatarStack people={online.map((o) => ({ id: o.member_id, name: o.name }))} size={26} max={4} />
              </span>
            )}
            <Button variant="ghost" size="icon" aria-label="Invite people" onClick={() => setInvite(true)}><Share2 /></Button>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="Trip menu" />}><MoreVertical /></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onClick={() => setTab("activity")}><ActivityIcon /> Activity</DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push(`/trip/${trip.id}/summary`)}><BarChart3 /> Summary & charts</DropdownMenuItem>
                {isAdmin && <DropdownMenuSeparator />}
                {isAdmin && (
                  <DropdownMenuItem onClick={() => setConfirmClose(true)}>
                    {readOnly ? <><LockOpen /> Reopen trip</> : <><Lock /> Close trip & settle</>}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {online.length > 0 && (
            <div className="flex items-center gap-2 px-4 pb-2 text-xs text-neutral-500 sm:hidden">
              <span className="size-2 rounded-full bg-green-500" aria-hidden />
              <AvatarStack people={online.map((o) => ({ id: o.member_id, name: o.name }))} size={20} max={6} />
              <span>viewing now</span>
            </div>
          )}
          {readOnly && (
            <div className="bg-amber-50 px-4 py-2 text-center text-sm text-amber-900">
              This trip is closed and read-only. You can still mark settlements as paid.{" "}
              <Link className="font-medium underline" href={`/trip/${trip.id}/summary`}>See the summary</Link>
            </div>
          )}
        </header>

        <div className="mx-auto max-w-6xl gap-6 px-4 pt-4 lg:grid lg:grid-cols-[minmax(0,1fr)_380px]">
          <main>{main(tab)}</main>
          <aside className="hidden space-y-6 lg:block">
            {tab !== "balances" && <BalancesTab compact />}
            {tab !== "activity" && <ActivityFeed limit={8} />}
          </aside>
        </div>

        {!readOnly && (
          <Button onClick={() => setSheet({ mode: "quick" })} aria-label="Add expense"
            className="fixed right-4 bottom-24 z-40 size-14 rounded-full shadow-lg lg:bottom-8">
            <Plus className="size-6" />
          </Button>
        )}

        <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="Trip sections">
          <ul className="mx-auto grid max-w-md grid-cols-4">
            {TABS.map(({ key, label, icon: Icon }) => (
              <li key={key}>
                <button onClick={() => setTab(key)} aria-current={tab === key ? "page" : undefined}
                  className={cn("flex h-16 w-full flex-col items-center justify-center gap-1 text-xs font-medium focus-visible:bg-neutral-100 focus-visible:outline-none",
                    tab === key ? "text-primary" : "text-neutral-500")}>
                  <Icon className="size-5" />{label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <nav className="mx-auto hidden max-w-6xl px-4 lg:block" aria-label="Trip sections desktop">
          <ul className="fixed top-20 left-4 hidden flex-col gap-1 xl:flex">
            {TABS.map(({ key, label, icon: Icon }) => (
              <li key={key}>
                <button onClick={() => setTab(key)} aria-current={tab === key ? "page" : undefined}
                  className={cn("flex h-11 w-40 items-center gap-2 rounded-lg px-3 text-sm font-medium",
                    tab === key ? "bg-accent-soft text-primary" : "text-neutral-600 hover:bg-neutral-100")}>
                  <Icon className="size-4" />{label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mx-auto hidden max-w-6xl px-4 lg:block xl:hidden">
          <div className="fixed bottom-6 left-1/2 z-30 flex -translate-x-1/2 gap-1 rounded-full bg-white p-1 shadow-lg ring-1 ring-neutral-200">
            {TABS.map(({ key, label, icon: Icon }) => (
              <button key={key} onClick={() => setTab(key)} aria-current={tab === key ? "page" : undefined}
                className={cn("flex h-11 items-center gap-2 rounded-full px-4 text-sm font-medium",
                  tab === key ? "bg-primary text-white" : "text-neutral-600 hover:bg-neutral-100")}>
                <Icon className="size-4" />{label}
              </button>
            ))}
          </div>
        </div>

        <ExpenseSheet state={sheet} onClose={() => setSheet(null)} />
        <InviteSheet open={invite} onOpenChange={setInvite} />
        <ConfirmDialog open={confirmClose} onOpenChange={setConfirmClose}
          title={readOnly ? "Reopen this trip?" : "Close the trip?"}
          body={readOnly ? "Everyone will be able to edit the route and expenses again."
            : "The trip becomes read-only and you'll see the final summary and settlement plan. You can reopen it later."}
          confirm={readOnly ? "Reopen" : "Close trip"} onConfirm={toggleClosed} />
      </div>
    </TripProvider>
  );
}

export function TripApp({ tripId }: { tripId: string }) {
  return <Suspense fallback={<PageSkeleton />}><NameGate>{(user) => <Shell tripId={tripId} userId={user.id} />}</NameGate></Suspense>;
}
