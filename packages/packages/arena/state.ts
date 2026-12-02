/**
 * A track as the planner sees it, read out of the kit.
 *
 * The one place this package turns rows into the plain data in `types.ts`.
 * Everything that decides anything works from what this returns.
 */
import {
  nicknames,
  config,
  context,
  jobs,
  reference,
  seats,
  submissions,
  tracks,
  unsafe,
} from "@open-competition-kit/sdk";
import { arenaTrack, type ArenaTrack } from "./config";
import { entrantOf } from "./entrant";
import { currentHouse, isHouseUser } from "./house";
import type { Entry, Match, Row } from "./types";

const OUTPUTS = "open-competition-kit/namespace/job/output" as const;

const millis = (value: unknown) =>
  value instanceof Date ? value.getTime() : typeof value === "string" ? Date.parse(value) || 0 : 0;

/** A track's arena settings, or nothing when it does not run one. */
export const arenaOf = async (track: string): Promise<ArenaTrack | undefined> => {
  const def = (await unsafe(tracks.get(track))) as { arena?: unknown };
  if (def.arena === undefined || def.arena === null) return undefined;
  const parsed = arenaTrack.safeParse(def.arena);
  // Boot refused an invalid block, so a failure here means the record did not
  // come from the config. Reading it as "no arena" is safer than scheduling
  // matches under settings nobody wrote.
  return parsed.success ? parsed.data : undefined;
};

/** Every track in a competition that runs an arena, with its settings. */
export const arenaTracksOf = async (competition: string) => {
  const c = await unsafe(config.get());
  const owner = c.competitions.find((entry) => entry.id === competition);
  const found: { track: string; arena: ArenaTrack }[] = [];
  for (const track of owner?.tracks ?? []) {
    const arena = await arenaOf(track.id);
    if (arena) found.push({ track: track.id, arena });
  }
  return found;
};

/** A job's result rows, however they were stored. */
const rowsOf = (value: unknown): Row[] | undefined => {
  let parsed = value;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return undefined;
    }
  }
  return Array.isArray(parsed) ? (parsed as Row[]) : undefined;
};

export type TrackState = {
  entries: Entry[];
  matches: Match[];
  /** What to call each entry's owner on a ladder. */
  names: Map<string, string>;
};

/**
 * Load one track.
 *
 * Four reads however many matches there are: the submissions, the jobs, the
 * seats, and the outputs. The last is every job output on the deployment under
 * the standard reference, because the store has no way to ask for the outputs
 * of a list of jobs. That is the read to replace first if a track grows large
 * enough for a tick to feel it.
 */
export async function loadTrack(track: string, arena: ArenaTrack): Promise<TrackState> {
  const [trackSubmissions, trackJobs, trackSeats, outputs, nameIn] = await Promise.all([
    unsafe(submissions.list({ track })),
    unsafe(jobs.list({ track })),
    unsafe(seats.list({ track })),
    unsafe(context.list({ namespace: OUTPUTS, reference: reference.std.output })),
    // A nickname where the competition uses them, an account name where not.
    nicknames.namer(track),
  ]);

  const userNames = new Map<string, string>();
  for (const user of new Set(trackSubmissions.map((submission) => submission.user))) {
    userNames.set(user, await nameIn(user));
  }

  // Qualification is the entry's own job, the one every submission is given.
  const passed = new Set(
    trackJobs.filter((job) => job.submission && job.status === "done").map((job) => job.submission),
  );
  const seen = new Set(trackJobs.filter((job) => job.submission).map((job) => job.submission));
  const house = currentHouse(track, arena);

  const entries: Entry[] = [];
  const names = new Map<string, string>();

  for (const submission of trackSubmissions) {
    const isHouse = isHouseUser(submission.user);
    let qualified: boolean;
    if (isHouse) {
      qualified = house.has(submission.id);
    } else if (!arena.qualify) {
      qualified = true;
    } else if (seen.has(submission.id)) {
      qualified = passed.has(submission.id);
    } else {
      // A job made before jobs recorded their track is not in the list above.
      const own = await unsafe(jobs.list({ submission: submission.id }));
      qualified = own.some((job) => job.status === "done");
    }

    entries.push({
      id: submission.id,
      entrant: entrantOf(submission),
      createdAt: millis(submission.createdAt),
      house: isHouse,
      qualified,
    });
    names.set(submission.id, userNames.get(submission.user) ?? submission.user);
  }

  const seated = new Map<string, { position: number; submission: string }[]>();
  for (const seat of trackSeats) {
    const held = seated.get(seat.job);
    if (held) held.push(seat);
    else seated.set(seat.job, [seat]);
  }
  const results = new Map(outputs.map((output) => [output.owner, output.value as unknown]));

  const matches: Match[] = [];
  for (const job of trackJobs) {
    const taken = seated.get(job.id);
    if (!taken) continue;
    matches.push({
      id: job.id,
      createdAt: millis(job.createdAt),
      status: job.status,
      seats: taken.toSorted((a, b) => a.position - b.position).map((seat) => seat.submission),
      rows: rowsOf(results.get(job.id)),
    });
  }

  return { entries, matches, names };
}
