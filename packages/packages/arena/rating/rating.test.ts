import { describe, expect, it } from "bun:test";
import { bradleyTerry } from "./bradley-terry";
import { elo } from "./elo";
import { glicko2, period } from "./glicko2";
import { systems } from "./index";
import { openskill } from "./openskill";
import { tally, type Game } from "./types";

const beat = (winner: string, loser: string): Game => ({ units: [winner, loser], places: [0, 1] });
const drew = (a: string, b: string): Game => ({ units: [a, b], places: [0, 0] });

describe("tally", () => {
  it("reads two seats the obvious way", () => {
    expect(tally([0, 1], 0)).toBe("win");
    expect(tally([0, 1], 1)).toBe("loss");
    expect(tally([0, 0], 0)).toBe("draw");
  });

  it("counts only first place alone as a win among several seats", () => {
    expect(tally([0, 1, 2], 0)).toBe("win");
    expect(tally([0, 1, 1], 1)).toBe("draw");
    expect(tally([0, 1, 2], 2)).toBe("loss");
  });
});

describe("elo", () => {
  it("moves two equal players by half of k", () => {
    const out = elo([beat("a", "b")]);
    expect(out.get("a")!.rating).toBeCloseTo(1516, 6);
    expect(out.get("b")!.rating).toBeCloseTo(1484, 6);
  });

  it("moves nobody when equal players draw", () => {
    const out = elo([drew("a", "b")]);
    expect(out.get("a")!.rating).toBeCloseTo(1500, 6);
  });

  it("moves a rating by at most k", () => {
    const out = elo([beat("a", "b")], { params: { k: 11 } });
    expect(out.get("a")!.rating).toBeCloseTo(1505.5, 6);
  });

  it("counts wins, losses and draws", () => {
    const out = elo([beat("a", "b"), beat("b", "a"), drew("a", "b")]);
    expect(out.get("a")).toMatchObject({ games: 3, wins: 1, losses: 1, draws: 1 });
  });

  it("starts a new entry from the rating its predecessor has reached", () => {
    const games = [beat("v1", "x"), beat("v1", "x"), drew("v2", "y")];
    const out = elo(games, { inherit: (unit) => (unit === "v2" ? "v1" : undefined) });
    const plain = elo(games);
    expect(out.get("v2")!.rating).toBeGreaterThan(plain.get("v2")!.rating);
    expect(out.get("v2")!.games).toBe(1);
  });
});

describe("glicko2", () => {
  it("reproduces the worked example in Glickman's paper", () => {
    // A 1500 player with deviation 200 beats a 1400, then loses to a 1550 and a
    // 1700, in one period with tau at 0.5.
    const out = period(
      { rating: 1500, deviation: 200, volatility: 0.06 },
      [
        { opponent: { rating: 1400, deviation: 30, volatility: 0.06 }, score: 1 },
        { opponent: { rating: 1550, deviation: 100, volatility: 0.06 }, score: 0 },
        { opponent: { rating: 1700, deviation: 300, volatility: 0.06 }, score: 0 },
      ],
      0.5,
    );
    expect(out.rating).toBeCloseTo(1464.06, 1);
    expect(out.deviation).toBeCloseTo(151.52, 1);
    expect(out.volatility).toBeCloseTo(0.05999, 4);
  });

  it("narrows the deviation with every game played", () => {
    const one = glicko2([beat("a", "b")]);
    const five = glicko2(Array.from({ length: 5 }, () => drew("a", "b")));
    expect(one.get("a")!.deviation!).toBeLessThan(350);
    expect(five.get("a")!.deviation!).toBeLessThan(one.get("a")!.deviation!);
  });

  it("ranks a newcomer's one win below it on the conservative figure", () => {
    // The reason to rank a ladder on it.
    const out = glicko2([beat("new", "old")]);
    const row = out.get("new")!;
    expect(row.rating).toBeGreaterThan(1500);
    expect(row.conservative).toBeLessThan(1500);
    expect(row.conservative).toBeCloseTo(row.rating - 2 * row.deviation!, 9);
  });

  it("inherits the rating and none of the certainty", () => {
    const games = [...Array.from({ length: 10 }, () => beat("v1", "x")), drew("v2", "y")];
    const before = glicko2(games.slice(0, 10)).get("v1")!;
    const out = glicko2(games, { inherit: (unit) => (unit === "v2" ? "v1" : undefined) });
    // One draw against a fresh 1500 pulls it down from where v1 stood, but it
    // started there and not at 1500.
    expect(out.get("v2")!.rating).toBeGreaterThan(1500);
    expect(out.get("v2")!.rating).toBeLessThan(before.rating);
    expect(out.get("v2")!.deviation!).toBeGreaterThan(before.deviation!);
  });
});

