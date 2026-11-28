import { createServerOnlyFn } from "@tanstack/react-start";
import sdk, { unsafe } from "@open-competition-kit/sdk";
import { getAuthSession } from "./auth-server";
import { adminStatus } from "./admin";

/** Files staged by a participant belong to that participant until a submission claims them. */
export const UPLOAD_NAMESPACE = "open-competition-kit/namespace/user" as const;

export const DEFAULT_MAX_BYTES = 512 * 1024 * 1024;

/**
 * What the storage backend will take, or our own figure if it names none.
 *
 * Asked of the kit rather than read out of the config: the ceiling belongs to
 * whichever backend is installed, and a product that reaches into another
 * package's settings to find it breaks the day someone swaps the backend.
 */
export const maxUploadBytes = createServerOnlyFn(async () => {
  const limit = await unsafe(sdk.files.limit());
  return typeof limit === "number" && limit > 0 ? limit : DEFAULT_MAX_BYTES;
});

export const requireUser = createServerOnlyFn(async () => {
  const session = await getAuthSession();
  if (!session?.user?.id) throw new Response("Unauthorized", { status: 401 });
  return session.user;
});

/**
 * A file may only be touched by the participant it belongs to, or by an organiser.
 *
 * Keys are unguessable, but "unguessable" is not an access control policy — and
 * these endpoints take a key straight from the request.
 */
export const requireOwnedFile = createServerOnlyFn(async (key: string) => {
  const user = await requireUser();
  const [row] = await unsafe(sdk.files.list({ key }));

  if (!row) throw new Response("Not found", { status: 404 });

  if (row.owner !== user.id) {
    const { isAdmin } = await adminStatus();
    if (!isAdmin) throw new Response("Forbidden", { status: 403 });
  }

  return { row, user };
});

/** Enough of each row to decide who a stored file may be shown to. */
export type FileReader = {
  job: (id: string) => Promise<{ submission: string } | undefined>;
  seats: (job: string) => Promise<readonly { submission: string }[]>;
  submission: (id: string) => Promise<{ user: string } | undefined>;
};

/**
 * Whether a competitor may read a stored file.
 *
 * Decided by what the file belongs to, with the lookups passed in so the rule
 * can be tested without a database:
 *
 * - Their own upload.
 * - A file belonging to one of their submissions, which is their own source.
 * - A file belonging to a job, such as a replay, when the job evaluated their
 *   submission or they hold one of its seats.
 *
 * A seat opens the match's files and nothing of the opponent's. The opponent's
 * source belongs to the opponent's submission, and the second rule lets only
 * its competitor through.
 *
 * Anything else is refused, including a namespace this has not heard of. A new
 * kind of owner should be added here on purpose and not be readable by default.
 */
export const mayReadFile = async (
  row: { owner: string; namespace: string },
  user: string,
  read: FileReader,
): Promise<boolean> => {
  const owns = async (submission: string) => (await read.submission(submission))?.user === user;

  switch (row.namespace) {
    case "open-competition-kit/namespace/user":
      return row.owner === user;
    case "open-competition-kit/namespace/submission":
      return owns(row.owner);
    case "open-competition-kit/namespace/job": {
      const job = await read.job(row.owner);
      if (!job) return false;
      if (job.submission) return owns(job.submission);
      for (const seat of await read.seats(row.owner)) {
        if (await owns(seat.submission)) return true;
      }
      return false;
    }
    default:
      return false;
  }
};

const reader: FileReader = {
  job: (id) => unsafe(sdk.jobs.get(id)).catch(() => undefined),
  seats: (job) => unsafe(sdk.jobs.seats(job)).catch(() => []),
  submission: (id) => unsafe(sdk.submissions.get(id)).catch(() => undefined),
};

/**
 * A file the signed-in user may download: one `mayReadFile` allows, or any file
 * for an organiser.
 *
 * Wider than `requireOwnedFile`, and only for reading. Writing to a key stays
 * with whoever staged the upload.
 */
export const requireReadableFile = createServerOnlyFn(async (key: string) => {
  const user = await requireUser();
  const [row] = await unsafe(sdk.files.list({ key }));

  if (!row) throw new Response("Not found", { status: 404 });

  if (!(await mayReadFile(row, user.id, reader))) {
    const { isAdmin } = await adminStatus();
    if (!isAdmin) throw new Response("Forbidden", { status: 403 });
  }

  return { row, user };
});
