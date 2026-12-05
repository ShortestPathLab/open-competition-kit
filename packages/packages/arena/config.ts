/**
 * What an organiser writes to run the arena on a track, and to draw its ladder.
 *
 * Two blocks, both called `arena:`. The one on a track says how matches are
 * made and rated. The one on a leaderboard says which track's ladder to draw
 * and how to present it. They are separate because one track's ratings can be
 * drawn more than one way, and a board that only wants the top three has no
 * business restating how games are paired.
 */
import type { ConfigExtensions } from "@open-competition-kit/sdk";
import { z } from "zod";
import { TEAM_SYSTEMS, TWO_SIDES_ONLY, type SystemName } from "./rating";

/**
 * The config with `with:` taken back out of it.
 *
 * `propagateExtendable` stamps the installed package list onto every object it
 * walks, so by the time this block is read back at runtime there is a `with`
 * inside `house[].files`, where it would become a file called `with` in every
 * house bot, and inside `rating.params`, where it would be a setting no system
 * asked for. `runner-script` strips it for the same reason.
 */
const prune = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(prune);
  if (value === null || typeof value !== "object" || value instanceof Date) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== "with")
      .map(([key, entry]) => [key, prune(entry)]),
  );
};

/** An instant as an ISO string. A `Date` is accepted because js-yaml makes one of an unquoted timestamp. */
const timestamp = z.union([z.string(), z.date()]).transform((value, ctx) => {
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    ctx.addIssue({
      code: "custom",
      message: `Expected an ISO 8601 date-time, got ${JSON.stringify(value)}`,
    });
    return z.NEVER;
  }
  return parsed.toISOString();
});

const pool = z.object({
  /**
   * Which of a competitor's entries are matched.
   *
   * `latest` is the newest one that qualified, and is the default because it is
   * what keeps the cost of the track in step with the number of competitors
   * and not the number of submissions. `newest` keeps the last `count`. `all`
   * keeps every entry anybody ever made, each of which goes on costing games.
   */
  keep: z.enum(["latest", "newest", "all"]).default("latest"),
  /** With `keep: newest`, how many entries per competitor. */
  count: z.int().positive().optional(),
});

/** What an entry's own job is called on its page, with `qualify` on. */
const check = z.object({
  title: z.string().default("Qualifying run"),
  /**
   * One line under the title, so the job's score is not read as the entry's
   * standing.
   */
  description: z
    .string()
    .default(
      "A run to check that this entry starts and plays. An entry that passes it joins the pool for rated matches. Its score does not count towards its rating.",
    ),
});

const games = z.object({
  /** Rated games before an entry stops being provisional. */
  min: z.int().positive().default(50),
  /** Stop matching an entry once it has this many. Absent means never. */
  max: z.int().positive().optional(),
  /** Go on matching entries past `min`, up to `max`. */
  ongoing: z.boolean().default(false),
  /**
   * How many of an entry's matches may be waiting or running at once.
   *
   * Small on purpose. Matches are made a few at a time as earlier ones finish,
   * so each is paired on ratings that already include the last result, and one
   * entry cannot fill the queue with fifty games before anybody else gets one.
   */
  queueDepth: z.int().positive().default(2),
  /**
   * Void matches in a row before an entry is suspended.
   *
   * A void match rates nobody, so an entry that always voids would otherwise be
   * matched for ever, and a bot could hang on purpose to dodge a loss at no
   * cost. Suspended, it plays nothing until its competitor submits again.
   */
  maxVoids: z.int().positive().default(5),
  /** A ceiling on matches made across the whole track in any `windowMinutes`. */
  budget: z
    .object({ matches: z.int().positive(), windowMinutes: z.number().positive().default(60) })
    .optional(),
  /** No match is made after this instant. Results stand; the ladder stops moving. */
  until: timestamp.optional(),
});

const pairing = z.object({
  /** Pair an entry with opponents near its rating, or with anybody. */
  by: z.enum(["rating", "random"]).default("rating"),
  /**
   * With `by: rating`, how often to pick anybody at all instead.
   *
   * Never doing so lets the ladder split into groups that only play each other,
   * whose ratings then say nothing about how one group compares with the next.
   */
  explore: z.number().min(0).max(1).default(0.1),
  /** Whether two entries by the same competitor may meet. */
  sameCompetitor: z.boolean().default(false),
  /**
   * How many times the same two entries may meet. Set aside when an entry has
   * nobody else left to play, since a ceiling that stops an entry reaching
   * `games.min` in a small pool helps nobody.
   */
  maxRepeats: z.int().positive().default(5),
  /** Make each pairing twice with the seats swapped, for a game where the side matters. */
  mirror: z.boolean().default(false),
});

