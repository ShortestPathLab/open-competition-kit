import { NewSubmissionButton } from "@/components/enrolment-browser";
import { Panel, PanelBody, PanelFooter, PanelHeader, PanelTitle } from "@/components/panel";
import { SubmissionTable } from "@/components/submission-browser";
import { Skeleton } from "@/components/ui/skeleton";
import { authClient } from "@/lib/auth-client";
import type { EnrolmentSummary } from "@/lib/competition-data";
import { useUserSubmissionOutcomes, useUserSubmissions } from "@/lib/submission-fn";
import type { GateReport } from "@open-competition-kit/sdk/gate";

/** Every submission made under one enrolment, newest first. */
export function EnrolmentSubmissionsCard({
  enrolment,
  reports,
}: {
  enrolment: EnrolmentSummary;
  reports: readonly GateReport[];
}) {
  const { data: session } = authClient.useSession();
  const userId = session?.user?.id;
  const { data: all, isLoading } = useUserSubmissions(userId);
  const { data: outcomes, isLoading: outcomesLoading } = useUserSubmissionOutcomes(userId);

  const mine = (all ?? []).filter((submission) => submission.trackId === enrolment.track.id);

  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>Submissions</PanelTitle>
        {mine.length ? (
          <span className="text-xs text-muted-foreground tabular-nums">{mine.length}</span>
        ) : null}
      </PanelHeader>
      {isLoading || !all ? (
        <PanelBody>
          <Skeleton className="h-16 w-full" aria-label="Loading" />
        </PanelBody>
      ) : mine.length === 0 ? (
        <PanelBody className="text-sm text-muted-foreground">No submissions yet.</PanelBody>
      ) : (
        <SubmissionTable
          // Newest first. The list arrives in creation order.
          submissions={[...mine].reverse()}
          outcomes={outcomes}
          outcomesLoading={outcomesLoading || !outcomes}
          showCompetition={false}
          showTrack={false}
          nested
        />
      )}
      <PanelFooter>
        <NewSubmissionButton enrolment={enrolment} reports={reports} />
      </PanelFooter>
    </Panel>
  );
}
