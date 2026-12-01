/**
 * A home that doesn't shuffle under the user's mouse (docs/PHASE2_DESIGN.md § 4.1.4 "Stable order"): the order is
 * recomputed at most every 10 minutes, and even then a card only moves when its rank changed by 2 places or more.
 * New cards go where the ranking puts them; cards that are gone leave.
 */

export const STABLE_MS = 10 * 60_000;
export const MIN_MOVE = 2;

/** the previous order, with only the cards that moved by MIN_MOVE or more (and new ones) taking their new places */
export function stabilise(prev: readonly string[], next: readonly string[], minMove = MIN_MOVE): string[] {
  const nextIndex = new Map(next.map((id, i) => [id, i]));
  const kept = prev.filter((id) => nextIndex.has(id));
  const keptIndex = new Map(kept.map((id, i) => [id, i]));
  const movers = new Set(next.filter((id) => !keptIndex.has(id) || Math.abs((keptIndex.get(id) ?? 0) - (nextIndex.get(id) ?? 0)) >= minMove));
  const out: string[] = kept.filter((id) => !movers.has(id));
  // place movers at their new rank, in rank order, so each lands where the ranking puts it
  for (const id of next) {
    if (!movers.has(id)) continue;
    out.splice(Math.min(nextIndex.get(id) ?? out.length, out.length), 0, id);
  }
  return out;
}

export interface SavedOrder {
  ids: string[];
  at: number;
}

/** what to show now: the saved order while it is fresh (cards added or gone still count), otherwise a stabilised one */
export function orderNow(saved: SavedOrder | null, next: readonly string[], now: number): SavedOrder {
  if (!saved) return { ids: [...next], at: now };
  if (now - saved.at < STABLE_MS) return { ids: stabilise(saved.ids, next, Number.POSITIVE_INFINITY), at: saved.at };
  return { ids: stabilise(saved.ids, next), at: now };
}
