/**
 * Trying a job again because the program asked.
 *
 * A program that answers `{ "ok": false, "retry": true }` is saying the run
 * went wrong through no fault of the submission: a service it needs was down,
 * the harness tripped over itself. Failing the job would blame the entrant for
 * that, so the job goes back in the queue instead.
 *
 * Only so many times. A program that always asks would otherwise keep one job
 * running for ever, and a harness that is really broken should end up as a
 * failed job somebody looks at.
 */

/** How many times one job is put back before it fails like any other. */
export const RETRY_LIMIT = 2;

/** Where a job's count of retries is kept, among its outputs. */
export const RETRIES = "open-competition-kit/tag/runner-script/retries";

/** A phase that asked to be run again. */
export class RetryRequested extends Error {
  override name = "RetryRequested";
}

/**
 * Whether a job that asked for a retry gets one, given the count stored so far.
 *
 * `stored` is whatever was read back, so anything that is not a count reads as
 * none: a job that has never asked has nothing there.
 */
export const nextAttempt = (stored: unknown, limit = RETRY_LIMIT) => {
  const used = typeof stored === "number" && Number.isInteger(stored) && stored > 0 ? stored : 0;
  return used < limit ? { retry: true as const, used: used + 1 } : { retry: false as const, used };
};
