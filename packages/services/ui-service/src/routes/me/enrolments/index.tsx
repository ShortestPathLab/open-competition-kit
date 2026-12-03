import { BrowseCompetitionsButton } from "@/components/browse-competitions-button";
import {
  EnrolmentBrowser,
  latestResult,
  type EnrolmentResult,
} from "@/components/enrolment-browser";
import { MePageHeader } from "@/components/me-page-header";
import { HeaderStats, PageBody } from "@/components/page-header-band";
import { Stat } from "@/components/stat-strip";
import { phaseOf } from "@/components/submission-window";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { authClient } from "@/lib/auth-client";
import { useSingleEntity } from "@/lib/competition-fn";
import { useUserEnrolments } from "@/lib/enrolment-fn";
import { useGateReports } from "@/lib/gate-fn";
import { useUserSubmissionOutcomes } from "@/lib/submission-fn";

// Kept with one track in the deployment as well: each row leads to that
// enrolment's own page, which is where it is managed.
export const Route = createFileRoute("/me/enrolments/")({
  component: MeEnrolmentsPage,
});

function MeEnrolmentsPage() {
  const { competition } = useSingleEntity();
  const { data: session, isPending: sessionLoading } = authClient.useSession();
  const { data: enrolments = [], isLoading } = useUserEnrolments(session?.user?.id);
  // A second query rather than a heavier first one: the list paints from the
  // enrolments, and the result column fills in when this lands.
  const { data: outcomes } = useUserSubmissionOutcomes(session?.user?.id);
  // Asked once for every track on the page, and shared with the browser below so
  // the rows and the header stats agree about what is open.
  const { data: reports } = useGateReports(
    enrolments.map((enrolment) => enrolment.track.id),
    session?.user?.id,
  );

  const stats = useMemo(() => {
    const now = Date.now();
    const phases = enrolments.map((enrolment) => phaseOf(reports?.[enrolment.track.id] ?? [], now));

    return {
      tracks: enrolments.length,
      open: phases.filter((phase) => phase === "open" || phase === "closing").length,
      closing: phases.filter((phase) => phase === "closing").length,
      submissions: enrolments.reduce((total, enrolment) => total + enrolment.submissions.length, 0),
    };
  }, [enrolments, reports]);

  const results = useMemo(() => {
    const byTrack: Record<string, EnrolmentResult | undefined> = {};
    for (const enrolment of enrolments) {
      byTrack[enrolment.track.id] = latestResult(
        enrolment.submissions.map((submission) => submission.id),
        outcomes,
      );
    }
    return byTrack;
  }, [enrolments, outcomes]);

  return (
    <>
      <MePageHeader
        title="Enrolments"
        description={
          competition ? "Tracks you are participating in." : "Your tracks, grouped by competition."
        }
        actions={<BrowseCompetitionsButton />}
        meta={
          session?.user && enrolments.length > 0 ? (
            <HeaderStats>
              <Stat label="Enrolled tracks" value={stats.tracks} />
              <Stat label="Open now" value={stats.open} />
              <Stat label="Closing soon" value={stats.closing} />
              <Stat label="Submissions" value={stats.submissions} />
              {/* TODO(standings): the mockup also shows a best rank here. It
                  needs a per-user read across every leaderboard the reader
                  appears on, which no server function does yet. */}
            </HeaderStats>
          ) : undefined
        }
        tabs
      />
      <PageBody>
        <EnrolmentBrowser
          enrolments={enrolments}
          isSessionLoading={sessionLoading}
          isSignedIn={Boolean(session?.user)}
          isLoading={isLoading}
          results={results}
          reports={reports}
        />
      </PageBody>
    </>
  );
}
