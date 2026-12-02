import { BrowseCompetitionsButton } from "@/components/browse-competitions-button";
import { latestResult } from "@/components/enrolment-browser";
import { MePageHeader } from "@/components/me-page-header";
import { EnrolmentsPanel, SoleEnrolmentPanel } from "@/components/me-overview/enrolments-panel";
import { SignedOut } from "@/components/me-overview/signed-out";
import { SubmissionsPanel } from "@/components/me-overview/submissions-panel";
import { HeaderStats, PageBody } from "@/components/page-header-band";
import { ListSkeleton } from "@/components/skeletons";
import { Stat } from "@/components/stat-strip";
import { SurfaceSlot } from "@/components/surface-slot";
import { useSingleEntity } from "@/lib/competition-fn";
import { useMeOverview } from "@/lib/me-overview-fn";
import { useUserSubmissionOutcomes } from "@/lib/submission-fn";
import { cn } from "@/lib/utils";
import { surface } from "@open-competition-kit/sdk/surface";
import type { GateReport } from "@open-competition-kit/sdk/gate";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/me/")({
  component: MeIndexPage,
});

/** Stable identity for a track nothing has reported on yet. */
const NO_REPORTS: GateReport[] = [];

function MeIndexPage() {
  const { signedIn, loading, userId, enrolments, submissions, reports, stats } = useMeOverview();
  const { competition, oneTrack } = useSingleEntity();
  // The submissions table shows each one's result, and so does the one-track
  // panel.
  const { data: outcomes, isLoading: outcomesLoading } = useUserSubmissionOutcomes(userId);
  const ready = signedIn && !loading;

  const sole = oneTrack ? enrolments[0] : undefined;

  return (
    <>
      <MePageHeader
        // The area is named in the breadcrumb, so the title names the page, the
        // way every section under it does. Titling this one "Your competitions"
        // as well made the two lines say the same thing twice, and it left the
        // breadcrumb stopping a step short of every sibling's.
        title="Overview"
        description="Everything you have entered, in one place."
        actions={<BrowseCompetitionsButton />}
        // Only once there is a signed-in reader for these to be about. Signed
        // out, a strip of zeroes reads as an empty account rather than as a
        // prompt to sign in.
        //
        // A count that can only be 0 or 1 because the deployment has one
        // competition or one track is left out. The panels below already show it.
        meta={
          ready ? (
            <HeaderStats>
              {competition ? null : <Stat label="Competitions" value={stats.competitions} />}
              {oneTrack ? null : <Stat label="Enrolled tracks" value={stats.tracks} />}
              <Stat label="Submissions" value={stats.submissions} />
              <Stat label="Closing soon" value={stats.closing} />
            </HeaderStats>
          ) : undefined
        }
        tabs
      />

      <PageBody className="space-y-6">
        {/* Above the two lists, and only for a signed-in reader: an account-wide
            note from a package is about the reader, and the lists below are only
            the parts of that the product happens to know about. */}
        {ready ? (
          <SurfaceSlot surface={surface.std.meOverview} subject={{}} layout="inline" />
        ) : null}

        {loading ? (
          <ListSkeleton aria-label="Loading your competitions..." />
        ) : !signedIn ? (
          <SignedOut />
        ) : (
          // Stacked in one-track mode: the full enrolment row needs the page's
          // width, and it would be squeezed into half of it beside submissions.
          <div className={cn("grid gap-6", !oneTrack && "xl:grid-cols-2")}>
            {oneTrack ? (
              <SoleEnrolmentPanel
                enrolment={sole}
                reports={(sole && reports?.[sole.track.id]) ?? NO_REPORTS}
                result={
                  sole
                    ? latestResult(
                        sole.submissions.map((submission) => submission.id),
                        outcomes,
                      )
                    : undefined
                }
                competitionName={competition?.name}
              />
            ) : (
              <EnrolmentsPanel enrolments={enrolments} soleCompetitionName={competition?.name} />
            )}
            <SubmissionsPanel
              submissions={submissions}
              outcomes={outcomes}
              outcomesLoading={outcomesLoading || !outcomes}
              showTrack={!oneTrack}
              showCompetition={!competition}
            />
          </div>
        )}
      </PageBody>
    </>
  );
}
