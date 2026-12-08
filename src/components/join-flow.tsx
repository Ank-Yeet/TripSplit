"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { NameGate } from "./name-gate";
import { ErrorState } from "./common";
import { joinTrip } from "@/server/trips";
import { tripDay } from "@/lib/dates";

function Join({ code, name }: { code: string; name: string }) {
  const router = useRouter();
  const started = useRef(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    setErr(null);
    const r = await joinTrip({ code, display_name: name });
    if (!r.ok) { setErr(r.message); return; }
    const { trip_id, joined_at, start_date, timezone, already_member } = r.data;
    if (already_member) toast.success("Welcome back!");
    else {
      const day = tripDay(Date.parse(joined_at), start_date, timezone);
      toast.success(day > 1
        ? `You joined on Day ${day}. You won't be charged for earlier expenses.`
        : "You joined the trip. Welcome aboard!", { duration: 8000 });
    }
    router.replace(`/trip/${trip_id}`);
  };
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (err) {
    return (
      <main className="mx-auto max-w-md space-y-4 p-6">
        <ErrorState message={err} onRetry={run} />
        <p className="text-center"><Link href="/" className="text-primary underline">Back home</Link></p>
      </main>
    );
  }
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6">
      <Loader2 className="size-8 animate-spin text-primary" />
      <p className="font-medium">Joining trip {code}…</p>
    </main>
  );
}

export function JoinFlow({ code }: { code: string }) {
  return (
    <NameGate title="Join the trip" subtitle={`You've been invited with code ${code}. Pick the name your friends know you by.`}>
      {(_u, name) => <Join code={code} name={name} />}
    </NameGate>
  );
}
