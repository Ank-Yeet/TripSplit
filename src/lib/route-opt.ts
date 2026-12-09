// Shortest stop order (Held-Karp). Pure, deterministic, no network.

export interface LatLng { lat: number; lng: number; }

/** Great-circle distance in km. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function pathKm(points: LatLng[], order: number[]): number {
  let km = 0;
  for (let i = 1; i < order.length; i++) km += haversineKm(points[order[i - 1]], points[order[i]]);
  return km;
}

/** Held-Karp is O(2^n · n²): 16 stops ≈ 3.7M steps, instant in a browser. */
export const MAX_OPTIMISE_STOPS = 16;

/**
 * Shortest open path that starts at stop 0 and visits every stop once.
 * fixEnd: the last stop stays last (a destination or the drive home). Returns indices into `points`.
 * Ties break towards the lower index, so every client gets the same order.
 */
export function shortestOrder(points: LatLng[], fixEnd: boolean): { order: number[]; km: number } {
  const n = points.length;
  if (n > MAX_OPTIMISE_STOPS) throw new Error(`Route optimisation supports up to ${MAX_OPTIMISE_STOPS} stops`);
  const identity = points.map((_, i) => i);
  if (n <= 2 || (fixEnd && n === 3)) return { order: identity, km: pathKm(points, identity) };

  const d = points.map((a) => points.map((b) => haversineKm(a, b)));
  const m = n - 1;            // nodes 1..n-1 are bit 0..m-1
  const FULL = (1 << m) - 1;
  const endBit = fixEnd ? m - 1 : -1;
  const dp = new Float64Array((1 << m) * m).fill(Infinity);
  const par = new Int8Array((1 << m) * m).fill(-1);
  for (let j = 0; j < m; j++) if (j !== endBit) dp[(1 << j) * m + j] = d[0][j + 1];

  for (let mask = 1; mask <= FULL; mask++) {
    for (let j = 0; j < m; j++) {
      const cur = dp[mask * m + j];
      if (!(mask & (1 << j)) || cur === Infinity) continue;
      for (let k = 0; k < m; k++) {
        if (mask & (1 << k)) continue;
        const next = mask | (1 << k);
        if (k === endBit && next !== FULL) continue; // the fixed end can only be the final step
        const cand = cur + d[j + 1][k + 1];
        if (cand < dp[next * m + k] - 1e-9) { dp[next * m + k] = cand; par[next * m + k] = j; }
      }
    }
  }

  let last = fixEnd ? endBit : 0;
  if (!fixEnd) for (let j = 1; j < m; j++) if (dp[FULL * m + j] < dp[FULL * m + last] - 1e-9) last = j;
  const order: number[] = [];
  for (let mask = FULL, j = last; j !== -1;) {
    order.push(j + 1);
    const p = par[mask * m + j];
    mask ^= 1 << j; j = p;
  }
  order.push(0);
  order.reverse();
  return { order, km: dp[FULL * m + last] };
}
