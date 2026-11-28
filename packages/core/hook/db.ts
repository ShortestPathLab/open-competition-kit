import { Effect as E, Schema as S } from "effect";
import { mapValues } from "es-toolkit";
import { hook } from "./hook";
import { _ } from "../utils/flow";
import { type Namespace } from "../namespace";

export const { Number, Boolean, Date, String, Int } = S;

export const Id = S.String.annotations({
  identifier: "open-competition-kit/db/Id",
});

export const Json = S.Any.annotations({
  identifier: "open-competition-kit/db/Json",
});

/**
 * A row creation timestamp. Distinct from `Date` so that the schema-to-Prisma
 * translation can give it a `@default(now())`, which in turn lets it be omitted
 * from create payloads.
 */
export const CreatedAt = S.DateFromSelf.annotations({
  identifier: "open-competition-kit/db/CreatedAt",
});

export const typedJson = <T>() => Json as S.Schema<T>;

const createSchemas = <K extends string, T extends { [x: Readonly<PropertyKey>]: S.Schema<any> }>(
  key: K,
  fields: T,
) => ({
  full: S.TaggedStruct(key, { id: Id, createdAt: CreatedAt, ...fields }),
  create: S.Struct({
    id: S.optional(Id),
    createdAt: S.optional(CreatedAt),
    ...fields,
  }),
  update: S.Struct({
    id: Id,
    ...mapValues(fields, (f) => S.optional(S.Union(f, S.Undefined))),
  }),
});

export const tables = {
  enrolment: createSchemas("open-competition-kit/db/enrolment", {
    user: S.String,
    track: S.String,
    competition: S.String,
  }),
  job: createSchemas("open-competition-kit/db/job", {
    /**
     * The one submission this job evaluates, or `""` for a match.
     *
     * A match holds several submissions and names them in `seat` rows instead.
     * Leaving this empty rather than pointing it at one of them is what keeps a
     * match out of every query that lists a submission's jobs, so a submission
     * page, a board built from job outputs and the dashboard's counts all go on
     * meaning what they meant without being told that matches exist.
     */
    submission: S.String,
    /**
     * The track this job belongs to, which is how a job with no submission finds
     * its competition and the packages installed on it.
     *
     * `""` on rows written before the field existed. Those all have a
     * submission, and `jobs.trackOf` falls back to it.
     */
    track: S.String,
    /**
     * Where this job stands in the queue. Higher runs first, and jobs at the
     * same priority run oldest first.
     *
     * Strict rather than weighted: a runner with a free slot takes the highest
     * priority pending job, whatever else is waiting. So a kind of job that is
     * always being topped up should not sit above 0, or everything at 0 waits
     * for as long as it has work.
     */
    priority: Int,
    status: S.String,
    /**
     * When a runner took this job, as an ISO string, or `""` while nobody holds
     * it.
     *
     * A string rather than a date so that the column needs no nullable-column
     * support in the schema generator, and so that "unclaimed" is a value every
     * backend can store. ISO strings compare in the same order as the instants
     * they name, which is all the stale-claim sweep needs.
     */
    claimedAt: S.String,
  }),
  context: createSchemas("open-competition-kit/db/context", {
    namespace: S.String as S.Literal<[Namespace]>,
    owner: S.String,
    // TODO: replace any with concrete JSON serialisable type
    value: typedJson<any>(),
    reference: S.String,
  }),
  competition: createSchemas("open-competition-kit/db/competition", {
    /**
     * When `runner.schedule` last ran for this competition, as an ISO string, or
     * `""` if it never has.
     *
     * The lease that keeps two runner services from scheduling the same
     * competition at once. A string for the reason `claimedAt` is one: the guard
     * on the compare-and-set is equality with the value that was read, and
     * "never" has to be a value every backend can store.
     */
    scheduledAt: S.String,
  }),
  /**
   * One submission's place in a match.
   *
   * A table of its own, where a list on the job would have done for running the
   * match, because the question asked most often runs the other way: which
   * matches has this submission played. `db.list` matches columns exactly and
   * has no joins, so that has to be a column somebody can filter on.
   */
  seat: createSchemas("open-competition-kit/db/seat", {
    job: S.String,
    submission: S.String,
    /**
     * The job's track, repeated here so that every seat on a track loads in one
     * query. Without it, loading a track's matches is a query per match.
     */
    track: S.String,
    /** Which seat, counted from 0. What a seat means is the game's business. */
    position: Int,
  }),
  /**
   * The ownership record for a stored file. The bytes live in whichever backend
   * implements the `files` hooks; this row is what makes them a *owned* object
   * rather than an orphan — so they can be listed, counted, and garbage
   * collected when their owner goes away.
   */
  file: createSchemas("open-competition-kit/db/file", {
    key: S.String,
    namespace: S.String as S.Literal<[Namespace]>,
    owner: S.String,
    name: S.String,
    size: Int,
    contentType: S.String,
    checksum: S.String,
  }),
  submission: createSchemas("open-competition-kit/db/submission", {
    user: S.String,
    track: S.String,
    body: S.String,
  }),
  track: createSchemas("open-competition-kit/db/track", {
    competition: S.String,
  }),
  user: createSchemas("open-competition-kit/db/user", { name: S.String }),
};

