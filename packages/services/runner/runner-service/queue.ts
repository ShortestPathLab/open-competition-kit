/**
 * How many evaluations may be in flight at once.
 *
 * An environment variable rather than a config field, because it describes the
 * host and not the competition. `standard-package-split.md` makes the argument:
 * config vocabulary cannot be un-declared, so a field is a promise that every
 * deployment has to live with. Two runners on different machines will want
 * different numbers here, and neither number belongs in a file both of them read.
 *
 * The default is small on purpose. Every slot is a container with a memory and
 * CPU ceiling of its own, so the ceiling that matters is the product, and a
 * classroom hitting a deadline together is the normal case rather than the
 * unusual one.
 */
const DEFAULT_CONCURRENCY = 4;

export const concurrencyFrom = (raw: string | undefined): number => {
  if (raw === undefined || raw.trim() === "") return DEFAULT_CONCURRENCY;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) {
    console.warn(
      `[runner-service] OCK_RUNNER_CONCURRENCY is "${raw}", which is not a whole number ` +
        `of at least 1. Using ${DEFAULT_CONCURRENCY}.`,
    );
    return DEFAULT_CONCURRENCY;
  }
  return parsed;
};

/**
 * What to leave a job as, once the chain has had its turn.
 *
 * `undefined` means leave it alone: a runner already wrote a terminal status and
 * cleared its own claim, which is the ordinary path and the one that must not be
 * overwritten.
 *
 * Anything else is a job still sitting at `running` after every runner has been
 * asked, so the claim this service took is the only thing holding it. `skipped`
 * covers the two ways that happens, and both are configuration rather than bad
 * luck: no runner is installed, or none of the installed ones answers for that
 * competition. Putting it back as pending instead would retry it at the poll
 * interval forever, which is what the queue did before there was a claim at all.
 */
export const settleStatus = (
  statusNow: string,
  outcome: { status?: string } | undefined,
  running: string,
  skipped: string,
): string | undefined => {
  if (statusNow !== running) return undefined;
  const reported = outcome?.status;
  if (reported === undefined || reported === running) return skipped;
  return reported;
};

/** Enough of a job row to decide where it stands in the queue. */
export type Queued = { id: string; priority?: number | null; createdAt?: Date | string | null };

const instant = (value: Queued["createdAt"]) => {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "string") return Date.parse(value) || 0;
  return 0;
};

/**
 * Which pending jobs to start, given how many slots are free.
 *
 * Highest priority first, and oldest first within a priority. The id settles
 * what is left, so two runner services looking at the same queue reach for the
 * same jobs in the same order and the claim decides between them, where a
 * random tiebreak would have them start different jobs and both think they had
 * taken the next one.
 *
 * Strict, and deliberately so: nothing at a lower priority starts while
 * something higher is waiting. Fairness between kinds of work is the business
 * of whoever assigns the priorities, and the way to share a queue is to put two
 * kinds of job at the same number.
 *
 * A row with no priority counts as 0. One written before the column existed
 * reads that way from the database already, and a backend that hands back
 * nothing for it should not send the job to the back of the queue.
 */
export const pickNext = <T extends Queued>(pending: readonly T[], free: number): T[] => {
  if (free <= 0) return [];
  return pending
    .toSorted(
      (a, b) =>
        (b.priority ?? 0) - (a.priority ?? 0) ||
        instant(a.createdAt) - instant(b.createdAt) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    )
    .slice(0, free);
};

type DispatcherOptions<T extends Queued> = {
  /** How many jobs may be in flight at once. */
  concurrency: number;
  /** Everything waiting to be run, in any order. */
  list: () => Promise<readonly T[]>;
  /** Run one job to the end. Expected to settle its own failures. */
  run: (job: T) => Promise<void>;
  onError?: (error: unknown, job: T) => void;
};

/**
 * Keep up to `concurrency` jobs running, choosing again every time it is asked.
 *
 * What this replaces listed the queue, ran all of it a few at a time, and only
 * then looked again. A job that arrived a second after the list was taken
 * waited for the whole batch, however urgent it was and however many slots came
 * free in the meantime. With fifty matches queued that is fifty matches between
 * a competitor pressing submit and anything happening.
 *
 * Here a poll starts only as many jobs as there are free slots and returns
 * without waiting for them. The next poll sees the queue as it is then, so the
 * order is decided as late as it can be and a new arrival competes on its
 * priority with everything still waiting.
 *
 * `poll` resolves once the chosen jobs have been started, not once they have
 * finished. `busy` is the thing to ask about work still running.
 */
export const createDispatcher = <T extends Queued>({
  concurrency,
  list,
  run,
  onError = console.error,
}: DispatcherOptions<T>) => {
  const inFlight = new Map<string, Promise<void>>();

  const poll = async () => {
    const free = concurrency - inFlight.size;
    if (free <= 0) return;

    // Still listed as pending for the moment between starting a job and its
    // claim landing, so the ones already started are taken out by hand.
    const waiting = (await list()).filter((job) => !inFlight.has(job.id));

    for (const job of pickNext(waiting, free)) {
      const running = run(job)
        .catch((error) => onError(error, job))
        .finally(() => inFlight.delete(job.id));
      inFlight.set(job.id, running);
    }
  };

  return {
    poll,
    /** Whether any job this dispatcher started has yet to finish. */
    busy: () => inFlight.size > 0,
    inFlight: () => inFlight.size,
    /** Resolves when everything now in flight has finished. For tests and shutdown. */
    idle: async () => {
      while (inFlight.size > 0) await Promise.all(inFlight.values());
    },
  };
};
