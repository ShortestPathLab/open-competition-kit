import type { Match, Outcome, Row } from "./types";

const UNFINISHED = new Set(["pending", "running", "queued", "prepared"]);

export type ResultRule = {
  field: string;
  order: "asc" | "desc";
  /** The field a referee sets to `true` on a seat it holds at fault. */
  forfeit?: string;
};

export type MatchShape = {
  /** Seats to a team, on a track that has teams. */
  teamSize?: number;
  /**
   * Whether the rating system can rate a forfeiting seat on its own. Where it
   * cannot, a forfeit is an ordinary loss and the other side is given the win.
   */
  soloForfeit?: boolean;
};

/** Which team each seat is on: seats are dealt to teams in order, `size` at a time. */
export const teamsOf = (seats: number, size: number) =>
  Array.from({ length: seats }, (_, seat) => Math.floor(seat / size));

const forfeited = (row: Row | undefined, field: string) =>
  row?.[field] === true || row?.[field] === 1;

/** A place per value, 0 for the best, with equal values sharing a place. */
const placesOf = (values: readonly number[], order: "asc" | "desc") => {
  const better = (a: number, b: number) => (order === "desc" ? a > b : a < b);
  return values.map((mine) => values.filter((theirs) => better(theirs, mine)).length);
};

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
 * The exception is a forfeit. A referee that knows which seat broke the match
 * says so on that seat's row, and then no scores are needed: the seat at fault
 * has lost, and nothing is claimed about anybody else.
 *
 * With teams, a team's score is the mean of its seats' scores, and every seat
 * takes its team's place. A referee is expected to give teammates the same
 * score, and the mean is what is done about one that does not.
 *
 * Void matches are not free either: `pool.ts` counts them.
 */
export const outcomeOf = (match: Match, result: ResultRule, shape: MatchShape = {}): Outcome => {
  if (match.status === "cancelled") return { kind: "cancelled" };
  if (UNFINISHED.has(match.status)) return { kind: "open" };
  if (match.status !== "done") return { kind: "void" };

  const rows = match.rows;
  if (!rows || rows.length !== match.seats.length) return { kind: "void" };

  const teams = shape.teamSize ? teamsOf(rows.length, shape.teamSize) : undefined;
  const sideOf = (seat: number) => teams?.[seat] ?? seat;
  const withTeams = teams ? { teams } : {};

  const atFault = rows.flatMap((row, seat) =>
    forfeited(row, result.forfeit ?? "forfeit") ? [seat] : [],
  );
  if (atFault.length) {
    const losing = new Set(atFault.map(sideOf));
    // Every side lost only when every side had somebody at fault, and then
    // there is nobody left to have beaten them.
    const everybody = new Set(rows.map((_, seat) => sideOf(seat))).size === losing.size;
    const places = rows.map((_, seat) => (!everybody && losing.has(sideOf(seat)) ? 1 : 0));
    return shape.soloForfeit
      ? { kind: "rated", places, ...withTeams, forfeit: atFault }
      : { kind: "rated", places, ...withTeams };
  }

  const scores: number[] = [];
  for (const row of rows) {
    const value = row?.[result.field];
    if (typeof value !== "number" || !Number.isFinite(value)) return { kind: "void" };
    scores.push(value);
  }

  if (!teams) return { kind: "rated", places: placesOf(scores, result.order) };

  const count = Math.max(...teams) + 1;
  const means = Array.from({ length: count }, (_, team) => {
    const mine = scores.filter((_, seat) => teams[seat] === team);
    return mine.reduce((sum, score) => sum + score, 0) / mine.length;
  });
  const teamPlaces = placesOf(means, result.order);
  return { kind: "rated", places: teams.map((team) => teamPlaces[team]!), teams };
};