describe("openskill", () => {
  it("matches the reference implementation for two fresh players", () => {
    const out = openskill([beat("a", "b")]);
    expect(out.get("a")!.rating).toBeCloseTo(27.63523138347365, 9);
    expect(out.get("a")!.deviation!).toBeCloseTo(8.065506316323548, 9);
    expect(out.get("b")!.rating).toBeCloseTo(22.36476861652635, 9);
    expect(out.get("b")!.deviation!).toBeCloseTo(8.065506316323548, 9);
  });

  it("moves nobody's rating when two fresh players draw", () => {
    const out = openskill([drew("a", "b")]);
    expect(out.get("a")!.rating).toBeCloseTo(25, 9);
    expect(out.get("b")!.rating).toBeCloseTo(25, 9);
    expect(out.get("a")!.deviation!).toBeLessThan(25 / 3);
  });

  it("orders four seats by where they finished", () => {
    const out = openskill([{ units: ["a", "b", "c", "d"], places: [0, 1, 2, 3] }]);
    const ratings = ["a", "b", "c", "d"].map((unit) => out.get(unit)!.rating);
    expect(ratings).toEqual(ratings.toSorted((x, y) => y - x));
    expect(new Set(ratings).size).toBe(4);
  });

  it("treats seats that shared a place alike", () => {
    const out = openskill([{ units: ["a", "b", "c"], places: [0, 1, 1] }]);
    expect(out.get("b")!.rating).toBeCloseTo(out.get("c")!.rating, 9);
    expect(out.get("a")!.rating).toBeGreaterThan(out.get("b")!.rating);
  });

  it("reports mu less three sigma as the conservative figure", () => {
    const row = openskill([beat("a", "b")]).get("a")!;
    expect(row.conservative).toBeCloseTo(row.rating - 3 * row.deviation!, 9);
  });
});

describe("bradleyTerry", () => {
  const games = [beat("a", "b"), beat("a", "b"), beat("a", "b"), beat("b", "a"), beat("b", "c")];

  it("gives the same answer whatever order the games are in", () => {
    // The property the other three do not have, and the reason this one exists.
    const forward = bradleyTerry(games);
    const backward = bradleyTerry(games.toReversed());
    for (const unit of ["a", "b", "c"]) {
      expect(backward.get(unit)!.rating).toBeCloseTo(forward.get(unit)!.rating, 6);
    }
  });

  it("orders units by their results", () => {
    const out = bradleyTerry(games);
    expect(out.get("a")!.rating).toBeGreaterThan(out.get("b")!.rating);
    expect(out.get("b")!.rating).toBeGreaterThan(out.get("c")!.rating);
  });

  it("puts two units with mirrored records the same distance either side of average", () => {
    const out = bradleyTerry([beat("a", "b"), beat("b", "a")]);
    expect(out.get("a")!.rating).toBeCloseTo(1500, 6);
    expect(out.get("b")!.rating).toBeCloseTo(1500, 6);
  });

  it("keeps an unbeaten unit finite", () => {
    const out = bradleyTerry(Array.from({ length: 20 }, () => beat("a", "b")));
    expect(Number.isFinite(out.get("a")!.rating)).toBe(true);
    expect(Number.isFinite(out.get("b")!.rating)).toBe(true);
  });

  it("approaches the plain maximum likelihood fit as the prior shrinks", () => {
    // Three wins in four is odds of three to one, which is 400 * log10(3).
    const many = Array.from({ length: 100 }, () => [
      beat("a", "b"),
      beat("a", "b"),
      beat("a", "b"),
      beat("b", "a"),
    ]).flat();
    const out = bradleyTerry(many, { params: { prior: 0.01 } });
    expect(out.get("a")!.rating - out.get("b")!.rating).toBeCloseTo(400 * Math.log10(3), 0);
  });
});

describe("every system", () => {
  for (const [name, system] of Object.entries(systems)) {
    it(`${name} rates the unit that keeps winning above the one that keeps losing`, () => {
      const out = system(Array.from({ length: 10 }, () => beat("a", "b")));
      expect(out.get("a")!.rating).toBeGreaterThan(out.get("b")!.rating);
      expect(out.get("a")).toMatchObject({ games: 10, wins: 10, losses: 0 });
    });

    it(`${name} answers with nothing when there were no games`, () => {
      expect(system([]).size).toBe(0);
    });
  }
});