/**
 * Where each kind of job stands in the queue. Higher runs first, and ordinary
 * jobs are 0.
 *
 * The queue is strict, so these defaults are chosen to share it. Placement sits
 * at 0, level with every other competition's jobs, and the two are served in
 * the order they arrived. Ongoing matches sit below and use only what is idle.
 * Qualification sits above, because it is one short job somebody is waiting on.
 * Raising `placement` above 0 makes every other competition on the deployment
 * wait for as long as this track has placement games to play.
 */
const priority = z.object({
  qualification: z.int().default(10),
  placement: z.int().default(0),
  ongoing: z.int().default(-10),
});

const rating = z.object({
  system: z.enum(["elo", "glicko2", "openskill", "bradley-terry"]).default("glicko2"),
  /**
   * What a rating belongs to: one entry, or everything a competitor has
   * entered.
   *
   * `entry` is the usual choice. A new submission is new code and is rated on
   * its own games. `competitor` pools every entry's games into one rating,
   * which is simpler to explain and wrong whenever somebody's new version is
   * worse than their old one.
   */
  per: z.enum(["entry", "competitor"]).default("entry"),
  /** With `per: entry`, start a new entry from the rating its competitor's last one reached. */
  inherit: z.boolean().optional(),
  /** The system's own settings, e.g. `{ k: 32 }` for elo. */
  params: z.record(z.string(), z.number()).default({}),
});

const result = z.object({
  /** The field of each seat's row that decides the match. */
  field: z.string().min(1).default("score"),
  /** Whether more is better. Equal values are a draw. */
  order: z.enum(["asc", "desc"]).default("desc"),
  /**
   * The field a referee sets to `true` on a seat it holds at fault: one that
   * crashed, stalled or broke a rule. That seat is rated as having lost and
   * nobody else is rated, so one entry's crash costs nobody else anything.
   */
  forfeit: z.string().min(1).default("forfeit"),
  /**
   * The field holding a message for that seat's competitor alone, such as why
   * their entry crashed. A match's log is kept from competitors because it
   * holds every seat's output, and this is how a referee tells one of them
   * something anyway.
   */
  note: z.string().min(1).default("note"),
  /**
   * Fields of a competitor's own row to show beside each of their matches,
   * e.g. the points their team scored.
   */
  columns: z.array(z.object({ field: z.string().min(1), name: z.string().optional() })).default([]),
});

const teams = z.object({
  /**
   * Seats to a team. Seats are dealt to teams in order: with a size of 2,
   * positions 0 and 1 are one team and 2 and 3 the next.
   */
  size: z.int().min(2),
});

const house = z.object({
  /** Stable, and part of the bot's identity: changing it makes a new bot with no history. */
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "use lower-case letters, digits and hyphens"),
  name: z.string().optional(),
  /** The bot's files, keyed by the path each lands at, as a submission would supply them. */
  files: z.record(z.string(), z.string()),
});

