import type { ArenaTrack } from "./config";
import type { Entry, Match, Outcome } from "./types";

/**
 * The entries that have voided too many matches in a row.
 *
 * A void match rates nobody. Left at that, an entry whose matches always void
 * never reaches its minimum and is matched for ever, and a bot that hangs when
 * it is losing turns every loss into nothing at no cost to itself. Counting
 * them closes both: `maxVoids` in a row and the entry is out of the pool until
 * its competitor submits another.
 *
 * In a row, and not in total, because the occasional void is the machine's
 * fault and happens to everybody. One rated match clears the count.
 *
 * Both seats of a void match are charged with it. Whose fault it was is exactly
 * what a void does not say, so an entry is only suspended once the same thing
 * has happened against `maxVoids` different stretches of opposition, by which
 * point it is the common factor.
 */
export const suspendedIn = (
  matches: readonly Match[],
  outcomes: ReadonlyMap<string, Outcome>,
  maxVoids: number,
): Set<string> => {
  const streak = new Map<string, number>();

  for (const match of matches.toSorted((a, b) => a.createdAt - b.createdAt)) {
    const outcome = outcomes.get(match.id);
    if (outcome?.kind !== "rated" && outcome?.kind !== "void") continue;
    match.seats.forEach((entry, seat) => {
      if (outcome.kind === "void") {
        streak.set(entry, (streak.get(entry) ?? 0) + 1);
        // A forfeit says nothing about the seats that were not at fault, so it
        // neither adds to their count nor clears it.
      } else if (!outcome.forfeit || outcome.forfeit.includes(seat)) {
        streak.set(entry, 0);
      }
    });
  }

  return new Set([...streak].filter(([, voids]) => voids >= maxVoids).map(([entry]) => entry));
};

/**
 * The entries that may be matched.
 *
 * House bots as the config describes them now, and each competitor's entries
 * as the `pool` rule keeps them. Only qualified entries count towards the
 * rule, so a new submission that fails its own job does not push the working
 * one before it out of the pool. A suspended entry is left out but still
 * counts as the competitor's latest: it holds the place until they submit
 * again, which is the point of suspending it.
 *
 * House bots are never suspended. One that keeps voiding is the organiser's to
 * fix, and taking it out quietly would leave an empty pool with nothing to say
 * why.
 */
export const poolOf = (
  entries: readonly Entry[],
  arena: Pick<ArenaTrack, "pool">,
  suspended: ReadonlySet<string>,
): Entry[] => {
  const pool = entries.filter((entry) => entry.house && entry.qualified);

  const mine = new Map<string, Entry[]>();
  for (const entry of entries) {
    if (entry.house || !entry.qualified) continue;
    const held = mine.get(entry.entrant);
    if (held) held.push(entry);
    else mine.set(entry.entrant, [entry]);
  }

  const keep =
    arena.pool.keep === "all"
      ? Number.POSITIVE_INFINITY
      : arena.pool.keep === "newest"
        ? (arena.pool.count ?? 1)
        : 1;

  for (const held of mine.values()) {
    const newestFirst = held.toSorted(
      (a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1),
    );
    pool.push(...newestFirst.slice(0, keep).filter((entry) => !suspended.has(entry.id)));
  }

  return pool;
};