describe("teams", () => {
  const teams = [0, 0, 1, 1];
  const aWins: Game = { units: ["a1", "a2", "b1", "b2"], places: [0, 0, 1, 1], teams };

  it("does not count a place shared with a teammate as a draw", () => {
    expect(tally([0, 0, 1, 1], 0, teams)).toBe("win");
    expect(tally([0, 0, 1, 1], 3, teams)).toBe("loss");
    expect(tally([0, 0, 0, 0], 0, teams)).toBe("draw");
  });

  it("moves both members of an elo team by the same amount", () => {
    const out = elo([aWins], { params: { k: 16, initial: 1000 } });
    expect(out.get("a1")!.rating).toBeCloseTo(1008, 6);
    expect(out.get("a2")!.rating).toBeCloseTo(1008, 6);
    expect(out.get("b1")!.rating).toBeCloseTo(992, 6);
    expect(out.get("a1")).toMatchObject({ games: 1, wins: 1, draws: 0 });
  });

  it("rates an elo team at the mean of its members", () => {
    // a1 is far ahead of a2, and the team sits level with b1 and b2.
    const lead = { units: ["a1", "x"], places: [0, 1] };
    const games = [...Array.from({ length: 10 }, () => lead), aWins];
    const out = elo(games, { params: { k: 16, initial: 1000 } });
    const before = elo(games.slice(0, 10), { params: { k: 16, initial: 1000 } });
    const gained = out.get("a1")!.rating - before.get("a1")!.rating;
    // The mean of a strong and a fresh player is above 1000, so the win was
    // expected and is worth less than the 8 an even game pays.
    expect(gained).toBeGreaterThan(0);
    expect(gained).toBeLessThan(8);
    expect(out.get("a2")!.rating - 1000).toBeCloseTo(gained, 6);
  });

  it("moves elo ratings by whole numbers when asked", () => {
    const uneven = [
      { units: ["a", "b"], places: [0, 1] },
      { units: ["a", "b"], places: [0, 1] },
    ];
    const out = elo(uneven, { params: { round: 1 } });
    expect(Number.isInteger(out.get("a")!.rating)).toBe(true);
  });

  it("raises both members of a winning openskill team and lowers both losers", () => {
    const out = openskill([aWins]);
    expect(out.get("a1")!.rating).toBeGreaterThan(25);
    expect(out.get("a1")!.rating).toBeCloseTo(out.get("a2")!.rating, 9);
    expect(out.get("b1")!.rating).toBeLessThan(25);
    expect(out.get("a1")!.deviation!).toBeLessThan(25 / 3);
  });

  it("leaves openskill teammates apart, where a four-way tie would pull them together", () => {
    const strong = { units: ["a1", "x"], places: [0, 1] };
    const games = [strong, strong, strong, aWins];
    const out = openskill(games);
    expect(out.get("a1")!.rating).toBeGreaterThan(out.get("a2")!.rating + 1);
  });
});

describe("forfeits", () => {
  const teams = [0, 0, 1, 1];
  const crash: Game = {
    units: ["a1", "a2", "b1", "b2"],
    places: [0, 0, 1, 1],
    teams,
    forfeit: [3],
  };

  for (const [name, system] of [
    ["elo", elo],
    ["openskill", openskill],
  ] as const) {
    it(`${name} rates the seat at fault as a loss and nobody else`, () => {
      const out = system([crash]);
      const start = system([]).size; // nobody has played
      expect(start).toBe(0);
      const fresh = system([{ units: ["p", "q"], places: [0, 0] }]).get("p")!.rating;
      expect(out.get("b2")!.rating).toBeLessThan(fresh);
      expect(out.get("b2")).toMatchObject({ games: 1, losses: 1, wins: 0 });
      for (const other of ["a1", "a2", "b1"]) {
        expect(out.get(other)!.rating).toBeCloseTo(fresh, 9);
        expect(out.get(other)!.games).toBe(0);
      }
    });
  }

  it("costs each of two seats at fault a loss of their own", () => {
    const both: Game = { ...crash, places: [0, 0, 0, 0], forfeit: [0, 3] };
    const out = elo([both], { params: { k: 16, initial: 1000 } });
    expect(out.get("a1")!.rating).toBeCloseTo(992, 6);
    expect(out.get("b2")!.rating).toBeCloseTo(992, 6);
    expect(out.get("a2")!.rating).toBeCloseTo(1000, 6);
  });
});
