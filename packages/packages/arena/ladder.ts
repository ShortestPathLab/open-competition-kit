import type { ArenaTrack } from "./config";
import { systems, TEAM_SYSTEMS, type Game, type Rating } from "./rating";
import { outcomeOf, type MatchShape } from "./result";
import type { Entry, Match, Outcome } from "./types";

/** What a rating belongs to: the entry, or whoever entered it. */
export const unitOf = (entry: Entry, per: ArenaTrack["rating"]["per"]) =>
  per === "entry" ? entry.id : entry.entrant;

/** What `outcomeOf` needs to know about a track to read one of its matches. */
export const shapeOf = (arena: Pick<ArenaTrack, "rating" | "teams">): MatchShape => ({
  teamSize: arena.teams?.size,
  soloForfeit: TEAM_SYSTEMS.includes(arena.rating.system),
});

/** A stable order for matches: when they were made, then by id. */
export const inOrder = (matches: readonly Match[]) =>
  matches.toSorted((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/**
 * Every match's outcome, and the ratings that follow from the rated ones.
 *
 * Recomputed from the whole history each time. There is no stored rating that
 * a result is added to, so there is nothing for two results arriving together
 * to overwrite, and changing the system or a setting re-rates every game ever
 * played by doing nothing more than running this again.
 *
 * Games are fed in the order their matches were made. A job records when it was
 * created and not when it finished, and creation order has the property that
 * matters more than being exactly right: it never changes, so the same history
 * always gives the same ladder.
 */
export const rate = (
  entries: readonly Entry[],
  matches: readonly Match[],
  arena: Pick<ArenaTrack, "rating" | "result" | "teams">,
): { outcomes: Map<string, Outcome>; ratings: Map<string, Rating> } => {
  const known = new Map(entries.map((entry) => [entry.id, entry]));
  const outcomes = new Map<string, Outcome>();
  const games: Game[] = [];

  for (const match of inOrder(matches)) {
    const outcome = outcomeOf(match, arena.result, shapeOf(arena));
    outcomes.set(match.id, outcome);
    if (outcome.kind !== "rated") continue;

    const seated = match.seats.map((id) => known.get(id));
    // A seat whose submission has since been deleted. Its opponent's result
    // cannot be rated against nobody.
    if (seated.some((entry) => !entry)) continue;

    games.push({
      units: seated.map((entry) => unitOf(entry!, arena.rating.per)),
      places: outcome.places,
      teams: outcome.teams,
      forfeit: outcome.forfeit,
    });
  }

  // The entry the same competitor made before this one, if there is one.
  const predecessor = new Map<string, string>();
  if (arena.rating.per === "entry" && arena.rating.inherit) {
    const byEntrant = new Map<string, Entry[]>();
    for (const entry of entries) {
      const held = byEntrant.get(entry.entrant);
      if (held) held.push(entry);
      else byEntrant.set(entry.entrant, [entry]);
    }
    for (const held of byEntrant.values()) {
      const oldestFirst = held.toSorted((a, b) => a.createdAt - b.createdAt);
      for (let i = 1; i < oldestFirst.length; i++) {
        predecessor.set(oldestFirst[i]!.id, oldestFirst[i - 1]!.id);
      }
    }
  }

  const ratings = systems[arena.rating.system](games, {
    params: arena.rating.params,
    inherit: (unit) => predecessor.get(unit),
  });

  return { outcomes, ratings };
};
