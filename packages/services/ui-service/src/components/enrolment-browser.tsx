import { DataBrowser, type DataBrowserFilterOption } from "@/components/data-browser";
import { CompetitionIcon } from "@/components/entity-icon";
import { Panel, PanelHeader, PanelTitle } from "@/components/panel";
import { LabelledCell, phaseOf, WindowStatus } from "@/components/submission-window";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import type { EnrolmentSummary } from "@/lib/competition-data";
import type { SubmissionOutcome } from "@/lib/submission-fn";
import type { GateReport } from "@open-competition-kit/sdk/gate";
import { formatScore, readResult } from "@/lib/submission-readout";
import { useMemo, type ComponentProps } from "react";

/** The newest result for a track, when the outcomes query has produced one. */
export type EnrolmentResult = { label: string; value: string };

/**
 * The newest result for a track, which is a fact, rather than the best one,
 * which is not.
 *
 * Nothing on a submission says whether a higher score is better. Only the
 * leaderboard's `from.rank` knows, and it is not read here, so calling the
 * largest number "best" would be guessing at a direction the organiser never
 * stated.
 *
 * A package's figure for a submission, such as its rating, comes before the
 * run's score, the same as in a list of submissions.
 */
export function latestResult(
  submissionIds: string[],
  outcomes: Record<string, SubmissionOutcome> | undefined,
): EnrolmentResult | undefined {
  if (!outcomes) return undefined;

  for (const id of [...submissionIds].reverse()) {
    const figure = outcomes[id]?.figure;
    if (figure) return { label: `Latest ${figure.label.toLowerCase()}`, value: figure.value };

    const headline = readResult(outcomes[id]?.result).headline;
    if (headline) {
      return {
        label: `Latest ${headline.label.toLowerCase()}`,
        value: formatScore(headline.value),
      };
    }
  }

  return undefined;
}

interface EnrolmentBrowserProps {
  enrolments: EnrolmentSummary[];
  isSessionLoading: boolean;
  isSignedIn: boolean;
  isLoading: boolean;
  /** Keyed by track id. A missing entry just shows the submission count. */
  results?: Record<string, EnrolmentResult | undefined>;
  /**
   * What the installed gates say about each track, keyed by track id.
   *
   * Passed in rather than fetched here, so the page that already asked about
   * these tracks for its own header does not ask a second time.
   */
  reports?: Record<string, GateReport[] | undefined>;
}

type Group = {
  competition: EnrolmentSummary["competition"];
  enrolments: EnrolmentSummary[];
  submissions: number;
};

/**
 * Enrolments gathered under the competition each one belongs to.
 *
 * An enrolment is a track inside a competition, so the list nests the way the
 * data does. Flattened, the competition's name appeared in every row and the
 * whole page read as one long repeated string.
 */
function groupByCompetition(enrolments: EnrolmentSummary[]): Group[] {
  const groups = new Map<string, Group>();

  for (const enrolment of enrolments) {
    const existing = groups.get(enrolment.competition.id);
    if (existing) {
      existing.enrolments.push(enrolment);
      existing.submissions += enrolment.submissions.length;
    } else {
      groups.set(enrolment.competition.id, {
        competition: enrolment.competition,
        enrolments: [enrolment],
        submissions: enrolment.submissions.length,
      });
    }
  }

  return [...groups.values()];
}

/**
 * The button that makes a submission to an enrolled track, or says why it
 * cannot. It stays when the track is not open rather than vanishing, which
 * would leave a closed row looking broken.
 */
export function NewSubmissionButton({
  enrolment,
  reports,
  size,
  className,
}: {
  enrolment: EnrolmentSummary;
  reports: readonly GateReport[];
  size?: ComponentProps<typeof Button>["size"];
  className?: string;
}) {
  const { track, competition } = enrolment;
  const phase = phaseOf(reports, Date.now());

  if (phase === "closed") {
    return (
      <Button variant="outline" size={size} className={className} disabled>
        Closed
      </Button>
    );
  }
  if (phase === "upcoming") {
    return (
      <Button size={size} className={className} disabled>
        Not open yet
      </Button>
    );
  }
  return (
    <Button
      size={size}
      className={className}
      render={
        <Link
          to="/competitions/$id/submissions/new"
          params={{ id: competition.id }}
          search={{ trackId: track.id }}
        />
      }
    >
      {enrolment.submissions.length === 0 ? "First submission" : "New submission"}
    </Button>
  );
}

/** What to do with an enrolment: submit to it, and open its own page. */
export function EnrolmentActions({
  enrolment,
  reports,
}: {
  enrolment: EnrolmentSummary;
  reports: readonly GateReport[];
}) {
  return (
    <>
      <NewSubmissionButton enrolment={enrolment} reports={reports} />
      <Button
        variant="outline"
        render={<Link to="/me/enrolments/$trackId" params={{ trackId: enrolment.track.id }} />}
      >
        Open enrolment
        <ArrowRight />
      </Button>
    </>
  );
}

