"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NameGate } from "./name-gate";
import { createTrip } from "@/server/trips";
import { createTripSchema } from "@/lib/validation";
import { addDays, localDate } from "@/lib/dates";

const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD", "THB", "JPY"];

function Form({ displayName }: { displayName: string }) {
  const router = useRouter();
  const today = localDate(Date.now(), Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [v, setV] = useState({ name: "", origin: "", destination: "", start_date: today, end_date: addDays(today, 3), base_currency: "INR" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const input = { ...v, display_name: displayName, timezone: "Asia/Kolkata" };
    const r = createTripSchema.safeParse(input);
    if (!r.success) {
      setErrors(Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({}); setBusy(true);
    const res = await createTrip(input);
    setBusy(false);
    if (!res.ok) { toast.error(res.message); return; }
    toast.success("Trip created. Invite your friends from the People tab.");
    router.push(`/trip/${res.data.id}`);
  };

  const field = (k: keyof typeof v, label: string, props: React.ComponentProps<"input"> = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={k}>{label}</Label>
      <Input id={k} value={v[k]} onChange={set(k)} aria-invalid={!!errors[k]} {...props} />
      {errors[k] && <p className="text-sm text-danger">{errors[k]}</p>}
    </div>
  );

  return (
    <main className="mx-auto max-w-md p-4 pb-16">
      <Link href="/" className="mb-4 inline-flex h-11 items-center gap-1 text-sm text-neutral-600"><ArrowLeft className="size-4" /> Back</Link>
      <form onSubmit={submit} className="space-y-4 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-neutral-200" noValidate>
        <h1 className="text-xl font-bold">New trip</h1>
        {field("name", "Trip name", { placeholder: "Goa with college gang", maxLength: 80, autoFocus: true })}
        <div className="grid grid-cols-2 gap-3">
          {field("origin", "From", { placeholder: "Mumbai" })}
          {field("destination", "To", { placeholder: "Goa" })}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {field("start_date", "Start", { type: "date" })}
          {field("end_date", "End", { type: "date", min: v.start_date })}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="currency">Currency</Label>
          <select id="currency" value={v.base_currency} onChange={set("base_currency")}
            className="h-11 w-full rounded-lg border border-input bg-white px-2.5 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
            {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        <p className="text-sm text-neutral-500">You&apos;ll be the admin as <b>{displayName}</b>.</p>
        <Button type="submit" className="w-full" disabled={busy}>{busy && <Loader2 className="animate-spin" />} Create trip</Button>
      </form>
    </main>
  );
}

export function CreateTripForm() {
  return <NameGate title="First, your name">{(_u, name) => <Form displayName={name} />}</NameGate>;
}
