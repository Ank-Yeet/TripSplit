"use client";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { avatarColor, initials } from "@/lib/meta";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

export function PersonAvatar({ id, name, size = 32, dim, ring }: { id: string; name: string; size?: number; dim?: boolean; ring?: boolean }) {
  return (
    <span
      title={name}
      aria-label={name}
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white select-none",
        dim && "opacity-40 grayscale", ring && "ring-2 ring-white")}
      style={{ width: size, height: size, background: avatarColor(id), fontSize: size * 0.38 }}
    >
      {initials(name)}
    </span>
  );
}

export function AvatarStack({ people, max = 5, size = 28 }: { people: { id: string; name: string }[]; max?: number; size?: number }) {
  const shown = people.slice(0, max);
  return (
    <span className="flex items-center -space-x-2">
      {shown.map((p) => <PersonAvatar key={p.id} id={p.id} name={p.name} size={size} ring />)}
      {people.length > max && (
        <span className="inline-flex items-center justify-center rounded-full bg-neutral-200 text-xs font-medium ring-2 ring-white"
          style={{ width: size, height: size }}>+{people.length - max}</span>
      )}
    </span>
  );
}

export function Money({ paise, currency, className, signed }: { paise: number; currency?: string; className?: string; signed?: boolean }) {
  const text = formatMoney(Math.abs(paise), currency);
  return <span className={cn("money", className)}>{signed && paise > 0 ? "+" : signed && paise < 0 ? "−" : ""}{text}</span>;
}

export function EmptyState({ icon: Icon, title, body, action }: {
  icon: React.ComponentType<{ className?: string }>; title: string; body?: string; action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-neutral-300 bg-white px-6 py-10 text-center">
      <span className="rounded-full bg-accent-soft p-3 text-primary"><Icon className="size-6" /></span>
      <div>
        <p className="font-semibold">{title}</p>
        {body && <p className="mt-1 text-sm text-neutral-500">{body}</p>}
      </div>
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-6 py-8 text-center">
      <AlertTriangle className="size-6 text-danger" />
      <div>
        <p className="font-semibold text-red-900">Something went wrong</p>
        <p className="mt-1 text-sm text-red-800">{message ?? "We couldn't load this. Check your connection and try again."}</p>
      </div>
      {onRetry && <Button variant="outline" onClick={onRetry}><RefreshCw /> Try again</Button>}
    </div>
  );
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-xl bg-white p-4">
          <Skeleton className="size-10 rounded-full" />
          <div className="flex-1 space-y-2"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-3 w-1/3" /></div>
          <Skeleton className="h-5 w-16" />
        </div>
      ))}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-16 w-full rounded-xl" />
      <ListSkeleton rows={5} />
    </div>
  );
}

export function Section({ title, action, children, className }: { title: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("space-y-3", className)}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold tracking-wide text-neutral-500 uppercase">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
