import { describe, expect, it } from "bun:test";
import { outcomeOf } from "./result";
import type { Match, Row } from "./types";

const by = { field: "score", order: "desc" } as const;

const match = (status: string, rows?: Row[], seats = ["a", "b"]): Match => ({
  id: "m",
  createdAt: 0,
  status,
  seats,
  rows,
});

describe("outcomeOf", () => {
  it("places the higher score first", () => {
    expect(outcomeOf(match("done", [{ score: 0 }, { score: 1 }]), by)).toEqual({
      kind: "rated",
      places: [1, 0],
    });
  });

  it("places the lower score first when the order says so", () => {
    const out = outcomeOf(match("done", [{ score: 3 }, { score: 9 }]), { ...by, order: "asc" });
    expect(out).toEqual({ kind: "rated", places: [0, 1] });
  });

  it("calls equal scores a draw", () => {
    expect(outcomeOf(match("done", [{ score: 0.5 }, { score: 0.5 }]), by)).toEqual({
      kind: "rated",
      places: [0, 0],
    });
  });

  it("shares a place between tied seats and skips the next one", () => {
    const rows = [{ score: 5 }, { score: 9 }, { score: 5 }, { score: 1 }];
    const out = outcomeOf(match("done", rows, ["a", "b", "c", "d"]), by);
    expect(out).toEqual({ kind: "rated", places: [1, 0, 1, 3] });
  });

  it("voids a match where every seat came back empty, and does not call it a draw", () => {
    // What a killed run looks like. A draw here would pay a losing bot to hang.
    expect(outcomeOf(match("done", [{}, {}]), by)).toEqual({ kind: "void" });
  });

  it("voids a match where any one seat has no score", () => {
    expect(outcomeOf(match("done", [{ score: 1 }, {}]), by)).toEqual({ kind: "void" });
    expect(outcomeOf(match("done", [{ score: 1 }, { score: null }]), by)).toEqual({ kind: "void" });
    expect(outcomeOf(match("done", [{ score: 1 }, { score: "0" }]), by)).toEqual({ kind: "void" });
  });

  it("voids a match with the wrong number of rows, or none", () => {
    expect(outcomeOf(match("done", [{ score: 1 }]), by)).toEqual({ kind: "void" });
    expect(outcomeOf(match("done"), by)).toEqual({ kind: "void" });
  });

  it("voids a match the referee or the machine failed", () => {
    expect(outcomeOf(match("error"), by)).toEqual({ kind: "void" });
    expect(outcomeOf(match("skipped"), by)).toEqual({ kind: "void" });
  });

  it("leaves a match that has not ended open, and a cancelled one out of it", () => {
    expect(outcomeOf(match("pending"), by)).toEqual({ kind: "open" });
    expect(outcomeOf(match("running"), by)).toEqual({ kind: "open" });
    expect(outcomeOf(match("cancelled"), by)).toEqual({ kind: "cancelled" });
  });
});

describe("outcomeOf with teams", () => {
  const four = ["a", "b", "c", "d"];
  const teams = { teamSize: 2 };

  it("gives teammates their team's place", () => {
    const rows = [{ score: 1 }, { score: 1 }, { score: 0 }, { score: 0 }];
    expect(outcomeOf(match("done", rows, four), by, teams)).toEqual({
      kind: "rated",
      places: [0, 0, 1, 1],
      teams: [0, 0, 1, 1],
    });
  });

  it("takes a team's score as the mean of its seats", () => {
    const rows = [{ score: 3 }, { score: 0 }, { score: 1 }, { score: 1 }];
    const out = outcomeOf(match("done", rows, four), by, teams);
    expect(out).toMatchObject({ places: [0, 0, 1, 1] });
  });

  it("is still void when a seat has no score", () => {
    const rows: Row[] = [{ score: 1 }, {}, { score: 0 }, { score: 0 }];
    expect(outcomeOf(match("done", rows, four), by, teams)).toEqual({ kind: "void" });
  });
});

describe("outcomeOf with a forfeit", () => {
  const four = ["a", "b", "c", "d"];

  it("names the seat at fault and needs no scores", () => {
    const rows: Row[] = [{}, {}, {}, { forfeit: true }];
    expect(outcomeOf(match("done", rows, four), by, { teamSize: 2, soloForfeit: true })).toEqual({
      kind: "rated",
      places: [0, 0, 1, 1],
      teams: [0, 0, 1, 1],
      forfeit: [3],
    });
  });

  it("is an ordinary loss where the system cannot rate one seat alone", () => {
    const rows: Row[] = [{ forfeit: true }, {}];
    expect(outcomeOf(match("done", rows), by)).toEqual({ kind: "rated", places: [1, 0] });
  });

  it("reads the field the track names", () => {
    const rows: Row[] = [{ crashed: true }, { score: 1 }];
    const out = outcomeOf(
      match("done", rows),
      { ...by, forfeit: "crashed" },
      { soloForfeit: true },
    );
    expect(out).toMatchObject({ forfeit: [0] });
  });

  it("puts nobody ahead when every side had a seat at fault", () => {
    const rows = [{ forfeit: true }, { forfeit: true }];
    const out = outcomeOf(match("done", rows), by, { soloForfeit: true });
    expect(out).toEqual({ kind: "rated", places: [0, 0], forfeit: [0, 1] });
  });
});
