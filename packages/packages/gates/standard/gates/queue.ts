import {
  jobs,
  unsafe,
  type GateReport,
  type Refusal,
  type Submission,
} from "@open-competition-kit/sdk";
import type { GatedTrack } from "../config";
import { plural } from "./shared";

/** A job that has been made and has not ended. */
const UNFINISHED = new Set(["pending", "running", "queued", "prepared"]);

/**
 * How many of a competitor's submissions are still being evaluated.
 *
 * A submission counts while its own newest job has not ended, and also before
 * it has been given one, which is the moment just after it was stored. Matches
 * it is seated in are other jobs and are not asked about.
 *
 * One read per submission. The history of one competitor on one track is short,
 * and shorter still on a track that also sets `maxSubmissions`.
 */
export const queuedFor = async (mine: readonly Submission[]): Promise<number> => {
  let waiting = 0;
  for (const submission of mine) {
    const own = await unsafe(jobs.list({ submission: submission.id }));
    const newest = own.toSorted((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)).at(0);
    if (!newest || UNFINISHED.has(newest.status)) waiting++;
  }
  return waiting;
};

/** Refuses while the competitor already has as many submissions waiting as the track allows. */
export const queueGate = (track: GatedTrack, waiting: number): Refusal[] => {
  const max = track.maxQueued;
  if (!max || waiting < max) return [];

  return [
    {
      gate: "queue",
      reason:
        max === 1
          ? "Your last submission is still being evaluated. Wait for it to finish."
          : `You have ${plural(waiting, "submission")} still being evaluated, and the track allows ${max} at once.`,
      detail: { waiting, max },
    },
  ];
};

/** The same rule, stated whether or not it is refusing. */
export const queueReport = (track: GatedTrack, waiting: number, known: boolean): GateReport[] => {
  const max = track.maxQueued;
  if (!max) return [];

  const label = `${max} at a time`;
  if (!known) return [{ gate: "queue", state: "ok", label, data: { max } }];

  const full = waiting >= max;
  return [
    {
      gate: "queue",
      state: full ? "blocked" : "ok",
      label: full ? "Still evaluating" : label,
      detail: full
        ? "Your last submission has not finished."
        : waiting
          ? `${plural(waiting, "submission")} still being evaluated.`
          : "Nothing of yours is waiting.",
      data: { waiting, max },
    },
  ];
};
