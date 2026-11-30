/**
 * What the organiser dashboard asks the server for.
 *
 * Every handler here opens with `ensureAdmin`. A `createServerFn` is a public
 * HTTP endpoint that anyone can call by hand, so the route guard on `/dashboard`
 * decides what renders and nothing more: the check that actually keeps entrants'
 * names and submission bodies from strangers is the one in each handler.
 */
import { skipToken, useQuery } from "@tanstack/react-query";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import sdk, {
  context,
  jobs,
  reference,
  submissions,
  tracks,
  unsafe,
  users,
} from "@open-competition-kit/sdk";
import { z } from "zod";
import { ensureAdmin } from "./admin";
import { readCompetitionActivity, type CompetitionActivity } from "./dashboard-data";
import type { JobOutput, JsonValue, SubmissionJob } from "./submission-fn";

const JOB_OUTPUT_NAMESPACE = "open-competition-kit/namespace/job/output";
const LOGS_REFERENCE = `${reference.stem}/logs`;

/** One competition an organiser may switch to, for the header's picker. */
export type DashboardCompetition = {
  id: string;
  name: string;
  /** Only ever set for a draft, which the picker marks so it is not mistaken for live. */
  visibility?: string;
};

const listDashboardCompetitions = createServerFn({ method: "GET" }).handler(
  async (): Promise<DashboardCompetition[]> => {
    await ensureAdmin();
    const config = await unsafe(sdk.config.get());
    return config.competitions.map((competition) => ({
      id: competition.id,
      name: competition.name ?? competition.id,
      visibility: competition.visibility,
    }));
  },
);

const getCompetitionActivity = createServerFn({ method: "GET" })
  .inputValidator(z.string())
  .handler(async ({ data: competitionId }): Promise<CompetitionActivity> => {
    await ensureAdmin();
    return readCompetitionActivity(competitionId);
  });

/**
 * One entrant's whole history in one competition.
 *
 * Derived from the same activity read rather than queried on its own. A
 * participant page is opened from the list that already fetched it, so this
 * usually costs nothing beyond what react-query has cached.
 */
export type ParticipantDetail = {
  competitionId: string;
  competitionName: string;
  user: string;
  userName: string;
  tracks: { id: string; name: string; enrolledAt: string | null }[];
  submissions: CompetitionActivity["rows"];
  joinedAt: string | null;
  /** Tracks in the competition, whichever this participant entered. */
  competitionTrackCount: number;
};

const getParticipant = createServerFn({ method: "GET" })
  .inputValidator(z.object({ competitionId: z.string(), user: z.string() }))
  .handler(async ({ data }): Promise<ParticipantDetail | null> => {
    await ensureAdmin();

    const activity = await readCompetitionActivity(data.competitionId);
    const participant = activity.participants.find((entry) => entry.user === data.user);
    if (!participant) return null;

    return {
      competitionId: activity.id,
      competitionName: activity.name,
      user: participant.user,
      userName: participant.userName,
      tracks: participant.tracks,
      submissions: activity.rows.filter((row) => row.user === data.user),
      joinedAt: participant.joinedAt,
      competitionTrackCount: activity.tracks.length,
    };
  });

/** A submission as an organiser reads it: whose it is, and every run against it. */
export type AdminSubmissionDetail = {
  id: string;
  number: number;
  body: string;
  submittedAt: string | null;
  user: string;
  userName: string;
  trackId: string;
  trackName: string;
  competitionId: string;
  competitionName: string;
  jobs: SubmissionJob[];
};

/**
 * Log lines arrive either as an array or as one blob to be split, depending on
 * the runner. Same reading as the entrant's own submission page makes.
 */
function readLogLines(value: JsonValue | undefined): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string") return value.split("\n");
  return [];
}

async function readJob(job: { id: string; status: string }): Promise<SubmissionJob> {
  const outputContexts = await unsafe(
    context.list({ owner: job.id, namespace: JOB_OUTPUT_NAMESPACE }),
  );

  const outputs: JobOutput[] = outputContexts.map((output) => ({
    id: output.id,
    job: output.owner,
    value: (output.value ?? null) as JsonValue,
    reference: output.reference,
  }));

  return {
    id: job.id,
    status: job.status,
    result: outputs.find((output) => output.reference === reference.std.output)?.value ?? null,
    logs: readLogLines(outputs.find((output) => output.reference === LOGS_REFERENCE)?.value),
    outputs: outputs.filter(
      (output) => output.reference !== reference.std.output && output.reference !== LOGS_REFERENCE,
    ),
  };
}

