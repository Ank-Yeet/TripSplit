"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { NameGate } from "./name-gate";
import { ErrorState } from "./common";
import { cloneDemoTrip } from "@/server/trips";

function Clone({ name }: { name: string }) {
  const router = useRouter();
  const started = useRef(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    setErr(null);
    const r = await cloneDemoTrip(name);
    if (!r.ok) { setErr(r.message); return; }
    toast.success("Your own copy of the demo is ready. You're Aman, the admin.");
    router.replace(`/trip/${r.data.id}`);
  };
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (err) return <main className="mx-auto max-w-md p-6"><ErrorState message={err} onRetry={run} /></main>;
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <Loader2 className="size-8 animate-spin text-primary" />
      <p className="font-medium">Setting up your Rajasthan demo trip…</p>
      <p className="text-sm text-neutral-500">It&apos;s a private copy, so try anything you like.</p>
    </main>
  );
}

export function DemoStarter() {
  return (
    <NameGate title="Try the demo trip" subtitle="We'll make you a private copy of a 6-day Rajasthan trip with 4 friends.">
      {(_u, name) => <Clone name={name} />}
    </NameGate>
  );
}
