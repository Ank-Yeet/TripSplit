"use client";
import { Activity } from "lucide-react";
import { EmptyState, PersonAvatar, Section } from "@/components/common";
import { useHelpers, useTrip } from "./context";
import { formatMoney } from "@/lib/money";
import { MODE_META } from "@/lib/meta";
import type { ActivityRow, TravelMode } from "@/lib/types";

function describe(a: ActivityRow, currency: string): string {
  const p = a.payload as Record<string, string | number | boolean | null>;
  const money = typeof p.amount_paise === "number" ? ` (${formatMoney(p.amount_paise, currency)})` : "";
  switch (a.kind) {
    case "trip.created": return `created the trip`;
    case "demo.created": return `started the demo trip`;
    case "trip.updated": return `updated trip settings`;
    case "trip.closed": return `closed the trip`;
    case "trip.reopened": return `reopened the trip`;
    case "member.joined": return `joined the trip`;
    case "member.claimed": return `joined the trip as ${p.name}`;
    case "member.added": return `added ${p.name} (not joined yet)`;
    case "member.left": return `marked ${p.name} as left`;
    case "member.returned": return `undid ${p.name} leaving`;
    case "member.role": return `made ${p.name} ${p.role === "admin" ? "an admin" : "a member"}`;
    case "member.updated": return `updated ${p.name}'s profile`;
    case "stop.added": return p.after && p.before ? `inserted ${p.name} between ${p.after} and ${p.before}` : `added stop ${p.name}`;
    case "stop.updated": return `edited stop ${p.name}`;
    case "stop.removed": return `removed stop ${p.name}`;
    case "stop.moved": return `moved ${p.name}${p.after ? ` after ${p.after}` : " to the start"}`;
    case "route.optimised": return `optimised the stop order${p.saved_km ? ` (saves about ${p.saved_km} km)` : ""}`;
    case "leg.mode": return `set ${p.from} → ${p.to} to ${MODE_META[p.mode as TravelMode]?.label ?? p.mode}`;
    case "expense.created": return `added ${p.title}${money}${p.override ? " · admin override" : ""}`;
    case "expense.updated": return `edited ${p.title}${money}`;
    case "expense.deleted": return `deleted ${p.title}${money}`;
    case "expense.restored": return `restored ${p.title}${money}`;
    case "settlement.paid": return `marked ${p.from} → ${p.to} as paid${money}`;
    case "settlement.unpaid": return `unmarked a settlement`;
    default: return a.kind;
  }
}

const ago = (iso: string) => {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

export function ActivityFeed({ limit }: { limit?: number }) {
  const t = useTrip();
  const { name } = useHelpers();
  const rows = limit ? t.activity.slice(0, limit) : t.activity;
  return (
    <Section title="Activity">
      {rows.length === 0 ? <EmptyState icon={Activity} title="No activity yet" body="Changes by anyone in the trip show up here live." /> : (
        <ul className="space-y-1 rounded-xl bg-white p-2 ring-1 ring-neutral-200">
          {rows.map((a) => (
            <li key={a.id} className="flex items-start gap-2 rounded-lg p-2 text-sm">
              {a.actor ? <PersonAvatar id={a.actor} name={name(a.actor)} size={24} /> : <span className="size-6" />}
              <span className="flex-1"><b>{a.actor === t.me.id ? "You" : name(a.actor)}</b> {describe(a, t.trip.base_currency)}</span>
              <time className="shrink-0 text-xs text-neutral-400" dateTime={a.created_at}>{ago(a.created_at)}</time>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
