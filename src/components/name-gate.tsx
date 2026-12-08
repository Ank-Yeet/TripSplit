"use client";
import { useState } from "react";
import type { User } from "@supabase/supabase-js";
import { Loader2, Plane } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageSkeleton } from "./common";
import { useSession } from "@/hooks/use-session";
import { displayNameSchema } from "@/lib/validation";

export function NotConfigured() {
  return (
    <div className="mx-auto max-w-md p-6 text-center">
      <h1 className="text-xl font-bold">Almost ready</h1>
      <p className="mt-2 text-neutral-600">This deployment isn&apos;t connected to its database yet. Please check back in a few minutes.</p>
    </div>
  );
}

/** Makes sure there is a (possibly anonymous) session with a display name before rendering children. */
export function NameGate({ children, title = "What should we call you?", subtitle }: {
  children: (user: User, displayName: string) => React.ReactNode; title?: string; subtitle?: string;
}) {
  const { state, ensureSignedIn } = useSession();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (state.status === "loading") return <PageSkeleton />;
  if (state.status === "unconfigured") return <NotConfigured />;
  if (state.user && state.displayName) return <>{children(state.user, state.displayName)}</>;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = displayNameSchema.safeParse(name);
    if (!r.success) { setErr(r.error.issues[0].message); return; }
    setBusy(true); setErr(null);
    try { await ensureSignedIn(r.data); } catch (e2) { setErr((e2 as Error).message); } finally { setBusy(false); }
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 p-6">
      <Link href="/" className="flex items-center gap-2 font-bold text-primary"><Plane className="size-5" /> TripSplit</Link>
      <form onSubmit={submit} className="space-y-4 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-neutral-200">
        <div>
          <h1 className="text-xl font-bold">{title}</h1>
          <p className="mt-1 text-sm text-neutral-500">{subtitle ?? "No sign-up needed. Your name is shown to your trip mates."}</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="display-name">Your name</Label>
          <Input id="display-name" autoFocus autoComplete="nickname" value={name} maxLength={40}
            onChange={(e) => setName(e.target.value)} placeholder="e.g. Riya" aria-invalid={!!err} aria-describedby="name-err" />
          {err && <p id="name-err" className="text-sm text-danger">{err}</p>}
        </div>
        <Button type="submit" className="w-full" disabled={busy}>{busy && <Loader2 className="animate-spin" />} Continue</Button>
      </form>
    </main>
  );
}
