import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing";

export interface Positioned { id: string; position: string; }

/** Canonical order: (position, id). Identical on every client, even with duplicate positions. */
export function byPosition<T extends Positioned>(a: T, b: T): number {
  if (a.position !== b.position) return a.position < b.position ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export interface InsertPlan {
  position: string;
  /** Existing rows that must be re-keyed so the new row lands exactly at the requested index. */
  updates: { id: string; position: string }[];
}

/**
 * Key for a new row inserted at `index` (0..n) of `sorted` (already in canonical order).
 * Normal case: generateKeyBetween(prev, next). If concurrent inserts left duplicate positions so that
 * prev >= next, the colliding run after the gap is re-keyed together with the new row.
 */
export function planInsert(sorted: Positioned[], index: number): InsertPlan {
  const prev = index > 0 ? sorted[index - 1].position : null;
  const next = index < sorted.length ? sorted[index].position : null;
  if (prev === null || next === null || prev < next) {
    return { position: generateKeyBetween(prev, next), updates: [] };
  }
  // Collision: rows at index.. with position <= prev must move after the new row.
  let k = index;
  while (k < sorted.length && sorted[k].position <= prev) k++;
  const upper = k < sorted.length ? sorted[k].position : null;
  const keys = generateNKeysBetween(prev, upper, k - index + 1);
  return {
    position: keys[0],
    updates: sorted.slice(index, k).map((s, i) => ({ id: s.id, position: keys[i + 1] })),
  };
}

/** Index at which to insert so the new row sits right after `afterId` (null = first). */
export function indexAfter(sorted: Positioned[], afterId: string | null): number {
  if (afterId === null) return 0;
  const i = sorted.findIndex((s) => s.id === afterId);
  return i === -1 ? sorted.length : i + 1;
}
