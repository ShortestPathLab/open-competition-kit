import { createCounts, scoreAgainst, sidesOf, stepsOf, type System } from "./types";

/**
 * Elo, for two sides.
 *
 * The one everybody has heard of, which is its main virtue here. It has no
 * notion of how sure it is: a newcomer with one lucky win outranks a veteran,
 * and nothing in the number says which of them to believe. A ladder that needs
 * a "provisional" state should use a system with a deviation.
 *
 * A side is one seat, or a team. A team is rated at the mean of its members,
 * and every member moves by the same amount.
 *
 * Settings: `k` (32), the most one game can move a rating, `initial` (1500),
 * and `round` (0). Set `round` to 1 to move ratings by whole numbers.
 */
export const elo: System = (games, { params = {}, inherit } = {}) => {
  const k = params.k ?? 32;
  const initial = params.initial ?? 1500;
  const whole = Boolean(params.round);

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

  const mean = (seats: readonly number[], game: { units: readonly string[] }) =>
    seats.reduce((sum, seat) => sum + of(game.units[seat]!), 0) / seats.length;

  for (const game of games) {
    const [a, b] = sidesOf(game) as [number[], number[]];
    // Worked out once, so that two seats at fault in one game are each rated
    // from where everybody stood before it.
    const expected = 1 / (1 + 10 ** ((mean(b, game) - mean(a, game)) / 400));
    for (const step of stepsOf(game)) {
      const scored = scoreAgainst(step.places[a[0]!]!, step.places[b[0]!]!);
      const change = k * (scored - expected);
      const delta = whole ? Math.round(change) : change;
      for (const seat of step.move) {
        const unit = game.units[seat]!;
        ratings.set(unit, of(unit) + (a.includes(seat) ? delta : -delta));
      }
    }
    counts.add(game);
  }

  return new Map(
    [...ratings].map(([unit, rating]) => [
      unit,
      { rating, conservative: rating, ...counts.of(unit) },
    ]),
  );
};