const arenaShape = z
  .object({
    /** How many entries play in one match. */
    seats: z.int().min(2).default(2),
    /**
     * Play in teams. Absent, every seat plays for itself.
     *
     * Who is on a team is decided match by match, at random, from whoever was
     * paired. Teammates share a result, and a team system rates each member on
     * it: see `rating`.
     */
    teams: teams.optional(),
    /**
     * Whether an entry has to pass its own job before it is matched.
     *
     * On by default. The job every submission already gets is the place to find
     * out that a bot does not start, before it forfeits fifty games and drags
     * fifty opponents' ratings about on the way.
     */
    qualify: z.boolean().default(true),
    /**
     * What a list of submissions shows for an entry on this track: its
     * `rating`, or the `score` of its own job. With `qualify` on, that job is a
     * check set, whose score says little about how the entry plays.
     */
    figure: z.enum(["rating", "score"]).default("rating"),
    check: check.prefault({}),
    pool: pool.prefault({}),
    games: games.prefault({}),
    pairing: pairing.prefault({}),
    priority: priority.prefault({}),
    rating: rating.prefault({}),
    result: result.prefault({}),
    /** Entries the organiser supplies. They fill an empty pool and anchor the scale. */
    house: z.array(house).default([]),
  })
  .superRefine((arena, ctx) => {
    const refuse = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: "custom", path, message });

    const system = arena.rating.system as SystemName;
    const size = arena.teams?.size;
    if (size !== undefined && (arena.seats % size !== 0 || arena.seats / size < 2)) {
      refuse(
        ["teams", "size"],
        `${arena.seats} seats cannot be dealt into two or more teams of ${size}`,
      );
    }
    if (size !== undefined && !TEAM_SYSTEMS.includes(system)) {
      refuse(["rating", "system"], `${system} rates single seats. Use elo or openskill for teams.`);
    }
    const sides = size ? arena.seats / size : arena.seats;
    if (sides > 2 && TWO_SIDES_ONLY.includes(system)) {
      refuse(
        ["rating", "system"],
        `${system} rates two sides, and this track has ${Math.floor(sides)}. Use openskill.`,
      );
    }
    if (arena.pool.count !== undefined && arena.pool.keep !== "newest") {
      refuse(["pool", "count"], "count only means something with keep: newest");
    }
    if (arena.rating.inherit && arena.rating.per === "competitor") {
      refuse(
        ["rating", "inherit"],
        "a competitor's rating already spans every entry, so there is nothing to inherit",
      );
    }
    if (arena.pairing.sameCompetitor && arena.rating.per === "competitor") {
      refuse(
        ["pairing", "sameCompetitor"],
        "with per: competitor a competitor would be playing their own rating",
      );
    }
    if (arena.games.max !== undefined && arena.games.max < arena.games.min) {
      refuse(["games", "max"], "max must be at least min");
    }
    const ids = arena.house.map((bot) => bot.id);
    const repeated = ids.find((id, index) => ids.indexOf(id) !== index);
    if (repeated) refuse(["house"], `two house bots are called ${repeated}`);
  })
  // Whatever this returns has to be something it would accept. Core writes the
  // parsed block back over the one in the config, so the block is parsed again
  // every time it is read, and a default filled in here that the checks above
  // refuse would make a valid config invalid on its second reading.
  .transform((arena) => ({
    ...arena,
    rating: {
      ...arena.rating,
      // On unless said otherwise, where it can mean anything.
      inherit: arena.rating.inherit ?? arena.rating.per === "entry",
    },
  }));

export const arenaTrack = z.preprocess(prune, arenaShape);

export type ArenaTrack = z.infer<typeof arenaShape>;

/** Settings with every default applied, for tests and for a track that wrote `arena: {}`. */
export const defaults = (overrides: Record<string, unknown> = {}): ArenaTrack =>
  arenaTrack.parse(overrides);

export const arenaBoard = z.object({
  /** The track whose ladder this is. */
  track: z.string(),
  /**
   * With ratings per entry, which of a competitor's entries to show: their
   * best, their latest, or every one of them.
   */
  show: z.enum(["best", "latest", "all"]).default("best"),
  /** What to do with entries still in placement: show them, hide them, or list them last. */
  provisional: z.enum(["show", "hide", "last"]).default("last"),
  /** Whether house bots appear. */
  house: z.boolean().default(true),
  /**
   * What to rank on. `conservative` is the rating less a margin for doubt, which
   * stops one lucky game putting a newcomer on top.
   */
  rank: z.enum(["rating", "conservative"]).default("conservative"),
});

export type ArenaBoard = z.infer<typeof arenaBoard>;

export const config = {
  track: {
    schema: z.object({ arena: arenaTrack.optional() }),
    group: { id: "arena", label: "Head-to-head" },
    shape: [
      {
        id: "arena",
        label: "Arena",
        kind: "object",
        description:
          "Play this track's entries against each other and rate them. Covers how many seats a match has, which entries stay in the pool, how many games each entry plays, how opponents are chosen, and the rating system.",
      },
    ],
  },
  leaderboard: {
    schema: z.object({ arena: arenaBoard.optional() }),
    group: { id: "arena", label: "Head-to-head" },
    shape: [
      {
        id: "arena",
        label: "Ladder",
        kind: "object",
        description:
          "Draw a track's rating ladder on this board. Names the track, and says which entries to show and what to rank them on.",
      },
    ],
  },
} satisfies ConfigExtensions;
