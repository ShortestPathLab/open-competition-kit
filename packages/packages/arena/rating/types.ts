/**
 * What every rating system is given, and what it gives back.
 *
 * A system sees games and nothing else: no entries, no competitors, no clock.
 * Whether a unit is an entry or everything one competitor has submitted is
 * decided before it gets here, which is what lets the same four systems serve
 * both.
 */

/** One rated match. */
export type Game = {
  /** Who was in each seat. */
  units: readonly string[];
  /** Each seat's place, 0 for the best. Equal places are a draw between them. */
  places: readonly number[];
};

export type Rating = {
  /** The estimate of strength. */
  rating: number;
  /** How unsure the system is, for the systems that say. */
  deviation?: number;
  /**
   * A figure the unit is very probably at least as good as. Equal to `rating`
   * where there is no deviation to subtract. What a ladder should rank on if it
   * does not want one lucky game to put a newcomer on top.
   */
  conservative: number;
  games: number;
  wins: number;
  losses: number;
  draws: number;
};

export type RateOptions = {
  /** The system's own settings. Unknown keys are ignored. */
  params?: Readonly<Record<string, number>>;
  /**
   * The unit a new one starts from, if any: the same competitor's previous
   * entry. Asked the first time a unit plays. The new unit takes the old one's
   * rating as it stands at that moment and none of its certainty, since new
   * code may be better or worse than what came before.
   */
  inherit?: (unit: string) => string | undefined;
};

export type System = (games: readonly Game[], options?: RateOptions) => Map<string, Rating>;

/**
 * How one seat did against the rest: won outright, lost, or shared its place.
 *
 * With two seats this is the obvious thing. With more, a win is first place
 * alone, a draw is a place shared with anybody, and everything else is a loss,
 * which is the reading a ladder's win column is taken to have.
 */
export const tally = (places: readonly number[], seat: number): "win" | "loss" | "draw" => {
  const mine = places[seat]!;
  if (places.some((place, other) => other !== seat && place === mine)) return "draw";
  return mine === 0 ? "win" : "loss";
};

/** Counts every system keeps the same way, so they are kept in one place. */
export const createCounts = () => {
  const counts = new Map<string, { games: number; wins: number; losses: number; draws: number }>();
  const of = (unit: string) => {
    let entry = counts.get(unit);
    if (!entry) counts.set(unit, (entry = { games: 0, wins: 0, losses: 0, draws: 0 }));
    return entry;
  };
  return {
    of,
    add: (game: Game) => {
      game.units.forEach((unit, seat) => {
        const entry = of(unit);
        entry.games++;
        const result = tally(game.places, seat);
        if (result === "win") entry.wins++;
        else if (result === "loss") entry.losses++;
        else entry.draws++;
      });
    },
  };
};

/** The score one seat took off another: 1 for beating it, 0.5 for sharing a place. */
export const scoreAgainst = (mine: number, theirs: number) =>
  mine < theirs ? 1 : mine === theirs ? 0.5 : 0;
