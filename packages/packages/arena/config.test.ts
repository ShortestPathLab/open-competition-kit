import { describe, expect, it } from "bun:test";
import { arenaBoard, arenaTrack, defaults } from "./config";

const issues = (input: unknown) => {
  const parsed = arenaTrack.safeParse(input);
  return parsed.success ? [] : parsed.error.issues.map((issue) => issue.path.join("."));
};

describe("arenaTrack", () => {
  it("fills every setting in from an empty block", () => {
    const arena = defaults();
    expect(arena.seats).toBe(2);
    expect(arena.qualify).toBe(true);
    expect(arena.pool).toEqual({ keep: "latest" });
    expect(arena.games).toMatchObject({ min: 50, ongoing: false, queueDepth: 2, maxVoids: 5 });
    expect(arena.rating).toMatchObject({ system: "glicko2", per: "entry", inherit: true });
    expect(arena.result).toEqual({
      field: "score",
      order: "desc",
      forfeit: "forfeit",
      note: "note",
      columns: [],
    });
    expect(arena.teams).toBeUndefined();
    expect(arena.house).toEqual([]);
  });

  it("accepts its own output, since core parses the block again each time it is read", () => {
    const blocks = [
      {},
      { pool: { keep: "newest", count: 3 } },
      { rating: { per: "competitor" } },
      { seats: 4, rating: { system: "openskill" } },
      { games: { min: 5, max: 9, ongoing: true, until: "2027-06-01T09:00:00+10:00" } },
      { house: [{ id: "baseline", files: { "bot.py": "pass" } }] },
    ];
    for (const block of blocks) {
      const once = defaults(block);
      expect(arenaTrack.parse(once)).toEqual(once);
    }
  });

  it("puts placement level with ordinary jobs, so it shares the queue with them", () => {
    expect(defaults().priority).toEqual({ qualification: 10, placement: 0, ongoing: -10 });
  });

  it("turns inheritance off with ratings per competitor, where it means nothing", () => {
    expect(defaults({ rating: { per: "competitor" } }).rating.inherit).toBe(false);
  });

  it("refuses a two-seat rating system on a track with more seats", () => {
    expect(issues({ seats: 4 })).toEqual(["rating.system"]);
    expect(issues({ seats: 4, rating: { system: "openskill" } })).toEqual([]);
  });

  it("refuses settings that could not mean anything together", () => {
    expect(issues({ pool: { count: 3 } })).toEqual(["pool.count"]);
    expect(issues({ pool: { keep: "newest", count: 3 } })).toEqual([]);
    expect(issues({ rating: { per: "competitor", inherit: true } })).toEqual(["rating.inherit"]);
    expect(issues({ rating: { per: "competitor" }, pairing: { sameCompetitor: true } })).toEqual([
      "pairing.sameCompetitor",
    ]);
    expect(issues({ games: { min: 50, max: 10 } })).toEqual(["games.max"]);
  });

  it("refuses two house bots with one name", () => {
    const bot = { id: "baseline", files: { "bot.py": "pass" } };
    expect(issues({ house: [bot, bot] })).toEqual(["house"]);
  });

  it("takes the stamped package list back out of a house bot's files", () => {
    // Otherwise every house bot ships a file called `with`.
    const arena = defaults({
      with: ["./arena"],
      house: [
        { id: "baseline", with: ["./arena"], files: { "bot.py": "pass", with: ["./arena"] } },
      ],
    });
    expect(arena.house[0]!.files).toEqual({ "bot.py": "pass" });
  });

  it("normalises a deadline to an ISO instant, from a string or a Date", () => {
    expect(defaults({ games: { until: "2027-06-01T09:00:00+10:00" } }).games.until).toBe(
      "2027-05-31T23:00:00.000Z",
    );
    expect(defaults({ games: { until: new Date("2027-06-01T00:00:00Z") } }).games.until).toBe(
      "2027-06-01T00:00:00.000Z",
    );
  });
});

describe("teams", () => {
  const issues = (block: Record<string, unknown>) => {
    const parsed = arenaTrack.safeParse(block);
    return parsed.success ? [] : parsed.error.issues.map((issue) => issue.path.join("."));
  };

  it("takes two teams of two under elo, which rates two sides", () => {
    expect(issues({ seats: 4, teams: { size: 2 }, rating: { system: "elo" } })).toEqual([]);
  });

  it("refuses seats that do not deal into two or more whole teams", () => {
    expect(issues({ seats: 4, teams: { size: 3 }, rating: { system: "openskill" } })).toEqual([
      "teams.size",
    ]);
    expect(issues({ seats: 2, teams: { size: 2 }, rating: { system: "openskill" } })).toEqual([
      "teams.size",
    ]);
  });

  it("refuses a system that rates single seats", () => {
    expect(issues({ seats: 4, teams: { size: 2 } })).toEqual(["rating.system"]);
  });

  it("refuses elo for more than two teams", () => {
    expect(issues({ seats: 6, teams: { size: 2 }, rating: { system: "elo" } })).toEqual([
      "rating.system",
    ]);
    expect(issues({ seats: 6, teams: { size: 2 }, rating: { system: "openskill" } })).toEqual([]);
  });
});

describe("arenaBoard", () => {
  it("shows house bots and ranks on the conservative figure unless told otherwise", () => {
    expect(arenaBoard.parse({ track: "main" })).toEqual({
      track: "main",
      show: "best",
      provisional: "last",
      house: true,
      rank: "conservative",
    });
  });
});
