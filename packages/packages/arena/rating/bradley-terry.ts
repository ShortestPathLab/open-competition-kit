import { createCounts, scoreAgainst, type System } from "./types";

const ITERATIONS = 500;
const TOLERANCE = 1e-10;

/**
 * Bradley-Terry, for two seats: one fit over every game at once.
 *
 * The other three systems read games in order and move a rating after each.
 * That suits players who change. A submitted program does not change between
 * games, so the order they happened to be played in carries no information,
 * and a system that lets it move the answer is adding noise. This one has no
 * order. It finds the single set of strengths that makes the results seen most
 * likely, and gives the same answer however the games are shuffled.
 *
 * That is why it suits a final ranking, and why `inherit` means nothing to it:
 * every unit is fitted from its own games alone.
 *
 * Each unit also plays a little against an imaginary opponent of average
 * strength, drawing. Without that, an unbeaten unit's strength has no upper
 * limit and a winless one's has no lower, and the fit runs off to infinity
 * trying to reach them. The imaginary games hold both to a finite figure, and
 * are swamped by real ones as soon as a unit has played a few.
 *
 * Fitted by the minorise-maximise iteration (Hunter, 2004), which only ever
 * improves the likelihood and needs no step size.
 *
 * Settings: `prior` (1), how many imaginary games each unit plays, and
 * `initial` (1500), the rating of average strength. Ratings are on Elo's scale:
 * 400 points is ten to one.
 */
export const bradleyTerry: System = (games, { params = {} } = {}) => {
  const prior = Math.max(params.prior ?? 1, 0.01);
  const initial = params.initial ?? 1500;

  const counts = createCounts();
  const wins = new Map<string, number>();
  const met = new Map<string, Map<string, number>>();

  const meet = (a: string, b: string) => {
    let row = met.get(a);
    if (!row) met.set(a, (row = new Map()));
    row.set(b, (row.get(b) ?? 0) + 1);
  };

  for (const game of games) {
    const [a, b] = game.units as [string, string];
    const scored = scoreAgainst(game.places[0]!, game.places[1]!);
    wins.set(a, (wins.get(a) ?? 0) + scored);
    wins.set(b, (wins.get(b) ?? 0) + 1 - scored);
    meet(a, b);
    meet(b, a);
    counts.add(game);
  }

  const units = [...met.keys()];
  let strength = new Map(units.map((unit) => [unit, 1]));

  for (let round = 0; round < ITERATIONS; round++) {
    let moved = 0;
    const next = new Map<string, number>();
    for (const unit of units) {
      const mine = strength.get(unit)!;
      // The imaginary opponent has strength 1 and is never refitted, which is
      // also what fixes the scale: nothing else here says where zero is.
      let exposure = prior / (mine + 1);
      for (const [other, times] of met.get(unit)!) {
        exposure += times / (mine + strength.get(other)!);
      }
      const fitted = ((wins.get(unit) ?? 0) + prior / 2) / exposure;
      moved = Math.max(moved, Math.abs(fitted - mine) / mine);
      next.set(unit, fitted);
    }
    strength = next;
    if (moved < TOLERANCE) break;
  }

  return new Map(
    units.map((unit) => {
      const rating = initial + 400 * Math.log10(strength.get(unit)!);
      return [unit, { rating, conservative: rating, ...counts.of(unit) }];
    }),
  );
};
