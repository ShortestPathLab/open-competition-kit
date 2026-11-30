/**
 * How long a job's kept files are kept.
 *
 * A replay is worth a week to the people who played the match and nothing a
 * month later, and a ladder makes thousands of them. With `keepDays` set, each
 * kept file is stamped with the day it expires, and a sweep deletes the bytes
 * once that day has passed.
 *
 * The record of the file stays, marked as deleted, so a page that lists it can
 * say that it went and when, where a missing link would only look broken.
 *
 * The stamp is put on when the file is kept. Changing `keepDays` later changes
 * what new files are given and leaves the ones already stamped alone.
 */
import type { FileRef } from "@open-competition-kit/sdk";

export type Artifact = {
  case: number;
  path: string;
  file: FileRef;
  /** When the bytes are due to be deleted, if they are. An ISO instant. */
  expires?: string;
  /** When they were deleted. Present only once they have been. */
  deleted?: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** The instant a file kept at `now` expires, or nothing when files are kept for good. */
export const expiryOf = (now: number, keepDays: number | undefined): string | undefined =>
  keepDays ? new Date(now + keepDays * DAY_MS).toISOString() : undefined;

/**
 * One job's kept files, with the ones now past their date marked as deleted.
 *
 * Returns the keys to delete and the list to store back. `due` is empty when
 * nothing changed, which is how a caller knows there is nothing to write.
 */
export const expire = (stored: unknown, now: number): { due: string[]; next: Artifact[] } => {
  if (!Array.isArray(stored)) return { due: [], next: [] };

  const due: string[] = [];
  const next = (stored as Artifact[]).map((artifact) => {
    const key = artifact?.file?.key;
    if (!key || artifact.deleted || !artifact.expires) return artifact;
    if (Date.parse(artifact.expires) > now) return artifact;
    due.push(key);
    return { ...artifact, deleted: new Date(now).toISOString() };
  });

  return { due, next };
};

/**
 * Whether a sweep is due, and a note that one is starting.
 *
 * Hourly is plenty for a rule measured in days, and the sweep reads every kept
 * file's record on the deployment, which is not something to do on each tick of
 * a scheduler that runs every few seconds.
 */
export const createSweepClock = (everyMs = 60 * 60 * 1000) => {
  let last = Number.NEGATIVE_INFINITY;
  return (now: number) => {
    if (now - last < everyMs) return false;
    last = now;
    return true;
  };
};