export function EnrolmentRow({
  enrolment,
  reports,
  result,
  actions = true,
}: {
  enrolment: EnrolmentSummary;
  reports: readonly GateReport[];
  result?: EnrolmentResult;
  /** Off where the caller puts `EnrolmentActions` in a footer of its own. */
  actions?: boolean;
}) {
  const { track } = enrolment;

  return (
    <div
      className={cn(
        "grid gap-4 px-inset py-4 sm:items-center",
        actions
          ? "sm:grid-cols-[minmax(0,1fr)_7rem_15rem_7rem_17rem]"
          : "sm:grid-cols-[minmax(0,1fr)_7rem_15rem_7rem]",
      )}
    >
      <div className="min-w-0">
        <Link
          to="/me/enrolments/$trackId"
          params={{ trackId: track.id }}
          className="text-sm font-semibold hover:text-primary"
        >
          {track.name}
        </Link>
        <p className="mt-1 line-clamp-1 text-sm text-muted-foreground">{track.description}</p>
      </div>

      <WindowStatus reports={reports} />

      <LabelledCell label={result ? result.label : "Submissions"}>
        <span className="tabular-nums">{result ? result.value : enrolment.submissions.length}</span>
      </LabelledCell>

      {/* A fixed column with the buttons at its right edge. Each row is its own
          grid, so a column sized by its buttons would land somewhere different
          on every row whose labels differ. */}
      {actions ? (
        <div className="flex items-center gap-2 sm:justify-end">
          <EnrolmentActions enrolment={enrolment} reports={reports} />
        </div>
      ) : null}
    </div>
  );
}

/**
 * No chips. They were derived from the enrolled tracks themselves, so each one
 * narrowed the list to exactly one row. Grouping by competition does the work
 * they were pretending to do.
 */
const NO_FILTERS: DataBrowserFilterOption[] = [];

/** Stable identity for a track nothing has reported on yet. */
const NO_REPORTS: GateReport[] = [];

export function EnrolmentBrowser({
  enrolments,
  isSessionLoading,
  isSignedIn,
  isLoading,
  results,
  reports,
}: EnrolmentBrowserProps) {
  // Search earns its place once the list is longer than a screen.
  const searchable = enrolments.length > 6;
  const groups = useMemo(() => groupByCompetition(enrolments), [enrolments]);

  return (
    <DataBrowser
      items={enrolments}
      isSessionLoading={isSessionLoading}
      isSignedIn={isSignedIn}
      isLoading={isLoading}
      searchable={searchable}
      searchPlaceholder="Search by track, competition, or description"
      filterOptions={NO_FILTERS}
      getFilterValue={(enrolment) => enrolment.track.id}
      matchesSearch={(enrolment, query) =>
        [enrolment.track.name, enrolment.competition.name, enrolment.track.description]
          .join(" ")
          .toLowerCase()
          .includes(query)
      }
      signInTitle="Sign in to see enrolments"
      signInDescription="View the tracks you've entered."
      loadingLabel="Loading enrolments..."
      emptyTitle="No enrolments yet"
      emptyDescription="Enrol in a track to see it here."
      noResultsTitle="No enrolments match your search"
      noResultsDescription="Try a different track or competition name."
      renderResults={(filtered) => (
        <div className="flex flex-col gap-cards">
          {(searchable ? groupByCompetition(filtered) : groups).map((group) => (
            <Panel key={group.competition.id}>
              <PanelHeader className="flex-nowrap gap-3">
                <CompetitionIcon
                  name={group.competition.name}
                  icon={group.competition.icon}
                  className="size-8 rounded-lg"
                />
                <div className="min-w-0 flex-1">
                  <PanelTitle>
                    <Link
                      to="/competitions/$id"
                      params={{ id: group.competition.id }}
                      className="hover:text-primary"
                    >
                      {group.competition.name}
                    </Link>
                  </PanelTitle>
                  <p className="text-xs text-muted-foreground">{group.competition.organiser}</p>
                </div>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {group.enrolments.length} {group.enrolments.length === 1 ? "track" : "tracks"}{" "}
                  &middot; {group.submissions}{" "}
                  {group.submissions === 1 ? "submission" : "submissions"}
                </span>
              </PanelHeader>
              <div className="divide-y divide-border">
                {group.enrolments.map((enrolment) => (
                  <EnrolmentRow
                    key={enrolment.id}
                    enrolment={enrolment}
                    reports={reports?.[enrolment.track.id] ?? NO_REPORTS}
                    result={results?.[enrolment.track.id]}
                  />
                ))}
              </div>
            </Panel>
          ))}
        </div>
      )}
    />
  );
}
