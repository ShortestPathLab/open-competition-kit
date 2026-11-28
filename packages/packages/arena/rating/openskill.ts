import { createCounts, type System } from "./types";

/**
 * The Plackett-Luce model from Weng and Lin's "A Bayesian Approximation Method
 * for Online Ranking", which is the default model of the OpenSkill libraries
 * and where this system gets its name.
 *
 * The one system here that takes any number of seats. A match is a ranking of
 * everybody in it, and each seat is moved by how it did against all the others
 * at once, so a four-player game is one update and not six.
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
    const seats = game.units.map((unit, seat) => ({
      unit,
      place: game.places[seat]!,
      ...of(unit),
    }));

    const c = Math.sqrt(seats.reduce((sum, seat) => sum + seat.sigma ** 2 + beta ** 2, 0));
    const strength = seats.map((seat) => Math.exp(seat.mu / c));

    // For each seat q: the strength of everybody who placed no better than q,
    // and how many seats share q's place.
    const atOrBelow = seats.map((q) =>
      seats.reduce((sum, seat, i) => (seat.place >= q.place ? sum + strength[i]! : sum), 0),
    );
    const sharing = seats.map((q) => seats.filter((seat) => seat.place === q.place).length);

    const next = seats.map((seat, i) => {
      let omega = 0;
      let delta = 0;
      seats.forEach((q, j) => {
        if (q.place > seat.place) return;
        const share = strength[i]! / atOrBelow[j]!;
        omega += (i === j ? 1 - share : -share) / sharing[j]!;
        delta += (share * (1 - share)) / sharing[j]!;
      });
      const variance = seat.sigma ** 2;
      const gamma = seat.sigma / c;
      return {
        mu: seat.mu + (variance / c) * omega,
        sigma: seat.sigma * Math.sqrt(Math.max(1 - (variance / c ** 2) * delta * gamma, epsilon)),
      };
    });

    seats.forEach((seat, i) => ratings.set(seat.unit, next[i]!));
    counts.add(game);
  }

  return new Map(
    [...ratings].map(([unit, { mu, sigma }]) => [
      unit,
      { rating: mu, deviation: sigma, conservative: mu - 3 * sigma, ...counts.of(unit) },
    ]),
  );
};