const getAdminSubmission = createServerFn({ method: "GET" })
  .inputValidator(z.object({ competitionId: z.string(), submissionId: z.string() }))
  .handler(async ({ data }): Promise<AdminSubmissionDetail | null> => {
    await ensureAdmin();

    const submission = await unsafe(submissions.get(data.submissionId)).catch(() => undefined);
    if (!submission) return null;

    const track = await unsafe(tracks.get(submission.track)).catch(() => undefined);
    // A submission belonging to another competition is as absent from this one
    // as one that never existed, so the id in the URL cannot be used to read
    // across competitions.
    if (!track || track.competition !== data.competitionId) return null;

    const [competition, submissionJobs, trackSubmissions, user] = await Promise.all([
      unsafe(sdk.competitions.get(track.competition)),
      unsafe(jobs.list({ submission: submission.id })),
      unsafe(submissions.list({ track: submission.track })),
      unsafe(users.get(submission.user)).catch(() => undefined),
    ]);

    return {
      id: submission.id,
      number:
        trackSubmissions
          .filter((entry) => entry.user === submission.user)
          .findIndex((entry) => entry.id === submission.id) + 1,
      body: submission.body,
      submittedAt: submission.createdAt ? new Date(submission.createdAt).toISOString() : null,
      user: submission.user,
      userName: user?.name || submission.user,
      trackId: track.id,
      trackName: track.name ?? track.id,
      competitionId: competition.id,
      competitionName: competition.name ?? competition.id,
      jobs: await Promise.all(submissionJobs.map(readJob)),
    };
  });

/** One seat of a match, with whose it is and what the referee gave it. */
export type AdminJobSeat = {
  position: number;
  submission: string;
  user: string;
  userName: string;
  /** This seat's row of the result, once there is one. */
  row: JsonValue;
};

/** A file a run kept, such as a replay. */
export type AdminJobArtifact = {
  name: string;
  key: string;
  case: number;
  /** When the runner will delete the bytes, if it keeps files for a set time. */
  expires?: string;
  /** When it did. The file is listed still, so the page can say it went. */
  deleted?: string;
};

export type AdminJobDetail = {
  job: SubmissionJob;
  priority: number;
  createdAt: string | null;
  trackId: string;
  trackName: string;
  competitionName: string;
  /** The one submission an ordinary job evaluates. Absent for a match. */
  submission: string | null;
  /** Empty for an ordinary job. */
  seats: AdminJobSeat[];
  artifacts: AdminJobArtifact[];
};

const readArtifacts = (value: JsonValue | undefined): AdminJobArtifact[] => {
  if (!Array.isArray(value)) return [];
  const found: AdminJobArtifact[] = [];
  for (const entry of value) {
    const item = entry as {
      case?: number;
      file?: { key?: string; name?: string };
      expires?: string;
      deleted?: string;
    } | null;
    if (!item?.file?.key) continue;
    found.push({
      key: item.file.key,
      name: item.file.name ?? "file",
      case: item.case ?? 0,
      ...(typeof item.expires === "string" ? { expires: item.expires } : {}),
      ...(typeof item.deleted === "string" ? { deleted: item.deleted } : {}),
    });
  }
  return found;
};

/**
 * Any job in a competition, by its own id.
 *
 * A match belongs to no one submission, so it has no place on a submission's
 * page and needs somewhere of its own: this is where an organiser reads the log
 * of a match that ended without a result.
 */
