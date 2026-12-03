import { DeadlinePanel } from "@/components/deadline-panel";
import { StandingsPanel } from "@/components/standings-panel";
import { YourCompetitionPanel } from "@/components/your-competition-panel";
import type { CompetitionOverview } from "@/lib/competition-overview-fn";

type OverviewRailProps = Pick<
  CompetitionOverview,
  | "tracksWithReports"
  | "standings"
  | "standingsLoading"
  | "isSignedIn"
  | "userName"
  | "enrolledTrackIds"
  | "mySubmissionsByTrack"
  | "myLoading"
> & { competitionId: string };

/**
 * Deadline, then standings, then you.
 *
 * It runs from what is true of the competition to what is true of the reader,
 * and the deadline goes first because it is the only one that expires.
 */
export function OverviewRail({
  competitionId,
  tracksWithReports,
  standings,
  standingsLoading,
  isSignedIn,
  userName,
  enrolledTrackIds,
  mySubmissionsByTrack,
  myLoading,
}: OverviewRailProps) {
  return (
    <aside className="space-y-cards lg:sticky lg:top-gutter lg:self-start">
      <DeadlinePanel tracks={tracksWithReports} />

      <StandingsPanel
        competitionId={competitionId}
        standings={standings}
        isLoading={standingsLoading}
      />

      <YourCompetitionPanel
        competitionId={competitionId}
        isSignedIn={isSignedIn}
        isLoading={myLoading}
        name={userName}
        tracks={tracksWithReports}
        enrolledTrackIds={enrolledTrackIds}
        submissionsByTrack={mySubmissionsByTrack}
        standings={standings}
      />
    </aside>
  );
}
