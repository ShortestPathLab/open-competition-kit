import type { ArenaTrack } from "./config";
import type { Entry, Rng } from "./types";

/** How many of the nearest opponents a rating-based pick is drawn from. */
const NEAREST = 5;

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** How often each pair of entries has met, or is about to. */
export const createMeetings = () => {
  const met = new Map<string, number>();
  return {
    of: (a: string, b: string) => met.get(pairKey(a, b)) ?? 0,
    /** Record one match between everybody seated in it. */
    add: (seats: readonly string[]) => {
      for (let i = 0; i < seats.length; i++) {
        for (let j = i + 1; j < seats.length; j++) {
          const key = pairKey(seats[i]!, seats[j]!);
          met.set(key, (met.get(key) ?? 0) + 1);
        }
      }
    },
  };
};

export type PairingContext = {
  arena: Pick<ArenaTrack, "seats" | "pairing" | "games">;
  /** An entry's current rating, or nothing if it has not played. */
  ratingOf: (entry: Entry) => number | undefined;
  /** What an entry with no games is taken to be rated, so it can be placed among the others. */
  unrated: number;
  meetings: ReturnType<typeof createMeetings>;
  /** How many matches an entry has waiting or running. */
  active: (entry: string) => number;
  rng: Rng;
};

/**
 * Opponents for one entry: enough to fill the other seats, or nothing if the
 * pool cannot supply them.
 *
 * Three things rule a candidate out. It is the same competitor's (unless that
 * is allowed), it already has more matches waiting than it can get through, or
 * the two have met `maxRepeats` times already. The last is set aside when
 * keeping it would leave the entry with nobody to play, and `relaxed` says so:
 * in a pool of four, a ceiling of five meetings per pair stops everybody at
 * fifteen games, and an entry stuck short of its minimum for good is worse than
 * one that has played the same opponent a sixth time.
 *
 * Among those left, the pick is from the few nearest in rating, taking whoever
 * the entry has met least, so its games are spread over its neighbours and the
 * same close pair is not chosen every time. With probability `explore` it is
 * from everybody, at random. Close games say the most about each rating, and the
 * occasional distant one is what ties the top of the ladder to the bottom.
 */
export const opponentsFor = (
  entry: Entry,
  pool: readonly Entry[],
  { arena, ratingOf, unrated, meetings, active, rng }: PairingContext,
): { opponents: Entry[]; relaxed: boolean } | undefined => {
  const wanted = arena.seats - 1;

  // An opponent is allowed a deeper queue than the entry being served, since it
  // is chosen by others as well as choosing. Without a ceiling at all, whichever
  // entry sits in the middle of the ladder is everybody's nearest opponent and
  // collects the whole track's matches.
  const ceiling = arena.games.queueDepth * 2;

  const eligible = pool.filter(
    (other) =>
      other.id !== entry.id &&
      (arena.pairing.sameCompetitor || other.entrant !== entry.entrant) &&
      active(other.id) < ceiling,
  );

  let candidates = eligible.filter(
    (other) => meetings.of(entry.id, other.id) < arena.pairing.maxRepeats,
  );
  let relaxed = false;
  if (candidates.length < wanted) {
    candidates = eligible;
    relaxed = true;
  }
  if (candidates.length < wanted) return undefined;

  const mine = ratingOf(entry) ?? unrated;
  const distance = (other: Entry) => Math.abs((ratingOf(other) ?? unrated) - mine);

  const opponents: Entry[] = [];
  const left = [...candidates];
  while (opponents.length < wanted) {
    const anybody = arena.pairing.by === "random" || rng() < arena.pairing.explore;
    const from = anybody
      ? left
      : left
          // Fewest meetings breaks a tie in distance, so equally rated
          // opponents are worked through in turn.
          .toSorted(
            (a, b) =>
              distance(a) - distance(b) ||
              meetings.of(entry.id, a.id) - meetings.of(entry.id, b.id) ||
              (a.id < b.id ? -1 : 1),
          )
          .slice(0, NEAREST);
    // Among the nearest, whoever this entry has met least, and at random between
    // those. Left to chance alone, three games against a pool of three can all
    // be against the same opponent, and a rating built on one opponent says
    // little about the others.
    const fewest = Math.min(...from.map((other) => meetings.of(entry.id, other.id)));
    const fresh = anybody
      ? from
      : from.filter((other) => meetings.of(entry.id, other.id) === fewest);
    const picked = fresh[Math.floor(rng() * fresh.length)]!;
    opponents.push(picked);
    left.splice(left.indexOf(picked), 1);
  }

  return { opponents, relaxed };
};
