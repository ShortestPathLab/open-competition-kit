/**
 * The ladder as it is stored, and as a board draws it.
 *
 * The scheduler works the ratings out on every tick, because it needs them to
 * pair entries. Writing them down then costs nothing, and means drawing a
 * ladder is one read of what was written, where it would otherwise be every
 * match on the track read again for every visitor.
 */
import type { ArenaBoard, ArenaTrack } from "./config";
import { unitOf } from "./ladder";
import type { Plan } from "./plan";
import type { Entry, Match } from "./types";

/** Where a track's standings are kept, in the track's own context. */
export const STANDINGS = "open-competition-kit/tag/arena/standings";

/** One entry's line. Everything a board or a panel might want, already worked out. */
export type Standing = {
  submission: string;
  userId: string;
  user: string;
  house: boolean;
  /** Milliseconds, for picking a competitor's latest. */
  createdAt: number;
  rating: number;
  deviation: number | null;
  conservative: number;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  /** Still short of `games.min`. */
  provisional: boolean;
  /** `active` is in the pool. `retired` was replaced. `suspended` voided too often. */
  state: "active" | "retired" | "suspended";
};

export type Standings = {
  computedAt: string;
  system: string;
  per: "entry" | "competitor";
  minGames: number;
  rows: Standing[];
  /**
   * Entries taken out for voiding too often. Listed apart from `rows`, since an
   * entry that never finished a match has no line there to carry it.
   */
  suspended: string[];
  /** The most recent matches that ended with no result, newest first, by job id. */
  voids: string[];
  /** What the organiser's panel reports. */
  stats: {
    pool: number;
    waiting: number;
    running: number;
    rated: number;
    void: number;
    lastHour: number;
    short: number;
    suspended: number;
    relaxed: number;
    stopped: Plan["stopped"] | null;
  };
};

/** How many void matches an organiser is pointed at. Enough to see a pattern. */
const RECENT_VOIDS = 5;

const round = (value: number) => Math.round(value * 10) / 10;

/** A plan and the state it was made from, as the standings to store. */
export const standingsOf = ({
  entries,
  matches,
  plan,
  arena,
  now,
  nameOf,
}: {
  entries: readonly Entry[];
  matches: readonly Match[];
  plan: Plan;
  arena: ArenaTrack;
  now: number;
  nameOf: (entry: Entry) => string;
}): Standings => {
  const inPool = new Set(plan.pool);
  const suspended = new Set(plan.suspended);
  const rows: Standing[] = [];

  for (const entry of entries) {
    const rating = plan.ratings.get(unitOf(entry, arena.rating.per));
    // No games, no line. An entry that has not played has nothing to be ranked
    // on, and listing it at the starting figure would put it above everybody
    // who has played and lost.
    if (!rating) continue;

    rows.push({
      submission: entry.id,
      userId: entry.entrant,
      user: nameOf(entry),
      house: entry.house,
      createdAt: entry.createdAt,
      rating: round(rating.rating),
      deviation: rating.deviation === undefined ? null : round(rating.deviation),
      conservative: round(rating.conservative),
      games: rating.games,
      wins: rating.wins,
      losses: rating.losses,
      draws: rating.draws,
      // Placement is something a competitor's entry goes through. A house bot
      // is never scheduled for its own sake, so it would sit in placement for
      // good and be listed last however strong it was.
      provisional: !entry.house && rating.games < arena.games.min,
      state: suspended.has(entry.id) ? "suspended" : inPool.has(entry.id) ? "active" : "retired",
    });
  }

  const kinds = [...plan.outcomes.values()].map((outcome) => outcome.kind);
  const count = (kind: string) => kinds.filter((k) => k === kind).length;
  const cancelled = new Set(plan.cancel);
  const open = matches.filter((m) => !cancelled.has(m.id));

  return {
    computedAt: new Date(now).toISOString(),
    system: arena.rating.system,
    per: arena.rating.per,
    minGames: arena.games.min,
    rows,
    suspended: plan.suspended,
    voids: matches
      .filter((match) => plan.outcomes.get(match.id)?.kind === "void")
      .toSorted((a, b) => b.createdAt - a.createdAt)
      .slice(0, RECENT_VOIDS)
      .map((match) => match.id),
    stats: {
      pool: plan.pool.length,
      waiting: open.filter((m) => m.status === "pending").length + plan.create.length,
      running: open.filter((m) => m.status === "running").length,
      rated: count("rated"),
      void: count("void"),
      lastHour: matches.filter((m) => m.createdAt >= now - 3_600_000 && m.status !== "cancelled")
        .length,
      short: plan.short,
      suspended: plan.suspended.length,
      relaxed: plan.relaxed.length,
      stopped: plan.stopped ?? null,
    },
  };
};

export type LadderRow = Standing & { rank: number; entry: string };

/**
 * The rows a board draws, from the standings that were stored.
 *
 * With ratings per competitor every one of a competitor's entries carries the
 * same figures, so `show` picks which entry stands for them and changes nothing
 * else. With ratings per entry it decides which of their entries is their line
 * on the ladder: the best, the newest, or all of them.
 *
 * Retired and suspended entries stay eligible to be shown. A competitor's best
 * entry is still their best after they have submitted a worse one, and hiding
 * it would have the ladder punish them for trying something.
 */
export const ladderRows = (standings: Standings, board: ArenaBoard): LadderRow[] => {
  const figure = (row: Standing) => (board.rank === "rating" ? row.rating : row.conservative);

  let rows = standings.rows.filter((row) => board.house || !row.house);
  if (board.provisional === "hide") rows = rows.filter((row) => !row.provisional);

  if (board.show !== "all" || standings.per === "competitor") {
    const chosen = new Map<string, Standing>();
    for (const row of rows) {
      const held = chosen.get(row.userId);
      const better =
        !held ||
        (board.show === "latest" || standings.per === "competitor"
          ? row.createdAt > held.createdAt
          : figure(row) > figure(held));
      if (better) chosen.set(row.userId, row);
    }
    rows = [...chosen.values()];
  }

  const last = board.provisional === "last";
  rows = rows.toSorted(
    (a, b) =>
      (last ? Number(a.provisional) - Number(b.provisional) : 0) ||
      figure(b) - figure(a) ||
      b.games - a.games ||
      (a.submission < b.submission ? -1 : 1),
  );

  return rows.map((row, index) => ({ ...row, rank: index + 1, entry: row.submission }));
};
