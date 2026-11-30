import { createCounts, sidesOf, stepsOf, type System } from "./types";

/**
 * The Plackett-Luce model from Weng and Lin's "A Bayesian Approximation Method
 * for Online Ranking", which is the default model of the OpenSkill libraries
 * and where this system gets its name.
 *
 * The one system here that takes any number of sides. A match is a ranking of
 * everybody in it, and each side is moved by how it did against all the others
 * at once, so a four-player game is one update and not six. A side is one seat
 * or a team, and a team is rated as the sum of its members.
 *
 * Written out here and not taken from a library because it is forty lines, the
 * paper gives it exactly, and a ladder's arithmetic is worth being able to read
 * in the package that publishes the ladder. The test pins it to the figures the
 * reference implementation gives for a two-player game.
 *
 * Settings: `mu` (25), `sigma` (mu / 3), `beta` (sigma / 2), which is how much
 * of a result is put down to the day and not the player, and `epsilon`
 * (0.0001), the floor that stops a deviation reaching zero.
 */
export const openskill: System = (games, { params = {}, inherit } = {}) => {
  const mu0 = params.mu ?? 25;
  const sigma0 = params.sigma ?? mu0 / 3;
  const beta = params.beta ?? sigma0 / 2;
  const epsilon = params.epsilon ?? 0.0001;

  const ratings = new Map<string, { mu: number; sigma: number }>();
  const counts = createCounts();

  const of = (unit: string) => {
    const known = ratings.get(unit);
    if (known) return known;
    const from = inherit?.(unit);
    const before = from !== undefined ? ratings.get(from) : undefined;
    const start = { mu: before?.mu ?? mu0, sigma: sigma0 };
    ratings.set(unit, start);
    return start;
  };

  for (const game of games) {
    // Read every seat before anything moves, so the steps of one game all
    // start from the same ratings.
    const before = game.units.map((unit) => of(unit));
    const sides = sidesOf(game);

    for (const step of stepsOf(game)) {
      // A side is rated as the sum of its members, each of whom then takes a
      // share of the side's update in proportion to their own uncertainty.
      const teams = sides.map((seats) => ({
        seats,
        place: step.places[seats[0]!]!,
        mu: seats.reduce((sum, seat) => sum + before[seat]!.mu, 0),
        variance: seats.reduce((sum, seat) => sum + before[seat]!.sigma ** 2, 0),
      }));

      const c = Math.sqrt(teams.reduce((sum, team) => sum + team.variance + beta ** 2, 0));
      const strength = teams.map((team) => Math.exp(team.mu / c));

      // For each side q: the strength of every side that placed no better than
      // q, and how many sides share q's place.
      const atOrBelow = teams.map((q) =>
        teams.reduce((sum, team, i) => (team.place >= q.place ? sum + strength[i]! : sum), 0),
      );
      const sharing = teams.map((q) => teams.filter((team) => team.place === q.place).length);

      teams.forEach((team, i) => {
        let omega = 0;
        let delta = 0;
        teams.forEach((q, j) => {
          if (q.place > team.place) return;
          const share = strength[i]! / atOrBelow[j]!;
          omega += (i === j ? 1 - share : -share) / sharing[j]!;
          delta += (share * (1 - share)) / sharing[j]!;
        });
        omega *= team.variance / c;
        delta *= (team.variance / c ** 2) * (Math.sqrt(team.variance) / c);

        for (const seat of team.seats) {
          if (!step.move.includes(seat)) continue;
          const mine = before[seat]!;
          const part = mine.sigma ** 2 / team.variance;
          ratings.set(game.units[seat]!, {
            mu: mine.mu + part * omega,
            sigma: mine.sigma * Math.sqrt(Math.max(1 - part * delta, epsilon)),
          });
        }
      });
    }
    counts.add(game);
  }

  return new Map(
    [...ratings].map(([unit, { mu, sigma }]) => [
      unit,
      { rating: mu, deviation: sigma, conservative: mu - 3 * sigma, ...counts.of(unit) },
    ]),
  );
};
