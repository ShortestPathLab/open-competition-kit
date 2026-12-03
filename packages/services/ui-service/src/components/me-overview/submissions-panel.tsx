import { Panel, PanelBody, PanelFooter, PanelHeader, PanelTitle } from "@/components/panel";
import { SubmissionTable } from "@/components/submission-browser";
import { Button } from "@/components/ui/button";
import type { UserSubmissionSummary } from "@/lib/competition-data";
import type { SubmissionOutcome } from "@/lib/submission-fn";
import { Link } from "@tanstack/react-router";
import { ClipboardList } from "lucide-react";
import { PanelEmpty } from "./preview-panel";

const PREVIEW_COUNT = 5;

/** The newest few submissions, as the same table the submissions page shows. */
export function SubmissionsPanel({
  submissions,
  outcomes,
  outcomesLoading,
  showTrack = true,
  showCompetition = true,
}: {
  submissions: UserSubmissionSummary[];
  outcomes?: Record<string, SubmissionOutcome>;
  outcomesLoading?: boolean;
  /** Off when the deployment has one track, which would put the same name on every row. */
  showTrack?: boolean;
  /** Off when the deployment has one competition. */
  showCompetition?: boolean;
}) {
  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>Submissions</PanelTitle>
      </PanelHeader>
      {submissions.length === 0 ? (
        <PanelBody>
          <PanelEmpty
            icon={<ClipboardList />}
            title="No submissions yet"
            description="Submit to a track to see your work here."
          />
        </PanelBody>
      ) : (
        <SubmissionTable
          // Newest first. The list arrives in creation order, which is the
          // order the numbering counts in.
          submissions={[...submissions].reverse().slice(0, PREVIEW_COUNT)}
          outcomes={outcomes}
          outcomesLoading={outcomesLoading}
          showCompetition={showCompetition}
          showTrack={showTrack}
          // The panel is the card. The table sits flush inside it.
          className="rounded-none border-0 [&_a]:px-5 [&>div:first-child]:px-5"
        />
      )}
      <PanelFooter>
        <Button variant="outline" render={<Link to="/me/submissions" />}>
          All submissions
        </Button>
      </PanelFooter>
    </Panel>
  );
}
