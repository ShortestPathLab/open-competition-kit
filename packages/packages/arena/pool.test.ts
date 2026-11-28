import { describe, expect, it } from "bun:test";
import { defaults } from "./config";
import { rate } from "./ladder";
import { poolOf, suspendedIn } from "./pool";
import { entry, voided, won } from "./testing";
import type { Match } from "./types";

const ids = (entries: { id: string }[]) => entries.map((e) => e.id).toSorted();
const none = new Set<string>();

describe("poolOf", () => {
  const v1 = entry("ann-1", { entrant: "ann", createdAt: 1 });
  const v2 = entry("ann-2", { entrant: "ann", createdAt: 2 });
  const v3 = entry("ann-3", { entrant: "ann", createdAt: 3 });
  const bob = entry("bob-1", { entrant: "bob", createdAt: 1 });

  it("keeps each competitor's newest entry by default", () => {
    expect(ids(poolOf([v1, v2, v3, bob], defaults(), none))).toEqual(["ann-3", "bob-1"]);
  });

  it("keeps the newest few with keep: newest", () => {
    const arena = defaults({ pool: { keep: "newest", count: 2 } });
    expect(ids(poolOf([v1, v2, v3, bob], arena, none))).toEqual(["ann-2", "ann-3", "bob-1"]);
  });

  it("keeps everything with keep: all", () => {
    const arena = defaults({ pool: { keep: "all" } });
    expect(ids(poolOf([v1, v2, v3, bob], arena, none))).toEqual([
      "ann-1",
      "ann-2",
      "ann-3",
      "bob-1",
    ]);
  });

  it("does not let an entry that failed to qualify push the working one out", () => {
    const broken = { ...v3, qualified: false };
    expect(ids(poolOf([v1, v2, broken], defaults(), none))).toEqual(["ann-2"]);
  });

  it("leaves a suspended entry out without bringing the one before it back", () => {
    // It still holds the place. The competitor has to submit again.
    expect(ids(poolOf([v1, v2, v3, bob], defaults(), new Set(["ann-3"])))).toEqual(["bob-1"]);
  });

  it("includes house bots as configured now, and never suspends one", () => {
    const current = entry("house-b2", { entrant: "house:b", house: true });
    const old = entry("house-b1", { entrant: "house:b", house: true, qualified: false });
    expect(ids(poolOf([current, old, bob], defaults(), new Set(["house-b2"])))).toEqual([
      "bob-1",
      "house-b2",
    ]);
  });
});

describe("suspendedIn", () => {
  const arena = defaults();
  const outcomesOf = (matches: Match[]) =>
    rate([entry("a"), entry("b"), entry("c")], matches, arena).outcomes;
  const suspended = (matches: Match[], maxVoids = 3) =>
    [...suspendedIn(matches, outcomesOf(matches), maxVoids)].toSorted();

  it("suspends an entry once it has voided enough matches in a row", () => {
    const matches = [voided("a", "b", 1), voided("a", "c", 2), voided("a", "b", 3)];
    expect(suspended(matches)).toEqual(["a"]);
  });

  it("does not suspend on fewer", () => {
    expect(suspended([voided("a", "b", 1), voided("a", "c", 2)])).toEqual([]);
  });

  it("clears the count with one rated match", () => {
    // The occasional void is the machine's fault and happens to everybody.
    const matches = [
      voided("a", "b", 1),
      voided("a", "c", 2),
      won("a", "b", 3),
      voided("a", "c", 4),
    ];
    expect(suspended(matches)).toEqual([]);
  });

  it("counts by when matches were made, whatever order they are listed in", () => {
    const matches = [
      voided("a", "b", 3),
      won("a", "c", 2),
      voided("a", "b", 1),
      voided("a", "c", 4),
    ];
    expect(suspended(matches)).toEqual([]);
  });

  it("ignores matches that have not ended or never ran", () => {
    const pending = { ...voided("a", "b", 3), status: "pending" };
    const cancelled = { ...voided("a", "b", 4), status: "cancelled" };
    expect(suspended([voided("a", "b", 1), voided("a", "b", 2), pending, cancelled])).toEqual([]);
  });

  it("charges a match the referee failed the same as one with no scores", () => {
    const failed = (at: number) => ({ ...voided("a", "b", at), status: "error", rows: undefined });
    expect(suspended([failed(1), failed(2), failed(3)])).toEqual(["a", "b"]);
  });
});
