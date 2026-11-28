import { createCounts, scoreAgainst, type System } from "./types";

/** The constant that converts between Glicko's scale and Glicko-2's. */
const SCALE = 173.7178;
const CONVERGENCE = 1e-6;

export type Glicko = { rating: number; deviation: number; volatility: number };

/**
 * One rating period for one player, as Glickman's paper sets it out.
 *
 * Takes the player and everyone they met in the period, each with the score
 * taken off them, and answers the player's new figures. Written against the
 * steps in "Example of the Glicko-2 system" and tested against the worked
 * example at the end of it, because the volatility iteration is easy to get
 * subtly wrong in a way that still produces plausible numbers.
 */
export const period = (
  player: Glicko,
  results: readonly { opponent: Glicko; score: number }[],
  tau: number,
): Glicko => {
  const mu = (player.rating - 1500) / SCALE;
  const phi = player.deviation / SCALE;
  const sigma = player.volatility;

  const g = (deviation: number) => 1 / Math.sqrt(1 + (3 * deviation ** 2) / Math.PI ** 2);
  const expect = (theirs: number, theirDeviation: number) =>
    1 / (1 + Math.exp(-g(theirDeviation) * (mu - theirs)));

  let inverseV = 0;
  let improvement = 0;
  for (const { opponent, score } of results) {
    const theirs = (opponent.rating - 1500) / SCALE;
    const theirDeviation = opponent.deviation / SCALE;
    const weight = g(theirDeviation);
    const expected = expect(theirs, theirDeviation);
    inverseV += weight ** 2 * expected * (1 - expected);
    improvement += weight * (score - expected);
  }

  const v = 1 / inverseV;
  const delta = v * improvement;

  // The new volatility, by the Illinois method the paper gives.
  const a = Math.log(sigma ** 2);
  const f = (x: number) =>
    (Math.exp(x) * (delta ** 2 - phi ** 2 - v - Math.exp(x))) /
      (2 * (phi ** 2 + v + Math.exp(x)) ** 2) -
    (x - a) / tau ** 2;

  let low = a;
  let high: number;
  if (delta ** 2 > phi ** 2 + v) {
    high = Math.log(delta ** 2 - phi ** 2 - v);
  } else {
    let step = 1;
    while (f(a - step * tau) < 0) step++;
    high = a - step * tau;
  }

  let fLow = f(low);
  let fHigh = f(high);
  while (Math.abs(high - low) > CONVERGENCE) {
    const next = low + ((low - high) * fLow) / (fHigh - fLow);
    const fNext = f(next);
    if (fNext * fHigh <= 0) {
      low = high;
      fLow = fHigh;
    } else {
      fLow /= 2;
    }
    high = next;
    fHigh = fNext;
  }

  const volatility = Math.exp(low / 2);
  const widened = Math.sqrt(phi ** 2 + volatility ** 2);
  const deviation = 1 / Math.sqrt(1 / widened ** 2 + 1 / v);
  const rating = mu + deviation ** 2 * improvement;

  return { rating: rating * SCALE + 1500, deviation: deviation * SCALE, volatility };
};

/**
 * Glicko-2, for two seats, with every game a rating period of its own.
 *
 * The paper has players meet several opponents per period and updates them all
 * at the end. There is no period here that means anything: matches finish one
 * at a time for as long as the track runs. Updating after each game is how the
 * system is used on the ladders people know it from, and both seats are updated
 * from the figures they sat down with.
 *
 * The deviation is why this is the default. It starts wide and narrows with
 * games, so "has not played enough to be believed" is a number the system
 * already keeps and not a second rule bolted on beside it.
 *
 * Settings: `initial` (1500), `deviation` (350), `volatility` (0.06) and `tau`
 * (0.5), which holds back how fast volatility changes.
 */
export const glicko2: System = (games, { params = {}, inherit } = {}) => {
  const fresh: Glicko = {
    rating: params.initial ?? 1500,
    deviation: params.deviation ?? 350,
    volatility: params.volatility ?? 0.06,
  };
  const tau = params.tau ?? 0.5;

  const ratings = new Map<string, Glicko>();
  const counts = createCounts();

  const of = (unit: string) => {
    const known = ratings.get(unit);
    if (known) return known;
    const from = inherit?.(unit);
    const before = from !== undefined ? ratings.get(from) : undefined;
    // The old rating and none of its certainty.
    const start = before ? { ...fresh, rating: before.rating } : fresh;
    ratings.set(unit, start);
    return start;
  };

  for (const game of games) {
    const [a, b] = game.units as [string, string];
    const [before, opponent] = [of(a), of(b)];
    const scored = scoreAgainst(game.places[0]!, game.places[1]!);
    ratings.set(a, period(before, [{ opponent, score: scored }], tau));
    ratings.set(b, period(opponent, [{ opponent: before, score: 1 - scored }], tau));
    counts.add(game);
  }

  return new Map(
    [...ratings].map(([unit, { rating, deviation }]) => [
      unit,
      { rating, deviation, conservative: rating - 2 * deviation, ...counts.of(unit) },
    ]),
  );
};
