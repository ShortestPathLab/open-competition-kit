import type { ArenaTrack } from "./config";
import { rate, unitOf } from "./ladder";
import { createMeetings, opponentsFor } from "./pairing";
import { poolOf, suspendedIn } from "./pool";
import type { Rating } from "./rating";
import type { Entry, Match, Outcome, Rng } from "./types";

export type Plan = {
  /** Matches to make, each a list of entry ids in seat order. */
  create: { seats: string[]; priority: number }[];
  /** Pending matches to withdraw, by job id. */
  cancel: string[];
  /** Everything a ladder or a panel needs, computed on the way. */
  outcomes: Map<string, Outcome>;
  ratings: Map<string, Rating>;
  /** Entry ids that may be matched. */
  pool: string[];
  /** Entry ids taken out for voiding too often. */
  suspended: string[];
  /** Entries that had to play somebody past `maxRepeats` because nobody else was left. */
  relaxed: string[];
  /** Rated games each entry has played. */
  played: Map<string, number>;
  /** Pool entries still short of `games.min`. */
  short: number;
  /** Why nothing more was made, when something stopped it. */
  stopped?: "until" | "budget";
};

const shuffled = <T>(items: readonly T[], rng: Rng): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
};

/**
 * What one tick of the scheduler should do for one track.
 *
 * A function of the track's entries and matches as they stand, the settings and
 * the time. It reads no database and writes none: the hook around it loads the
 * state, calls this, and carries out `create` and `cancel`. That is what lets a
 * test run a whole season, tick after tick, in a few milliseconds.
 *
 * Nothing is remembered between ticks. Each one works out afresh who is short
 * of games and makes only enough matches to bring each entry up to
 * `queueDepth` waiting. So a tick that is skipped, repeated, or run twice at
 * once on two hosts costs at most a few matches too many, and the next tick
 * sees them and makes that many fewer.
 */
export const planTrack = ({
  entries,
  matches,
  arena,
  now,
  rng,
}: {
  entries: readonly Entry[];
  matches: readonly Match[];
  arena: ArenaTrack;
  /** Milliseconds. */
  now: number;
  rng: Rng;
}): Plan => {
  const { outcomes, ratings } = rate(entries, matches, arena);

  const suspended = suspendedIn(matches, outcomes, arena.games.maxVoids);
  const pool = poolOf(entries, arena, suspended);
  const inPool = new Set(pool.map((entry) => entry.id));

  // A match still waiting whose entry has left the pool: retired by a newer
  // submission, or suspended. Nobody needs its result, so it is not worth a run.
  const cancel = matches
    .filter((match) => match.status === "pending" && match.seats.some((id) => !inPool.has(id)))
    .map((match) => match.id);
  const cancelled = new Set(cancel);

  const played = new Map<string, number>();
  const active = new Map<string, number>();
  const meetings = createMeetings();
  const bump = (counts: Map<string, number>, id: string) =>
    counts.set(id, (counts.get(id) ?? 0) + 1);

  for (const match of matches) {
    const outcome = outcomes.get(match.id)!;
    const kind = cancelled.has(match.id) ? "cancelled" : outcome.kind;
    // A forfeit is a game for the seat at fault and for nobody else, so the
    // others are still owed the one this should have been.
    if (outcome.kind === "rated" && kind === "rated") {
      match.seats.forEach((id, seat) => {
        if (!outcome.forfeit || outcome.forfeit.includes(seat)) bump(played, id);
      });
    }
    if (kind === "open") match.seats.forEach((id) => bump(active, id));
    // Void matches count as meetings too. Two entries that cannot finish a game
    // together should not be paired again and again to find that out.
    if (kind !== "cancelled") meetings.add(match.seats);
  }

  const plan: Plan = {
    create: [],
    cancel,
    outcomes,
    ratings,
    pool: [...inPool],
    suspended: [...suspended],
    relaxed: [],
    played,
    short: 0,
  };

  const { min, max, ongoing, queueDepth, budget, until } = arena.games;
  const games = (id: string) => played.get(id) ?? 0;
  const waiting = (id: string) => active.get(id) ?? 0;

  const competing = pool.filter((entry) => !entry.house);
  plan.short = competing.filter((entry) => games(entry.id) < min).length;

  if (until && now > Date.parse(until)) {
    plan.stopped = "until";
    return plan;
  }

  // What is left of the budget. A cancelled match never ran, so it is not
  // charged, and neither is one being cancelled by this very plan.
  let allowance = Number.POSITIVE_INFINITY;
  if (budget) {
    const since = now - budget.windowMinutes * 60_000;
    const spent = matches.filter(
      (match) =>
        match.createdAt >= since && match.status !== "cancelled" && !cancelled.has(match.id),
    ).length;
    allowance = Math.max(0, budget.matches - spent);
  }

  // How many more games an entry should be given, counting the ones already on
  // their way. Placement up to `min`; past that only if the track plays on.
  const target = (id: string) => {
    if (games(id) < min) return min;
    if (!ongoing) return 0;
    return max ?? Number.POSITIVE_INFINITY;
  };
  const wants = (id: string) => games(id) + waiting(id) < target(id) && waiting(id) < queueDepth;

  const unrated = (() => {
    const all = [...ratings.values()].map((row) => row.rating);
    // The middle of whatever scale the system is on, taken from the ratings
    // themselves so this does not have to know each system's starting figure.
    return all.length ? all.toSorted((a, b) => a - b)[Math.floor(all.length / 2)]! : 0;
  })();
  const ratingOf = (entry: Entry) => ratings.get(unitOf(entry, arena.rating.per))?.rating;

  const relaxed = new Set<string>();

  // Placement before ongoing, then whoever has had least, then whoever has
  // waited longest. Re-sorted after every match made, since making one changes
  // who has had least.
  const next = () =>
    competing
      .filter((entry) => wants(entry.id))
      .toSorted(
        (a, b) =>
          Number(games(a.id) >= min) - Number(games(b.id) >= min) ||
          games(a.id) + waiting(a.id) - (games(b.id) + waiting(b.id)) ||
          a.createdAt - b.createdAt ||
          (a.id < b.id ? -1 : 1),
      );

  const stuck = new Set<string>();
  for (;;) {
    const entry = next().find((candidate) => !stuck.has(candidate.id));
    if (!entry) break;

    const cost = arena.pairing.mirror ? 2 : 1;
    if (allowance < cost) {
      plan.stopped = "budget";
      break;
    }

    const found = opponentsFor(entry, pool, {
      arena,
      ratingOf,
      unrated,
      meetings,
      active: waiting,
      rng,
    });
    if (!found) {
      // Nobody to play this tick. Not an error: the pool may be one entry.
      stuck.add(entry.id);
      continue;
    }
    if (found.relaxed) relaxed.add(entry.id);

    const priority = games(entry.id) < min ? arena.priority.placement : arena.priority.ongoing;

    const seats = shuffled([entry.id, ...found.opponents.map((other) => other.id)], rng);
    const orders = arena.pairing.mirror ? [seats, seats.toReversed()] : [seats];
    for (const order of orders) {
      plan.create.push({ seats: order, priority });
      order.forEach((id) => bump(active, id));
      meetings.add(order);
      allowance--;
    }
  }

  plan.relaxed = [...relaxed];
  return plan;
};
