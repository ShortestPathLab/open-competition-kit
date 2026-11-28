import { createCounts, scoreAgainst, type System } from "./types";

/**
 * Elo, for two seats.
 *
 * The one everybody has heard of, which is its main virtue here. It has no
 * notion of how sure it is: a newcomer with one lucky win outranks a veteran,
 * and nothing in the number says which of them to believe. A ladder that needs
 * a "provisional" state should use a system with a deviation.
 *
 * Settings: `k` (32), the most one game can move a rating, and `initial`
 * (1500).
 */
export const elo: System = (games, { params = {}, inherit } = {}) => {
  const k = params.k ?? 32;
  const initial = params.initial ?? 1500;

  const ratings = new Map<string, number>();
  const counts = createCounts();

  const of = (unit: string) => {
    const known = ratings.get(unit);
    if (known !== undefined) return known;
    const from = inherit?.(unit);
    const start = (from !== undefined ? ratings.get(from) : undefined) ?? initial;
    ratings.set(unit, start);
    return start;
  };

  for (const game of games) {
    const [a, b] = game.units as [string, string];
    const [ra, rb] = [of(a), of(b)];
    const expected = 1 / (1 + 10 ** ((rb - ra) / 400));
    const scored = scoreAgainst(game.places[0]!, game.places[1]!);
    ratings.set(a, ra + k * (scored - expected));
    ratings.set(b, rb + k * (expected - scored));
    counts.add(game);
  }

  return new Map(
    [...ratings].map(([unit, rating]) => [
      unit,
      { rating, conservative: rating, ...counts.of(unit) },
    ]),
  );
};
