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
  /** Which team each seat was on. Absent when every seat plays for itself. */
  teams?: readonly number[];
  /**
   * Seats held at fault. Only these are rated, each as having lost, and only
   * these have the game counted. Every other seat is left as it was.
   */
  forfeit?: readonly number[];
};

/** The seats of a game grouped into sides: its teams, or each seat alone. */
export const sidesOf = (game: Pick<Game, "units" | "teams">): number[][] => {
  const sides = new Map<number, number[]>();
  game.units.forEach((_, seat) => {
    const side = game.teams?.[seat] ?? seat;
    const held = sides.get(side);
    if (held) held.push(seat);
    else sides.set(side, [seat]);
  });
  return [...sides.values()];
};

/**
 * A game as each rating system should apply it.
 *
 * An ordinary game is one step that moves every seat. A game with forfeits is
 * a step per seat at fault: that seat's side is placed last, everybody else
 * first, and only that seat is moved.
 */
export const stepsOf = (game: Game): { places: readonly number[]; move: readonly number[] }[] => {
  if (!game.forfeit?.length) {
    return [{ places: game.places, move: game.units.map((_, seat) => seat) }];
  }
  return game.forfeit.map((seat) => {
    const side = game.teams?.[seat] ?? seat;
    return {
      places: game.units.map((_, other) => ((game.teams?.[other] ?? other) === side ? 1 : 0)),
      move: [seat],
    };
  });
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
 * which is the reading a ladder's win column is taken to have. A place shared
 * with a teammate is not a draw: teammates always share one.
 */
export const tally = (
  places: readonly number[],
  seat: number,
  teams?: readonly number[],
): "win" | "loss" | "draw" => {
  const mine = places[seat]!;
  const rival = (other: number) => other !== seat && (!teams || teams[other] !== teams[seat]);
  if (places.some((place, other) => rival(other) && place === mine)) return "draw";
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
      if (game.forfeit?.length) {
        for (const seat of game.forfeit) {
          const entry = of(game.units[seat]!);
          entry.games++;
          entry.losses++;
        }
        return;
      }
      game.units.forEach((unit, seat) => {
        const entry = of(unit);
        entry.games++;
        const result = tally(game.places, seat, game.teams);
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
