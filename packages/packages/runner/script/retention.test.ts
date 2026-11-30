import { describe, expect, it } from "bun:test";
import { createSweepClock, expire, expiryOf, type Artifact } from "./retention";

const NOW = Date.parse("2026-12-01T00:00:00Z");

const artifact = (key: string, over: Partial<Artifact> = {}): Artifact => ({
  case: 0,
  path: "/tmp/replay",
  file: { key } as Artifact["file"],
  ...over,
});

describe("expiryOf", () => {
  it("is that many days on", () => {
    expect(expiryOf(NOW, 7)).toBe("2026-12-08T00:00:00.000Z");
  });

  it("is nothing when files are kept for good", () => {
    expect(expiryOf(NOW, undefined)).toBeUndefined();
    expect(expiryOf(NOW, 0)).toBeUndefined();
  });
});

describe("expire", () => {
  it("marks a file past its date and names its key", () => {
    const stored = [artifact("old", { expires: "2026-11-30T00:00:00.000Z" })];
    const { due, next } = expire(stored, NOW);
    expect(due).toEqual(["old"]);
    expect(next[0]).toMatchObject({ deleted: "2026-12-01T00:00:00.000Z" });
  });

  it("leaves a file that has time left, or no date at all", () => {
    const stored = [artifact("new", { expires: "2026-12-02T00:00:00.000Z" }), artifact("kept")];
    expect(expire(stored, NOW)).toEqual({ due: [], next: stored });
  });

  it("does not delete the same file twice", () => {
    const stored = [
      artifact("gone", {
        expires: "2026-11-01T00:00:00.000Z",
        deleted: "2026-11-02T00:00:00.000Z",
      }),
    ];
    expect(expire(stored, NOW).due).toEqual([]);
  });

  it("reads anything that is not a list as nothing kept", () => {
    expect(expire(undefined, NOW)).toEqual({ due: [], next: [] });
    expect(expire("nonsense", NOW)).toEqual({ due: [], next: [] });
  });
});

describe("createSweepClock", () => {
  it("says yes the first time and then not again until the interval has passed", () => {
    const due = createSweepClock(1000);
    expect(due(5000)).toBe(true);
    expect(due(5500)).toBe(false);
    expect(due(6000)).toBe(true);
  });
});
