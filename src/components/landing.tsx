"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Calculator, MapPinned, Plane, Sparkles, Users, Wallet } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSession } from "@/hooks/use-session";
import { getMyTrips } from "@/server/trips";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";

export function Landing() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const { state } = useSession();
  const signedIn = state.status === "ready" && !!state.user;
  const trips = useQuery({
    queryKey: ["my-trips"], enabled: signedIn, refetchInterval: false,
    queryFn: async () => { const r = await getMyTrips(); if (!r.ok) throw new Error(r.message); return r.data; },
  });

  const join = (e: React.FormEvent) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (c) router.push(`/join/${encodeURIComponent(c)}`);
  };

  return (
    <main className="min-h-dvh">
      <header className="mx-auto flex max-w-5xl items-center justify-between p-4">
        <span className="flex items-center gap-2 text-lg font-bold text-primary"><Plane className="size-5" /> TripSplit</span>
        <Link href="/new" className={buttonVariants({ variant: "ghost" })}>Create trip</Link>
      </header>

      <section className="mx-auto grid max-w-5xl gap-10 px-4 pt-6 pb-12 md:grid-cols-2 md:items-center md:pt-16">
        <div className="space-y-6">
          <h1 className="text-4xl leading-tight font-extrabold tracking-tight md:text-5xl">
            Plan the route. Split the bills. <span className="text-primary">Settle in the fewest payments.</span>
          </h1>
          <p className="text-lg text-neutral-600">
            A shared trip planner for groups. It handles people who join late or leave early, so nobody pays for a dinner they missed.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link href="/demo" className={cn(buttonVariants({ size: "lg" }), "h-14 px-6 text-base")}>
              <Sparkles /> Try the demo trip
            </Link>
            <Link href="/new" className={cn(buttonVariants({ size: "lg", variant: "outline" }), "h-14 px-6 text-base")}>
              Create a trip <ArrowRight />
            </Link>
          </div>
          <form onSubmit={join} className="flex items-end gap-2">
            <div className="flex-1 space-y-1">
              <Label htmlFor="join-code">Have a code?</Label>
              <Input id="join-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={6}
                placeholder="e.g. K7PQ2M" className="font-mono tracking-widest uppercase" autoCapitalize="characters" />
            </div>
            <Button type="submit" variant="secondary" disabled={code.trim().length < 6}>Join</Button>
          </form>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {[
            { icon: MapPinned, t: "Multi-stop route", d: "Drag to reorder, insert stops anywhere, and pick a travel mode for every leg." },
            { icon: Users, t: "Late joiners, early leavers", d: "Expenses only count people who were on the trip at that moment." },
            { icon: Wallet, t: "Quick add in 3 taps", d: "Amount, title, save. Everyone sees it live." },
            { icon: Calculator, t: "Proven minimum transfers", d: "An exact optimiser finds the fewest payments, then pay by UPI." },
          ].map(({ icon: Icon, t, d }) => (
            <li key={t} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-neutral-200">
              <Icon className="size-6 text-primary" />
              <p className="mt-3 font-semibold">{t}</p>
              <p className="mt-1 text-sm text-neutral-600">{d}</p>
            </li>
          ))}
        </ul>
      </section>

      {signedIn && (trips.data?.length ?? 0) > 0 && (
        <section className="mx-auto max-w-5xl px-4 pb-16">
          <h2 className="mb-3 text-sm font-semibold tracking-wide text-neutral-500 uppercase">Your trips</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {trips.data!.map((t) => (
              <li key={t.id}>
                <Link href={`/trip/${t.id}`} className="block rounded-xl bg-white p-4 shadow-sm ring-1 ring-neutral-200 hover:ring-primary focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none">
                  <p className="font-semibold">{t.name}</p>
                  <p className="text-sm text-neutral-500">
                    {formatDate(t.start_date + "T00:00:00Z", "UTC")} – {formatDate(t.end_date + "T00:00:00Z", "UTC")}
                    {t.status === "closed" ? " · Closed" : ""}{t.role === "admin" ? " · Admin" : ""}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <footer className="border-t border-neutral-200 py-6 text-center text-sm text-neutral-500">
        TripSplit · amounts are stored as whole paise and calculated by tested code. No AI does the maths.
      </footer>
    </main>
  );
}
