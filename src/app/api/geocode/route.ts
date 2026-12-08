import { NextResponse, type NextRequest } from "next/server";

// Nominatim usage policy: real User-Agent, ≤1 request/second, cache results.
const cache = new Map<string, { lat: number; lng: number } | null>();
let chain: Promise<unknown> = Promise.resolve();
let last = 0;

function throttled<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(async () => {
    const wait = last + 1100 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    return fn();
  });
  chain = run.catch(() => undefined);
  return run;
}

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q")?.trim().slice(0, 120);
  if (!q) return NextResponse.json({ error: "Missing q" }, { status: 400 });
  const key = q.toLowerCase();
  if (cache.has(key)) return NextResponse.json({ result: cache.get(key) }, { headers: { "Cache-Control": "public, s-maxage=86400" } });
  try {
    const result = await throttled(async () => {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`, {
        headers: { "User-Agent": "TripSplit/1.0 (group trip planner; hackathon project)", "Accept-Language": "en" },
        next: { revalidate: 86400 },
      });
      if (!res.ok) throw new Error(`nominatim ${res.status}`);
      const data = (await res.json()) as { lat: string; lon: string }[];
      return data[0] ? { lat: Number(data[0].lat), lng: Number(data[0].lon) } : null;
    });
    cache.set(key, result);
    return NextResponse.json({ result }, { headers: { "Cache-Control": "public, s-maxage=86400" } });
  } catch {
    return NextResponse.json({ error: "Geocoding unavailable" }, { status: 502 });
  }
}
