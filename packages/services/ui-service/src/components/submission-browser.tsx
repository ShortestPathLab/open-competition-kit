import { DataBrowser, type DataBrowserFilterOption } from "@/components/data-browser";
import { JobStatusBadge } from "@/components/job-status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { Fragment, useMemo } from "react";
import type { SubmissionBrowserItem, SubmissionOutcome } from "@/lib/submission-fn";
import {
  describeJobStatus,
  formatScore,
  readResult,
  resultHeading,
  summariseBody,
  type BodySummary,
} from "@/lib/submission-readout";

interface SubmissionBrowserProps {
  submissions: SubmissionBrowserItem[];
  isSessionLoading: boolean;
  isSignedIn: boolean;
  isLoading: boolean;
  /**
   * What each submission's newest run produced, keyed by submission id. Loaded
   * separately from the list, so the result column can arrive late.
   */
  outcomes?: Record<string, SubmissionOutcome>;
  outcomesLoading?: boolean;
  searchPlaceholder?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  noResultsTitle?: string;
  noResultsDescription?: string;
  /**
   * Off when the deployment has one track. Every row would then show the same
   * track name, so the column is dropped.
   */
  showTrack?: boolean;
}

function deriveTrackOptions(submissions: SubmissionBrowserItem[]): DataBrowserFilterOption[] {
  const byId = new Map<string, DataBrowserFilterOption>();
  submissions.forEach((submission) => {
    if (!byId.has(submission.trackId)) {
      byId.set(submission.trackId, {
        value: submission.trackId,
        label: `${submission.competitionName} / ${submission.trackName}`,
      });
    }
  });
  return [...byId.values()];
}

const ROW_COLUMNS =
  "grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,12rem)_3.5rem_7rem_1rem] sm:items-center";

/** The same grid without the track column. */
const ROW_COLUMNS_NO_TRACK =
  "grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,1fr)_3.5rem_7rem_1rem] sm:items-center";

/** What the newest run produced, in the width of a column. */
function ResultCell({ outcome, loading }: { outcome?: SubmissionOutcome; loading: boolean }) {
  if (loading && !outcome) {
    return <Skeleton className="h-5 w-16 justify-self-end" aria-label="Loading result" />;
  }

  if (!outcome || outcome.runs === 0) {
    return <span className="justify-self-end text-sm text-muted-foreground">Not run</span>;
  }

  // A package's figure, such as a rating, stands for the submission where
  // there is one. The run behind it may be a check set whose score means
  // little.
  if (outcome.figure) {
    return (
      <span
        title={outcome.figure.label}
        className="justify-self-end text-sm font-semibold tabular-nums"
      >
        {outcome.figure.value}
      </span>
    );
  }

  const headline = readResult(outcome.result).headline;
  const { tone } = describeJobStatus(outcome.status);

  // A number where there is one, and the status word where there is not. A
  // failed run has no score to print, and printing zero would invent one.
  if (headline && tone !== "destructive") {
    return (
      <span className={cn("justify-self-end text-sm font-semibold tabular-nums")}>
        {formatScore(headline.value)}
      </span>
    );
  }

  return (
    <span className="justify-self-end">
      <JobStatusBadge status={outcome.status} />
    </span>
  );
}

/**
 * What the entrant submitted, in the one line a row has under the id.
 *
 * Each answer shrinks on its own rather than the line truncating as a whole, so
 * a long repository name gives up its middle before a short branch name is lost
 * altogether. The branch is usually the only thing that differs between two
 * submissions to the same track, which is what makes this line worth the space.
 */
function BodySummaryLine({ summary }: { summary: BodySummary }) {
  const { file, facts } = summary;

  if (!file && facts.length === 0) {
    return (
      <span className="mt-0.5 block text-sm text-muted-foreground">No submission details</span>
    );
  }

  // A single answer is named by being the only one, so its label is furniture.
  const labelled = facts.length > 1;

  return (
    <span className="mt-0.5 flex items-baseline gap-x-2 text-sm text-muted-foreground">
      {file ? <span className="min-w-0 truncate text-foreground">{file}</span> : null}
      {facts.map((fact, index) => (
        <Fragment key={`${fact.label}-${index}`}>
          {file || index > 0 ? (
            <span aria-hidden className="shrink-0">
              ·
            </span>
          ) : null}
          <span className="min-w-0 truncate">
            {labelled && fact.label ? `${fact.label} ` : null}
            <span className="text-foreground">{fact.value}</span>
          </span>
        </Fragment>
      ))}
    </span>
  );
}

function SubmissionRow({
  submission,
  outcome,
  outcomesLoading,
  showCompetition,
  showTrack,
}: {
  submission: SubmissionBrowserItem;
  outcome?: SubmissionOutcome;
  outcomesLoading: boolean;
  showCompetition: boolean;
  showTrack: boolean;
}) {
  const summary = summariseBody(submission.body);

  return (
    <Link
      to="/me/submissions/$submissionId"
      params={{ submissionId: submission.id }}
      className={cn(
        showTrack ? ROW_COLUMNS : ROW_COLUMNS_NO_TRACK,
        "px-inset py-3 transition-colors hover:bg-muted",
      )}
    >
      <span className="min-w-0">
        {/* The attempt number rather than the cuid. Two submissions to one
            track are told apart by which came first, which is what a competitor
            counts anyway, and the id is on the submission's own page for
            anybody who needs to quote it. */}
        <span className="block text-sm font-medium">Submission {submission.number}</span>
        {/* The body is `JSON.stringify` of the form values, so the row reads the
            answers out of it rather than clamping three lines of punctuation. */}
        <BodySummaryLine summary={summary} />
      </span>

      {showTrack ? (
        <span className="hidden min-w-0 text-sm sm:block">
          <span className="block truncate">{submission.trackName}</span>
          {showCompetition ? (
            <span className="block truncate text-xs text-muted-foreground">
              {submission.competitionName}
            </span>
          ) : null}
        </span>
      ) : null}

      <span className="hidden text-right text-sm text-muted-foreground tabular-nums sm:block">
        {outcome?.runs ?? 0}
      </span>

      <ResultCell outcome={outcome} loading={outcomesLoading} />

      <ChevronRight className="hidden size-4 text-muted-foreground sm:block" />
    </Link>
  );
}

