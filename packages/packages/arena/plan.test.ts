import { describe, expect, it } from "bun:test";
import { defaults } from "./config";
import { unitOf } from "./ladder";
import { planTrack } from "./plan";
import { entry, match, seeded, voided, won } from "./testing";
import type { Entry, Match } from "./types";

const NOW = Date.parse("2026-11-29T00:00:00Z");

const plan = (entries: Entry[], matches: Match[], over: Record<string, unknown> = {}, seed = 1) =>
  planTrack({ entries, matches, arena: defaults(over), now: NOW, rng: seeded(seed) });

const four = [entry("a"), entry("b"), entry("c"), entry("d")];

describe("planTrack", () => {
  it("gives every entry short of its games up to queueDepth matches", () => {
    const out = plan(four, []);
    const perEntry = new Map<string, number>();
    for (const { seats } of out.create) {
      for (const id of seats) perEntry.set(id, (perEntry.get(id) ?? 0) + 1);
    }
    for (const { id } of four) expect(perEntry.get(id)!).toBeGreaterThanOrEqual(2);
    // Chosen as an opponent as well as choosing, but never past twice the depth.
    for (const count of perEntry.values()) expect(count).toBeLessThanOrEqual(4);
  });

  it("spreads an entry's games over its opponents before repeating one", () => {
    // Whatever the seed, with the random picks that `explore` makes turned off.
    // Chance alone would give the same opponent twice a third of the time.
    const settings = { games: { min: 2 }, pairing: { explore: 0 } };
    for (let seed = 1; seed <= 20; seed++) {
      const out = plan([entry("a"), entry("b"), entry("c")], [], settings, seed);
      const forA = out.create.filter(({ seats }) => seats.includes("a"));
      const opponents = forA.slice(0, 2).map(({ seats }) => seats.find((id) => id !== "a"));
      expect(new Set(opponents).size).toBe(2);
    }
  });

  it("makes nothing for a pool of one", () => {
    expect(plan([entry("a")], []).create).toEqual([]);
  });

  it("never seats an entry against itself, or twice in one match", () => {
    for (const { seats } of plan(four, []).create) {
      expect(new Set(seats).size).toBe(seats.length);
    }
  });

  it("counts matches already waiting, and makes none for an entry at its depth", () => {
    const waiting = [match(["a", "b"], "pending"), match(["a", "b"], "running")];
    expect(plan([entry("a"), entry("b")], waiting).create).toEqual([]);
  });

  it("stops making matches for an entry that has reached its minimum", () => {
    const done = Array.from({ length: 3 }, (_, i) => won("a", "b", i));
    const out = plan([entry("a"), entry("b")], done, {
      games: { min: 3 },
      pairing: { maxRepeats: 99 },
    });
    expect(out.create).toEqual([]);
    expect(out.short).toBe(0);
  });

  it("plays on past the minimum when the track is ongoing, at the lower priority", () => {
    const done = Array.from({ length: 3 }, (_, i) => won("a", "b", i));
    const out = plan([entry("a"), entry("b")], done, {
      games: { min: 3, ongoing: true },
      pairing: { maxRepeats: 99 },
    });
    expect(out.create.length).toBeGreaterThan(0);
    expect(out.create.every((made) => made.priority === -10)).toBe(true);
  });

  it("stops an ongoing entry at max", () => {
    const done = Array.from({ length: 4 }, (_, i) => won("a", "b", i));
    const out = plan([entry("a"), entry("b")], done, {
      games: { min: 3, max: 4, ongoing: true },
      pairing: { maxRepeats: 99 },
    });
    expect(out.create).toEqual([]);
  });

  it("makes placement matches at the placement priority", () => {
    const out = plan(four, [], { priority: { placement: 3 } });
    expect(out.create.every((made) => made.priority === 3)).toBe(true);
  });

  it("does not pair one competitor's entries unless told it may", () => {
    const mine = [
      entry("a1", { entrant: "ann", createdAt: 1 }),
      entry("a2", { entrant: "ann", createdAt: 2 }),
    ];
    const keepAll = { pool: { keep: "all" } };
    expect(plan(mine, [], keepAll).create).toEqual([]);
    expect(
      plan(mine, [], { ...keepAll, pairing: { sameCompetitor: true } }).create.length,
    ).toBeGreaterThan(0);
  });

  it("holds to maxRepeats while there is anybody else to play", () => {
    const met = Array.from({ length: 2 }, (_, i) => won("a", "b", i));
    const out = plan([entry("a"), entry("b"), entry("c")], met, { pairing: { maxRepeats: 2 } });
    expect(out.create.some(({ seats }) => seats.includes("a") && seats.includes("b"))).toBe(false);
    expect(out.relaxed).toEqual([]);
  });

  it("sets maxRepeats aside when nobody else is left, and says so", () => {
    const met = Array.from({ length: 2 }, (_, i) => won("a", "b", i));
    const out = plan([entry("a"), entry("b")], met, { pairing: { maxRepeats: 2 } });
    expect(out.create.length).toBeGreaterThan(0);
    // `a` is served first and fills both queues, so `b` never has to ask.
    expect(out.relaxed).toEqual(["a"]);
  });

  it("makes each pairing twice with the seats swapped when mirrored", () => {
    const out = plan([entry("a"), entry("b")], [], {
      pairing: { mirror: true },
      games: { queueDepth: 2 },
    });
    expect(out.create.length).toBe(2);
    expect(out.create[1]!.seats).toEqual(out.create[0]!.seats.toReversed());
  });

  it("fills every seat of a larger match", () => {
    const out = plan(four, [], { seats: 4, rating: { system: "openskill" } });
    expect(out.create.length).toBeGreaterThan(0);
    for (const { seats } of out.create) expect(seats.toSorted()).toEqual(["a", "b", "c", "d"]);
  });

  it("makes nothing after the deadline", () => {
    const out = plan(four, [], { games: { until: "2026-11-28T00:00:00Z" } });
    expect(out.create).toEqual([]);
    expect(out.stopped).toBe("until");
  });

  it("stops at the budget, counting what was made inside the window", () => {
    const recent = [match(["a", "b"], "done", [{ score: 1 }, { score: 0 }], NOW - 60_000)];
    const out = plan(four, recent, { games: { budget: { matches: 3, windowMinutes: 60 } } });
    expect(out.create.length).toBe(2);
    expect(out.stopped).toBe("budget");
  });

  it("does not charge the budget for matches older than the window, or cancelled", () => {
    const old = [
      match(["a", "b"], "done", [{ score: 1 }, { score: 0 }], NOW - 2 * 3_600_000),
      match(["a", "b"], "cancelled", undefined, NOW - 60_000),
    ];
    const out = plan(four, old, { games: { budget: { matches: 3, windowMinutes: 60 } } });
    expect(out.create.length).toBe(3);
  });

  it("cancels a waiting match whose entry has been replaced by a newer one", () => {
    const entries = [
      entry("a1", { entrant: "ann", createdAt: 1 }),
      entry("a2", { entrant: "ann", createdAt: 2 }),
      entry("b"),
    ];
    const waiting = match(["a1", "b"], "pending");
    const started = match(["a1", "b"], "running");
    const out = plan(entries, [waiting, started]);
    // The one already running is left to finish. Only a runner can stop that.
    expect(out.cancel).toEqual([waiting.id]);
  });

  it("suspends an entry that keeps voiding, cancels its matches and stops matching it", () => {
    const entries = [entry("a"), entry("b"), entry("c")];
    const voids = [voided("a", "b", 1), voided("a", "c", 2), voided("a", "b", 3)];
    const waiting = match(["a", "c"], "pending", undefined, 4);
    const out = plan(entries, [...voids, waiting], { games: { maxVoids: 3 } });
    expect(out.suspended).toEqual(["a"]);
    expect(out.cancel).toEqual([waiting.id]);
    expect(out.create.some(({ seats }) => seats.includes("a"))).toBe(false);
    expect(out.create.some(({ seats }) => seats.includes("b") && seats.includes("c"))).toBe(true);
  });

  it("does not count a void match towards an entry's games", () => {
    const out = plan([entry("a"), entry("b")], [voided("a", "b", 1)], { games: { min: 1 } });
    expect(out.played.get("a") ?? 0).toBe(0);
    expect(out.short).toBe(2);
  });

  it("counts a forfeit as a game for the seat at fault and for nobody else", () => {
    const teams = { seats: 4, teams: { size: 2 }, rating: { system: "elo" }, games: { min: 1 } };
    const crash = match(["a", "b", "c", "d"], "done", [{}, {}, {}, { forfeit: true }]);
    const out = plan(four, [crash], teams);
    expect(out.played.get("d")).toBe(1);
    expect(out.played.get("a")).toBeUndefined();
    expect(out.ratings.get("d")).toMatchObject({ games: 1, losses: 1 });
    // The other three are still owed a game, and the one at fault is not.
    expect(out.short).toBe(3);
  });

  it("does not let somebody else's forfeit clear or add to a void streak", () => {
    const two = [entry("a"), entry("b")];
    const matches = [
      voided("a", "b", 1),
      match(["a", "b"], "done", [{}, { forfeit: true }], 2),
      voided("a", "b", 3),
    ];
    const out = plan(two, matches, { rating: { system: "elo" }, games: { maxVoids: 2 } });
    // a voided either side of b's forfeit, which says nothing about a.
    expect(out.suspended).toEqual(["a"]);
  });

  it("matches competitors against a house bot, and never schedules for the bot itself", () => {
    const house = entry("house", { entrant: "house:baseline", house: true });
    const out = plan([house, entry("a")], [], { games: { min: 2 } });
    expect(out.create.length).toBe(2);
    expect(out.create.every(({ seats }) => seats.includes("a") && seats.includes("house"))).toBe(
      true,
    );

    // `a` has its games. The bot has played as many and wants none of its own.
    const done = [won("a", "house", 1), won("house", "a", 2)];
    expect(plan([house, entry("a")], done, { games: { min: 2 } }).create).toEqual([]);
  });

  it("plans the same thing twice from the same state and the same seed", () => {
    expect(plan(four, [], {}, 7).create).toEqual(plan(four, [], {}, 7).create);
  });
});

