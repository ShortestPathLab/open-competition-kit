/**
 * The plain data the arena reasons about.
 *
 * Everything that decides anything here (who is in the pool, who plays whom,
 * what a result is worth) is a function of these and nothing else. The hooks
 * load them from the kit and write the answers back, and no decision is made
 * anywhere a test cannot reach without a database.
 */

/** A scalar a runner may put in a result row. */
export type Scalar = string | number | boolean | null;
export type Row = Record<string, Scalar>;

/** A submission on a track that runs the arena. */
export type Entry = {
  /** The submission's id. */
  id: string;
  /** Whoever the entry belongs to. See `entrant.ts`. */
  entrant: string;
  /** When it was submitted, in milliseconds. */
  createdAt: number;
  /** Supplied by the organiser. */
  house: boolean;
  /**
   * Whether it may be matched at all, before the pool rule has its say: its own
   * job finished, or the track does not ask for one. For a house bot, whether
   * this is the version the config describes now.
   */
  qualified: boolean;
};

/** A match, as much of it as exists yet. */
export type Match = {
  /** The job's id. */
  id: string;
  createdAt: number;
  /** The job's status, as the kit spells it. */
  status: string;
  /** Entry ids, in seat order. */
  seats: readonly string[];
  /** What the referee answered, one row per seat. Absent until the job is done. */
  rows?: readonly Row[];
};

/**
 * What a match came to.
 *
 * `rated` carries a place per seat, 0 for the best, with equal places for
 * seats the referee could not separate. On a track with teams, `teams` says
 * which team each seat was on, and teammates share a place. `forfeit` lists
 * the seats the referee held at fault: they are rated as having lost, and no
 * other seat is rated at all. `void` is a match that ended without a result
 * anybody can trust. `open` has not ended, and `cancelled` never ran.
 */
export type Outcome =
  | {
      kind: "rated";
      places: readonly number[];
      teams?: readonly number[];
      forfeit?: readonly number[];
    }
  | { kind: "void" }
  | { kind: "open" }
  | { kind: "cancelled" };

/** A random number in [0, 1), injected so a test can fix the sequence. */
export type Rng = () => number;