export const schemas = mapValues(tables, (v) => v.full) as {
  [K in keyof typeof tables]: (typeof tables)[K]["full"];
};

export type DbKey = keyof typeof schemas;
export type DbRecord<K extends DbKey> = S.Schema.Type<(typeof schemas)[K]>;
export type DbCreate<K extends DbKey> = S.Schema.Type<(typeof tables)[K]["create"]>;
export type DbUpdate<K extends DbKey> = S.Schema.Type<(typeof tables)[K]["update"]>;

export type Competition = DbRecord<"competition">;
export type CompetitionCreate = DbCreate<"competition">;
export type CompetitionUpdate = DbUpdate<"competition">;
export type Context = DbRecord<"context">;
export type ContextCreate = DbCreate<"context">;
export type ContextUpdate = DbUpdate<"context">;
export type Enrolment = DbRecord<"enrolment">;
export type EnrolmentCreate = DbCreate<"enrolment">;
export type EnrolmentUpdate = DbUpdate<"enrolment">;
export type Seat = DbRecord<"seat">;
export type SeatCreate = DbCreate<"seat">;
export type SeatUpdate = DbUpdate<"seat">;
export type Job = DbRecord<"job">;
export type JobCreate = DbCreate<"job">;
export type JobUpdate = DbUpdate<"job">;
export type Submission = DbRecord<"submission">;
export type SubmissionCreate = DbCreate<"submission">;
export type SubmissionUpdate = DbUpdate<"submission">;
export type Track = DbRecord<"track">;
export type TrackCreate = DbCreate<"track">;
export type TrackUpdate = DbUpdate<"track">;
export type User = DbRecord<"user">;
export type UserCreate = DbCreate<"user">;
export type UserUpdate = DbUpdate<"user">;

export type TableHooks<TCreate, TUpdate, TFull> = {
  get: (id: string) => Promise<TFull>;
  create: (data: TCreate) => Promise<TFull>;
  list: (partial: Partial<TFull>) => Promise<TFull[]>;
  update: (data: TUpdate) => Promise<void>;
  delete: (id: string) => Promise<void>;
  claim: (id: string, where: Partial<TFull>, set: Partial<TFull>) => Promise<boolean | undefined>;
};

export type WithHooks<TCreate, TUpdate, TFull, E, C> = {
  [K in keyof TableHooks<TCreate, TUpdate, TFull>]: TableHooks<TCreate, TUpdate, TFull>[K] extends (
    ...args: infer In
  ) => Promise<infer Out>
    ? (...args: In) => E.Effect<Out, E, C>
    : never;
};

const tableHooks = <F>() =>
  S.Struct({
    /**
     * Get a list of items in this collection.
     */
    list: hook<Partial<F>, F[]>(),
    get: hook<string, F>(),
    create: hook<Partial<F>, F>(),
    update: hook<Partial<F>, void>(),
    delete: hook<string, void>(),
  });

export const collections = S.Struct({
  competitions: tableHooks<typeof schemas.competition>(),
  users: tableHooks<typeof schemas.user>(),
  tracks: tableHooks<typeof schemas.track>(),
  enrolments: tableHooks<typeof schemas.enrolment>(),
  submissions: tableHooks<typeof schemas.submission>(),
  jobs: tableHooks<typeof schemas.job>(),
  seats: tableHooks<typeof schemas.seat>(),
  context: tableHooks<typeof schemas.context>(),
});

type Acc<T> = { collection: keyof typeof schemas; payload: T };

/**
 * A conditional update: change the row only if it still looks like `where`.
 *
 * `id` narrows it to one row and `where` is the guard, so the whole thing is a
 * compare-and-set. Two callers racing for the same row can both read it as
 * `pending`, but only one `UPDATE ... WHERE status = 'pending'` affects a row,
 * and that caller is the winner.
 */
export type ClaimRequest = {
  id: string;
  /** Fields that must still hold these values for the write to happen. */
  where: Record<string, unknown>;
  /** Fields to write when the guard holds. */
  set: Record<string, unknown>;
};

export const db = S.Struct({
  list: hook<Acc<any>, unknown>(),
  get: hook<Acc<string>, unknown>(),
  create: hook<Acc<any>, unknown>(),
  update: hook<Acc<any>, void>(),
  delete: hook<Acc<string>, void>(),
  /**
   * Compare-and-set, answering whether this caller won.
   *
   * Optional in practice: a backend with nothing to say returns `undefined`, and
   * core falls back to a read-then-write that is correct for one process and
   * racy across several. That distinction is why the answer is not a plain
   * boolean. A backend that cannot do this atomically should return `undefined`
   * rather than guessing, so the fallback is chosen deliberately and said out
   * loud, instead of a lost race being reported as a win.
   */
  claim: hook<Acc<ClaimRequest>, boolean | undefined>(),
});
