import { jobs, JobStatus, tracks, unsafe } from "@open-competition-kit/sdk";
import type { ArenaTrack } from "./config";
import { planTrack } from "./plan";
import { STANDINGS, standingsOf, type Standings } from "./standings";
import { loadTrack } from "./state";

/** The standings last written for a track, if any have been. */
export const readStandings = async (track: string): Promise<Standings | undefined> => {
  const stored = await unsafe(tracks.context.get({ owner: track, reference: STANDINGS }));
  return stored && typeof stored === "object" ? (stored as unknown as Standings) : undefined;
};

/**
 * One tick for one track: read it, plan, write the standings, carry the plan out.
 *
 * The standings are written before any match is made. They describe results
 * that already exist and are right whatever happens next, and a tick that fails
 * half way through creating matches should not also leave the ladder a tick
 * behind.
 */
export async function tick(track: string, arena: ArenaTrack, now = Date.now()) {
  const state = await loadTrack(track, arena);
  const plan = planTrack({ ...state, arena, now, rng: Math.random });

  const standings = standingsOf({
    ...state,
    plan,
    arena,
    now,
    nameOf: (entry) => state.names.get(entry.id) ?? entry.entrant,
  });
  await unsafe(
    tracks.context.set({
      owner: track,
      reference: STANDINGS,
      // Plain data all the way down. The cast says so to a type that cannot see it.
      value: standings as unknown as Parameters<typeof tracks.context.set>[0]["value"],
    }),
  );

  for (const job of plan.cancel) await unsafe(jobs.cancel(job));

  if (!plan.create.length) return plan;

  // Look again at what is waiting, immediately before adding to it. The lease
  // keeps two hosts from ticking in the same interval, but a tick slower than
  // the interval can still be running when the next one starts somewhere else.
  // If anything is waiting that this plan did not know about, somebody else has
  // been here, and the right amount to add is whatever the next tick works out.
  const known = new Set(state.matches.map((match) => match.id));
  const waiting = await unsafe(jobs.list({ track, status: JobStatus.pending }));
  if (waiting.some((job) => !job.submission && !known.has(job.id))) return plan;

  for (const { seats, priority } of plan.create) {
    await unsafe(jobs.createMatch({ track, seats, priority }));
  }

  return plan;
}
