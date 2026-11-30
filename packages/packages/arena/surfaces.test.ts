import { describe, expect, it } from "bun:test";
import type { Standings } from "./standings";
import type { Row } from "./types";
import { describeSeat, downloads, organiserItems, unratedNote } from "./surfaces";

const by = { field: "score", order: "desc" } as const;

describe("describeSeat", () => {
  it("says who won and who lost in a match of two", () => {
    const rows = [{ score: 1 }, { score: 0 }];
    expect(describeSeat("done", rows, 2, 0, by)).toBe("Won");
    expect(describeSeat("done", rows, 2, 1, by)).toBe("Lost");
  });

  it("says a draw is a draw", () => {
    expect(describeSeat("done", [{ score: 1 }, { score: 1 }], 2, 0, by)).toBe("Drew");
  });

  it("gives a place in a larger match", () => {
    const rows = [{ score: 3 }, { score: 9 }, { score: 1 }];
    expect(describeSeat("done", rows, 3, 1, by)).toBe("Won");
    expect(describeSeat("done", rows, 3, 0, by)).toBe("Placed 2 of 3");
  });

  it("does not call a match with no scores a loss for anybody", () => {
    expect(describeSeat("done", [{}, {}], 2, 0, by)).toBe("No result");
    expect(describeSeat("error", undefined, 2, 0, by)).toBe("No result");
  });

  it("says where an unfinished match has got to", () => {
    expect(describeSeat("pending", undefined, 2, 0, by)).toBe("Waiting");
    expect(describeSeat("running", undefined, 2, 0, by)).toBe("Running");
    expect(describeSeat("cancelled", undefined, 2, 0, by)).toBe("Cancelled");
  });
});

describe("downloads", () => {
  it("links each file a match kept", () => {
    const kept = [{ case: 0, path: "/tmp/replay", file: { key: "abc", name: "case-1-replay" } }];
    expect(downloads(kept)).toBe("[case-1-replay](/api/files/abc)");
  });

  it("is empty when nothing was kept, or what was stored is not a list", () => {
    expect(downloads(undefined)).toBe("");
    expect(downloads([])).toBe("");
    expect(downloads([{ file: null }, null])).toBe("");
  });
});

describe("organiserItems", () => {
  const stats = (over: Partial<Standings["stats"]> = {}): Standings =>
    ({
      voids: ["job-b", "job-a"],
      stats: {
        pool: 8,
        waiting: 4,
        running: 2,
        rated: 100,
        void: 0,
        lastHour: 30,
        short: 3,
        suspended: 0,
        relaxed: 0,
        stopped: null,
        ...over,
      },
    }) as Standings;

  const warnings = (over: Partial<Standings["stats"]>) => {
    const note = organiserItems("main", stats(over), "duel").find((item) => item.kind === "note");
    return note && "body" in note ? (note.body ?? "") : "";
  };

  it("reports the counts and raises nothing when all is well", () => {
    const items = organiserItems("main", stats());
    expect(items.map((item) => item.kind)).toEqual(["fact", "fact", "fact"]);
  });

  it("warns when more than a tenth of matches end with no result", () => {
    expect(warnings({ rated: 80, void: 20 })).toMatch(/20 of 100 finished matches had no result/);
    expect(warnings({ rated: 95, void: 5 })).toBe("");
  });

  it("links the latest matches with no result when there is something to look into", () => {
    expect(warnings({ suspended: 1 })).toMatch(/\[match 1\]\(\/dashboard\/duel\/jobs\/job-b\)/);
  });

  it("does not raise the void rate off a handful of matches", () => {
    expect(warnings({ rated: 2, void: 2 })).toBe("");
  });

  it("says when entries are suspended, the pool is too small, or matchmaking has stopped", () => {
    expect(warnings({ suspended: 1 })).toMatch(/1 entry is suspended/);
    expect(warnings({ relaxed: 2 })).toMatch(/too small for `pairing.maxRepeats`/);
    expect(warnings({ stopped: "budget" })).toMatch(/budget is spent/);
    expect(warnings({ stopped: "until" })).toMatch(/games.until/);
  });
});

describe("describeSeat on a track with teams", () => {
  const by = { field: "score", order: "desc" } as const;
  const teams = { teamSize: 2, soloForfeit: true };

  it("reads the result by team, so teammates are not a draw", () => {
    const rows = [{ score: 1 }, { score: 1 }, { score: 0 }, { score: 0 }];
    expect(describeSeat("done", rows, 4, 1, by, teams)).toBe("Won");
    expect(describeSeat("done", rows, 4, 2, by, teams)).toBe("Lost");
  });

  it("calls equal team scores a draw", () => {
    const rows = [{ score: 0.5 }, { score: 0.5 }, { score: 0.5 }, { score: 0.5 }];
    expect(describeSeat("done", rows, 4, 0, by, teams)).toBe("Drew");
  });

  it("tells the seat at fault it forfeited, and the others that it did not count", () => {
    const rows: Row[] = [{}, {}, {}, { forfeit: true }];
    expect(describeSeat("done", rows, 4, 3, by, teams)).toBe("Forfeited");
    expect(describeSeat("done", rows, 4, 2, by, teams)).toBe("Not counted");
    expect(describeSeat("done", rows, 4, 0, by, teams)).toBe("Not counted");
  });
});

describe("unratedNote", () => {
  it("tells an entry whose own run failed that it is out, not waiting", () => {
    expect(unratedNote(true, "error")).toMatchObject({ id: "arena/rejected", tone: "warning" });
  });

  it("tells an entry still running, or one that passed, that it is waiting", () => {
    expect(unratedNote(true, "running")).toMatchObject({ id: "arena/waiting" });
    expect(unratedNote(true, "done")).toMatchObject({ id: "arena/waiting" });
    expect(unratedNote(true, undefined)).toMatchObject({ id: "arena/waiting" });
  });

  it("never blames a run on a track that does not ask for one", () => {
    expect(unratedNote(false, "error")).toMatchObject({ id: "arena/waiting" });
  });
});

describe("downloads with a retention date", () => {
  const file = (name: string) => ({ key: `job/j/${name}`, name });

  it("says how long the files are kept for", () => {
    const kept = [
      { file: file("a"), expires: "2026-12-08T03:00:00.000Z" },
      { file: file("b"), expires: "2026-12-09T03:00:00.000Z" },
    ];
    expect(downloads(kept)).toBe("[a](/api/files/job/j/a) [b](/api/files/job/j/b) until 8 Dec");
  });

  it("says when they went, in place of links to nothing", () => {
    const kept = [
      { file: file("a"), expires: "2026-12-08T03:00:00.000Z", deleted: "2026-12-08T04:00:00.000Z" },
    ];
    expect(downloads(kept)).toBe("Deleted 8 Dec");
  });
});
