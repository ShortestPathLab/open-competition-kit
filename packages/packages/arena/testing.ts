/** Helpers shared by this package's tests. Not part of what it exports. */
import type { Entry, Match, Rng, Row } from "./types";

/** A small seeded generator (mulberry32), so a test's randomness is the same every run. */
export const seeded = (seed: number): Rng => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const entry = (id: string, over: Partial<Entry> = {}): Entry => ({
  id,
  entrant: id,
  createdAt: 0,
  house: false,
  qualified: true,
  ...over,
});

let made = 0;

export const match = (
  seats: string[],
  status: string,
  rows?: Row[],
  createdAt?: number,
): Match => ({
  id: `m${made++}`,
  createdAt: createdAt ?? made,
  status,
  seats,
  rows,
});

/** A finished match the first seat won. */
export const won = (winner: string, loser: string, createdAt?: number) =>
  match([winner, loser], "done", [{ score: 1 }, { score: 0 }], createdAt);

/** A match that ended with no result for anybody. */
export const voided = (a: string, b: string, createdAt?: number) =>
  match([a, b], "done", [{}, {}], createdAt);
