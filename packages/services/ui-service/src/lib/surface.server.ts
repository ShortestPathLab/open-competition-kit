/**
 * Running the package chain for a region, on the server.
 *
 * Kept apart from `surface-fn.ts`, which pages import, because these call into
 * the kit itself: a plain function there would carry the kit into the browser
 * bundle. Server functions and other server code import from here.
 */
import sdk, { cast, hooks, unsafe, type ConfigAccessor } from "@open-competition-kit/sdk";
import {
  audienceOf,
  orderItems,
  surface,
  type Subject,
  type SurfaceContext,
  type SurfaceItem,
  type SurfaceRequest,
} from "@open-competition-kit/sdk/surface";
import { isVisibleTo } from "@open-competition-kit/sdk/visibility";
import type { SubmissionFigure, SurfaceContent } from "./surface-fn";

/**
 * A record, or nothing.
 *
 * An id that names no record is ordinary here rather than exceptional: a
 * bookmarked page, a retired track, a submission from a reset database. Throwing
 * would turn any of those into a failed request on an otherwise working page.
 */
async function lookup<T>(result: Promise<{ error: unknown; value?: T }>) {
  const resolved = await result;
  return resolved.error ? undefined : resolved.value;
}

/**
 * Fill in the ids the caller did not have to look up.
 *
 * A submission page knows a submission id and nothing else, but a contributor
 * asked about that submission usually wants the track it went to, and the
 * competition above it decides which packages are even installed. Walking up
 * here means one lookup per page instead of the same lookup in every caller.
 */
async function widen(subject: Subject): Promise<Subject> {
  const widened: Subject = { ...subject };

  if (widened.enrolment) {
    const enrolment = await lookup(sdk.enrolments.get(widened.enrolment));
    widened.track ??= enrolment?.track;
    widened.competition ??= enrolment?.competition;
  }

  if (!widened.submission && widened.job) {
    const job = await lookup(sdk.jobs.get(widened.job));
    // A match has no submission of its own. Its track is on the job, which is
    // enough to find the competition and the packages to ask.
    widened.submission = job?.submission || undefined;
    widened.track ??= job?.track || undefined;
  }

  if (!widened.track && widened.submission) {
    const submission = await lookup(sdk.submissions.get(widened.submission));
    widened.track = submission?.track;
  }

  if (!widened.competition && widened.track) {
    const track = await lookup(sdk.tracks.get(widened.track));
    widened.competition = track?.competition;
  }

  return widened;
}

/**
 * Whether this reader is allowed to be told about this subject.
 *
 * The same rules the route guards apply, for the same reason they apply them
 * there: this is a `createServerFn`, so it is a public HTTP endpoint that anyone
 * can call with any id, whether or not a page ever renders it. Without this, a
 * guessed submission id would answer with somebody else's repository and the
 * branch they submitted from.
 *
 * An unauthorised subject reads as one with nothing to say rather than as a
 * refusal, so the endpoint cannot be used to find out which ids are real.
 */
async function mayRead(
  subject: Subject,
  user: string | undefined,
  isAdmin: boolean,
): Promise<boolean> {
  if (subject.competition) {
    const config = await unsafe(sdk.config.get());
    const competition = config.competitions.find(
      (candidate) => candidate.id === subject.competition,
    );
    if (!competition || !isVisibleTo(competition, isAdmin)) return false;
  }

  // An organiser is allowed the whole competition; everyone else is allowed
  // their own row and nothing else. A job is covered by its submission, which
  // `widen` has already resolved.
  if (isAdmin) return true;

  if (subject.submission) {
    const submission = await lookup(sdk.submissions.get(subject.submission));
    if (!submission || submission.user !== user) return false;
  }

  // A job with no submission is a match, and is covered by nobody's row. It is
  // readable by whoever holds one of its seats. Without this a match's id would
  // answer to anybody who had it.
  if (subject.job && !subject.submission) {
    const seats = (await lookup(sdk.jobs.seats(subject.job))) ?? [];
    let seated = false;
    for (const seat of seats) {
      const submission = await lookup(sdk.submissions.get(seat.submission));
      if (submission && submission.user === user) seated = true;
    }
    if (!seated) return false;
  }

  if (subject.enrolment) {
    const enrolment = await lookup(sdk.enrolments.get(subject.enrolment));
    if (!enrolment || enrolment.user !== user) return false;
  }

  return true;
}

/**
 * Which config node's packages get asked.
 *
 * The most specific node available, because `with:` propagates downward: a
 * track's list already contains its competition's, which already contains the
 * root's. Resolving at the track therefore includes everything the competition
 * installed, while resolving at the root would miss whatever the track added.
 */
function accessorFor(subject: Subject): ConfigAccessor {
  if (subject.track) return { competitions: { tracks: subject.track } };
  if (subject.competition) return { competitions: subject.competition };
  return true;
}

/**
 * One region's content for a given reader, on the server.
 *
 * What `getSurfaceContent` answers with, for server code that needs a region's
 * answer as part of its own, such as a list that shows a package's figure for
 * every row. The caller has already decided the reader may ask for an
 * organiser region.
 */
export async function regionContent(
  surfaceId: string,
  asked: Subject,
  user: string | undefined,
  isAdmin: boolean,
): Promise<SurfaceContent> {
  const subject = await widen(asked);
  const context: SurfaceContext = {
    surface: surfaceId,
    audience: audienceOf(surfaceId),
    user,
    subject,
  };

  if (!(await mayRead(subject, user, isAdmin))) {
    return { context, items: [] };
  }

  const request: SurfaceRequest = { ...context, items: [] };

  // `noop` sits innermost and answers with nothing, which is what an empty
  // region looks like: no packages contributed, so there is no list.
  const items =
    (await unsafe(
      cast<readonly SurfaceItem[] | undefined>()(
        hooks.do((h) => h.surface.content(request), accessorFor(subject)),
      ),
    )) ?? [];

  return { context, items: [...orderItems(items)] };
}

/**
 * The `submission/result` figure for each submission a package gave one for,
 * by submission id. A submission with none is left out, and its list row shows
 * its run's score as before.
 */
export async function figuresFor(
  submissionIds: readonly string[],
  user: string | undefined,
  isAdmin: boolean,
): Promise<Record<string, SubmissionFigure>> {
  const answers = await Promise.all(
    submissionIds.map(async (id) => {
      const { items } = await regionContent(
        surface.std.submissionResult,
        { submission: id },
        user,
        isAdmin,
      ).catch(() => ({ items: [] as SurfaceItem[] }));
      const fact = items.find((item) => item.kind === "fact");
      return fact?.kind === "fact"
        ? ([id, { label: fact.label, value: String(fact.value) }] as const)
        : undefined;
    }),
  );
  return Object.fromEntries(answers.filter((answer) => answer !== undefined));
}