/**
 * A whole season, played out in memory.
 *
 * Thirty bots, each with a strength nobody tells the arena. A referee decides
 * every match from the two strengths and some luck. The scheduler is run tick
 * after tick, with every match it makes played before the next tick, until it
 * has nothing left to make.
 */
describe("a season", () => {
  const season = (over: Record<string, unknown>, seed: number) => {
    const arena = defaults(over);
    const rng = seeded(seed);
    const strength = new Map<string, number>();
    const entries: Entry[] = Array.from({ length: 30 }, (_, i) => {
      const id = `bot-${String(i).padStart(2, "0")}`;
      // Spread over about 1200 Elo points.
      strength.set(id, i * 40);
      return entry(id, { createdAt: i });
    });

    const matches: Match[] = [];
    let clock = NOW;
    let ticks = 0;
    for (; ticks < 2000; ticks++) {
      const out = planTrack({ entries, matches, arena, now: clock, rng });
      if (!out.create.length) break;
      for (const { seats } of out.create) {
        const [a, b] = seats as [string, string];
        const expected = 1 / (1 + 10 ** ((strength.get(b)! - strength.get(a)!) / 400));
        const aWon = rng() < expected;
        matches.push(
          match(seats, "done", [{ score: aWon ? 1 : 0 }, { score: aWon ? 0 : 1 }], clock),
        );
      }
      clock += 10_000;
    }

    const final = planTrack({ entries, matches, arena, now: clock, rng });
    return { arena, entries, matches, strength, final, ticks };
  };

  /** Spearman's rank correlation between two orderings of the same ids. */
  const spearman = (a: string[], b: string[]) => {
    const rank = new Map(b.map((id, i) => [id, i]));
    const n = a.length;
    const d2 = a.reduce((sum, id, i) => sum + (i - rank.get(id)!) ** 2, 0);
    return 1 - (6 * d2) / (n * (n * n - 1));
  };

  for (const system of ["glicko2", "elo", "openskill", "bradley-terry"] as const) {
    it(`ends with every bot at its minimum and the ladder in order of strength (${system})`, () => {
      const { arena, entries, strength, final, ticks } = season(
        { games: { min: 40 }, rating: { system } },
        11,
      );

      expect(ticks).toBeLessThan(2000);
      expect(final.short).toBe(0);
      for (const { id } of entries) expect(final.played.get(id)!).toBeGreaterThanOrEqual(40);

      const byRating = entries
        .toSorted(
          (a, b) =>
            final.ratings.get(unitOf(b, arena.rating.per))!.rating -
            final.ratings.get(unitOf(a, arena.rating.per))!.rating,
        )
        .map((e) => e.id);
      const byStrength = entries
        .toSorted((a, b) => strength.get(b.id)! - strength.get(a.id)!)
        .map((e) => e.id);

      expect(spearman(byRating, byStrength)).toBeGreaterThan(0.9);
    });
  }

  it("does not let any one bot collect far more games than the rest", () => {
    // What the ceiling on an opponent's queue is for. Without it the bot in the
    // middle of the ladder is everybody's nearest opponent.
    const { final, entries } = season({ games: { min: 40 } }, 3);
    const counts = entries.map(({ id }) => final.played.get(id)!);
    expect(Math.max(...counts)).toBeLessThan(40 * 2.5);
  });
});