/**
 * Submissions as a table, in the order given.
 *
 * On its own so the full list and a preview of it are the same rows under the
 * same headings.
 */
export function SubmissionTable({
  submissions,
  outcomes,
  outcomesLoading = false,
  showCompetition,
  showTrack,
  nested = false,
  className,
}: {
  submissions: SubmissionBrowserItem[];
  outcomes?: Record<string, SubmissionOutcome>;
  outcomesLoading?: boolean;
  showCompetition: boolean;
  showTrack: boolean;
  /**
   * Inside a card, under its header. The table then sits flush with the card's
   * edges, and its heading row takes the card's fill: the card's own header
   * already separates it from what is above. Standing alone, the heading row
   * takes the footer fill, so it reads as the top of a card.
   */
  nested?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden bg-card",
        !nested && "rounded-xl border border-border",
        className,
      )}
    >
      <div
        className={cn(
          showTrack ? ROW_COLUMNS : ROW_COLUMNS_NO_TRACK,
          "border-b border-border px-inset py-2.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase",
          nested ? "bg-card" : "bg-panel-footer",
        )}
      >
        <span>Submission</span>
        {showTrack ? <span className="hidden sm:block">Track</span> : null}
        <span className="hidden text-right sm:block">Runs</span>
        <span className="justify-self-end">
          {resultHeading(submissions.map((submission) => outcomes?.[submission.id]?.figure))}
        </span>
        <span className="hidden sm:block" />
      </div>
      <div className="divide-y divide-border">
        {submissions.map((submission) => (
          <SubmissionRow
            key={submission.id}
            submission={submission}
            outcome={outcomes?.[submission.id]}
            outcomesLoading={outcomesLoading}
            showCompetition={showCompetition}
            showTrack={showTrack}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Every submission the reader has made, as a ledger.
 *
 * The id leads because it is the only thing that tells two submissions to the
 * same track apart. The track name used to be the row's title, which made five
 * attempts at one assignment five identical headings.
 */
export function SubmissionBrowser({
  submissions,
  isSessionLoading,
  isSignedIn,
  isLoading,
  outcomes,
  outcomesLoading = false,
  // The id no longer leads the row, but it is still what somebody pastes in
  // from a support thread, so it stays searchable and stays named last.
  searchPlaceholder,
  emptyTitle = "No submissions yet",
  emptyDescription = "Submit your work to a track.",
  noResultsTitle = "No submissions match your filters",
  noResultsDescription,
  showTrack = true,
}: SubmissionBrowserProps) {
  // One chip would select the same rows as "All", so a filter needs at least
  // two tracks. The options come from the reader's own submissions, which can
  // span fewer tracks than the deployment has.
  const trackOptions = useMemo(() => {
    const options = deriveTrackOptions(submissions);
    return options.length > 1 ? options : [];
  }, [submissions]);
  const hasTrackFilter = trackOptions.length > 0;
  // Only worth a line of its own when the list spans more than one competition.
  const showCompetition = useMemo(
    () => new Set(submissions.map((submission) => submission.competitionId)).size > 1,
    [submissions],
  );

  return (
    <DataBrowser
      items={submissions}
      isSessionLoading={isSessionLoading}
      isSignedIn={isSignedIn}
      isLoading={isLoading}
      searchPlaceholder={
        searchPlaceholder ??
        (showTrack
          ? "Search by track, content, or submission ID"
          : "Search by content or submission ID")
      }
      filterOptions={trackOptions}
      getFilterValue={(submission) => submission.trackId}
      matchesSearch={(submission, query) =>
        [submission.id, submission.trackName, submission.competitionName, submission.body]
          .join(" ")
          .toLowerCase()
          .includes(query)
      }
      signInTitle="Sign in to view your submissions"
      signInDescription="View your submissions across competitions."
      loadingLabel="Loading your submissions..."
      emptyTitle={emptyTitle}
      emptyDescription={emptyDescription}
      noResultsTitle={noResultsTitle}
      noResultsDescription={
        noResultsDescription ??
        (hasTrackFilter
          ? "Try another search or select all tracks."
          : "Try a different search term.")
      }
      renderResults={(filtered) => (
        <SubmissionTable
          // Newest first. `listUserSubmissions` returns them in creation
          // order, which is the only ordering available: no record in the
          // kit carries a created instant yet.
          // TODO(api): a `createdAt` on a submission would give this list a
          // When column and let it group by day, as the mockup does.
          submissions={[...filtered].reverse()}
          outcomes={outcomes}
          outcomesLoading={outcomesLoading}
          showCompetition={showCompetition}
          showTrack={showTrack}
        />
      )}
    />
  );
}
