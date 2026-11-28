import { describe, expect, it } from "bun:test";
import { arenaBoard, defaults } from "./config";
import { planTrack } from "./plan";
import { ladderRows, standingsOf, type Standing, type Standings } from "./standings";
import { entry, seeded, voided, won } from "./testing";

const line = (submission: string, over: Partial<Standing> = {}): Standing => ({
  submission,
  userId: submission,
  user: submission,
  house: false,
  createdAt: 0,
  rating: 1500,
  deviation: 100,
  conservative: 1300,
  games: 50,
  wins: 25,
  losses: 25,
  draws: 0,
  provisional: false,
  state: "active",
  ...over,
});

const standings = (rows: Standing[], per: "entry" | "competitor" = "entry"): Standings => ({
  computedAt: "",
  system: "glicko2",
  per,
  minGames: 50,
  rows,
  suspended: [],
  voids: [],
  stats: {} as Standings["stats"],
});

const ladder = (rows: Standing[], board: Record<string, unknown> = {}, per?: "competitor") =>
  ladderRows(standings(rows, per), arenaBoard.parse({ track: "main", ...board })).map(
    (row) => `${row.rank}:${row.submission}`,
  );

describe("ladderRows", () => {
  it("ranks on the conservative figure unless told to use the rating", () => {
    const sure = line("sure", { rating: 1600, conservative: 1500 });
    const lucky = line("lucky", { rating: 1700, conservative: 1200 });
    expect(ladder([sure, lucky])).toEqual(["1:sure", "2:lucky"]);
    expect(ladder([sure, lucky], { rank: "rating" })).toEqual(["1:lucky", "2:sure"]);
  });

  it("lists entries still in placement after everybody who is through it", () => {
    const fresh = line("fresh", { conservative: 1900, provisional: true });
    const settled = line("settled", { conservative: 1400 });
    expect(ladder([fresh, settled])).toEqual(["1:settled", "2:fresh"]);
    expect(ladder([fresh, settled], { provisional: "show" })).toEqual(["1:fresh", "2:settled"]);
    expect(ladder([fresh, settled], { provisional: "hide" })).toEqual(["1:settled"]);
  });

  it("shows one line per competitor, their best entry by default", () => {
    const old = line("ann-1", { userId: "ann", createdAt: 1, conservative: 1500 });
    const worse = line("ann-2", { userId: "ann", createdAt: 2, conservative: 1300 });
    // Still their best after they submitted something worse, though retired.
    expect(ladder([{ ...old, state: "retired" }, worse])).toEqual(["1:ann-1"]);
    expect(ladder([old, worse], { show: "latest" })).toEqual(["1:ann-2"]);
    expect(ladder([old, worse], { show: "all" })).toEqual(["1:ann-1", "2:ann-2"]);
  });

  it("shows one line per competitor when ratings are per competitor, whatever show says", () => {
    const first = line("ann-1", { userId: "ann", createdAt: 1 });
    const second = line("ann-2", { userId: "ann", createdAt: 2 });
    expect(ladder([first, second], { show: "all" }, "competitor")).toEqual(["1:ann-2"]);
  });

  it("includes house bots unless the board leaves them out", () => {
    const bot = line("bot", { house: true, conservative: 1400 });
    const ann = line("ann", { conservative: 1300 });
    expect(ladder([bot, ann])).toEqual(["1:bot", "2:ann"]);
    expect(ladder([bot, ann], { house: false })).toEqual(["1:ann"]);
  });
});

describe("standingsOf", () => {
  const NOW = Date.parse("2026-11-29T00:00:00Z");
  const arena = defaults({ games: { min: 2, maxVoids: 2 } });
  const entries = [entry("a"), entry("b"), entry("c"), entry("idle")];
  const matches = [
    won("a", "b", NOW - 1000),
    won("a", "b", NOW - 900),
    voided("c", "b", NOW - 800),
    voided("c", "a", NOW - 700),
  ];
  const plan = planTrack({ entries, matches, arena, now: NOW, rng: seeded(1) });
  const stored = standingsOf({
    entries,
    matches,
    plan,
    arena,
    now: NOW,
    nameOf: (e) => e.id.toUpperCase(),
  });
  const row = (id: string) => stored.rows.find((r) => r.submission === id);

  it("has a line for every entry that has played, and none for one that has not", () => {
    expect(stored.rows.map((r) => r.submission).toSorted()).toEqual(["a", "b"]);
    expect(row("idle")).toBeUndefined();
  });

  it("carries the record and whether the entry is through placement", () => {
    expect(row("a")).toMatchObject({ user: "A", games: 2, wins: 2, losses: 0, provisional: false });
    expect(row("b")).toMatchObject({ games: 2, wins: 0, losses: 2 });
  });

  it("names a suspended entry even when it has no line of its own", () => {
    // `c` never finished a match, so it has no rating to list it under.
    expect(row("c")).toBeUndefined();
    expect(stored.suspended).toEqual(["c"]);
  });

  it("never lists a house bot as in placement", () => {
    const bot = entry("bot", { house: true, entrant: "house:bot" });
    const few = [won("bot", "a", NOW - 500)];
    const planned = planTrack({
      entries: [bot, entry("a")],
      matches: few,
      arena,
      now: NOW,
      rng: seeded(1),
    });
    const out = standingsOf({
      entries: [bot, entry("a")],
      matches: few,
      plan: planned,
      arena,
      now: NOW,
      nameOf: (e) => e.id,
    });
    expect(out.rows.find((r) => r.submission === "bot")!.provisional).toBe(false);
    expect(out.rows.find((r) => r.submission === "a")!.provisional).toBe(true);
  });

  it("points at the matches that ended with no result, newest first", () => {
    expect(stored.voids).toEqual([matches[3]!.id, matches[2]!.id]);
  });

  it("counts what the organiser's panel reports", () => {
    expect(stored.stats).toMatchObject({ rated: 2, void: 2, suspended: 1, lastHour: 4 });
  });
});