const getAdminJob = createServerFn({ method: "GET" })
  .inputValidator(z.object({ competitionId: z.string(), jobId: z.string() }))
  .handler(async ({ data }): Promise<AdminJobDetail | null> => {
    await ensureAdmin();

    const job = await unsafe(jobs.get(data.jobId)).catch(() => undefined);
    if (!job) return null;

    const track = await unsafe(sdk.jobs.trackOf(job.id)).catch(() => undefined);
    // The same rule the submission page applies: a job from another competition
    // is as absent from this one as a job that never existed.
    if (!track || track.competition !== data.competitionId) return null;

    const [competition, read, taken] = await Promise.all([
      unsafe(sdk.competitions.get(track.competition)),
      readJob(job),
      unsafe(sdk.jobs.seats(job.id)),
    ]);

    const rows = Array.isArray(read.result) ? read.result : [];
    const seats = await Promise.all(
      taken.map(async (seat): Promise<AdminJobSeat> => {
        const submission = await unsafe(submissions.get(seat.submission)).catch(() => undefined);
        const user = submission
          ? await unsafe(users.get(submission.user)).catch(() => undefined)
          : undefined;
        return {
          position: seat.position,
          submission: seat.submission,
          user: submission?.user ?? "",
          userName: user?.name || submission?.user || "Deleted submission",
          row: (rows[seat.position] ?? null) as JsonValue,
        };
      }),
    );

    return {
      job: read,
      priority: job.priority ?? 0,
      createdAt: job.createdAt ? new Date(job.createdAt).toISOString() : null,
      trackId: track.id,
      trackName: track.name ?? track.id,
      competitionName: competition.name ?? competition.id,
      submission: job.submission || null,
      seats,
      artifacts: readArtifacts(
        read.outputs.find((output) => output.reference === reference.std.artifacts)?.value,
      ),
    };
  });

/**
 * Score this submission again, without a new submission.
 *
 * The organiser's version of the button an entrant has on their own submission.
 * It exists here because the reason to use it is usually the organiser's: a
 * runner that was misconfigured when the deadline passed, or a batch of jobs
 * that died on a machine that has since been fixed.
 */
const rerunAdminSubmission = createServerFn({ method: "POST" })
  .inputValidator(z.object({ competitionId: z.string(), submissionId: z.string() }))
  .handler(async ({ data }) => {
    await ensureAdmin();

    const submission = await unsafe(submissions.get(data.submissionId));
    const track = await unsafe(tracks.get(submission.track));
    if (track.competition !== data.competitionId) {
      throw new Error("That submission does not belong to this competition.");
    }

    return unsafe(sdk.jobs.createFromSubmission(submission.id));
  });

export function useDashboardCompetitions() {
  const listFn = useServerFn(listDashboardCompetitions);
  return useQuery({
    queryKey: ["dashboardCompetitions"],
    queryFn: () => listFn(),
  });
}

export function useCompetitionActivity(competitionId?: string) {
  const getActivity = useServerFn(getCompetitionActivity);
  return useQuery({
    queryKey: ["competitionActivity", competitionId],
    queryFn: competitionId
      ? () => getActivity({ data: competitionId }) as Promise<CompetitionActivity>
      : skipToken,
  });
}

export function useParticipant(competitionId?: string, user?: string) {
  const getParticipantFn = useServerFn(getParticipant);
  return useQuery({
    queryKey: ["dashboardParticipant", competitionId, user],
    queryFn:
      competitionId && user
        ? () =>
            getParticipantFn({ data: { competitionId, user } }) as Promise<ParticipantDetail | null>
        : skipToken,
  });
}

export function useAdminSubmission(competitionId?: string, submissionId?: string) {
  const getSubmission = useServerFn(getAdminSubmission);
  return useQuery({
    queryKey: ["dashboardSubmission", competitionId, submissionId],
    // A run in progress settles on its own, so the page follows it rather than
    // asking the reader to reload.
    refetchInterval: 2000,
    queryFn:
      competitionId && submissionId
        ? () =>
            getSubmission({
              data: { competitionId, submissionId },
            }) as Promise<AdminSubmissionDetail | null>
        : skipToken,
  });
}

export function useAdminJob(competitionId?: string, jobId?: string) {
  const getJob = useServerFn(getAdminJob);
  return useQuery({
    queryKey: ["dashboardJob", competitionId, jobId],
    // Followed while it runs, as a submission's page is.
    refetchInterval: 2000,
    queryFn:
      competitionId && jobId
        ? () => getJob({ data: { competitionId, jobId } }) as Promise<AdminJobDetail | null>
        : skipToken,
  });
}

export { rerunAdminSubmission };
