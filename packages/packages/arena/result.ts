import type { Match, Outcome } from "./types";

const UNFINISHED = new Set(["pending", "running", "queued", "prepared"]);

/**
 * What a match came to, read off its status and its rows.
 *
 * A match is rated only when every seat has a number in the result field. That
 * rule is stricter than it looks, and on purpose. When a run is killed for
 * taking too long it is killed for every seat at once, and the runner records
 * an empty row for all of them because nothing is left to say whose fault it
 * was. Read as "equal scores", that would be a draw, and a bot that was losing
 * could hang until the timeout and take half a point for it. So a missing
 * score is no result at all, for anybody, and the match is void.
 *
 * Void matches are not free either: `suspension.ts` counts them.
 */
export const outcomeOf = (
  match: Match,
  result: { field: string; order: "asc" | "desc" },
): Outcome => {
  if (match.status === "cancelled") return { kind: "cancelled" };
  if (UNFINISHED.has(match.status)) return { kind: "open" };
  if (match.status !== "done") return { kind: "void" };

  const rows = match.rows;
  if (!rows || rows.length !== match.seats.length) return { kind: "void" };

  const scores: number[] = [];
  for (const row of rows) {
    const value = row?.[result.field];
    if (typeof value !== "number" || !Number.isFinite(value)) return { kind: "void" };
    scores.push(value);
  }

  // A seat's place is how many seats did strictly better, so seats on the same
  // score share a place and the next place down is skipped, as in a race.
  const better = (a: number, b: number) => (result.order === "desc" ? a > b : a < b);
  const places = scores.map((mine) => scores.filter((theirs) => better(theirs, mine)).length);

  return { kind: "rated", places };
};
