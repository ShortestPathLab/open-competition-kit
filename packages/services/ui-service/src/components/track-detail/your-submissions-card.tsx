import { Panel, PanelBody, PanelFooter, PanelHeader, PanelTitle } from "@/components/panel";
import { SubmissionTable } from "@/components/submission-browser";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { authClient } from "@/lib/auth-client";
import { useUserSubmissionOutcomes, useUserSubmissions } from "@/lib/submission-fn";
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

const PREVIEW_COUNT = 5;

/**
 * The reader's newest submissions to one track, and the two things to do
 * about them: make another, or see them all.
 */
export function YourSubmissionsCard({
  competitionId,
  trackId,
}: {
  competitionId: string;
  trackId: string;
}) {
  const { data: session } = authClient.useSession();
  const userId = session?.user?.id;
  const { data: all, isLoading } = useUserSubmissions(userId);
  const { data: outcomes, isLoading: outcomesLoading } = useUserSubmissionOutcomes(userId);

  const mine = (all ?? []).filter((submission) => submission.trackId === trackId);

  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>Your submissions</PanelTitle>
        {mine.length > PREVIEW_COUNT ? (
          <span className="text-xs text-muted-foreground">
            The newest {PREVIEW_COUNT} of {mine.length}
          </span>
        ) : null}
      </PanelHeader>
      {isLoading || !all ? (
        <PanelBody>
          <Skeleton className="h-16 w-full" aria-label="Loading" />
        </PanelBody>
      ) : mine.length === 0 ? (
        <PanelBody className="text-sm text-muted-foreground">
          No submissions to this track yet.
        </PanelBody>
      ) : (
        <SubmissionTable
          // Newest first. The list arrives in creation order.
          submissions={[...mine].reverse().slice(0, PREVIEW_COUNT)}
          outcomes={outcomes}
          outcomesLoading={outcomesLoading || !outcomes}
          showCompetition={false}
          showTrack={false}
          className="rounded-none border-0 [&_a]:px-5 [&>div:first-child]:px-5"
        />
      )}
      <PanelFooter>
        <Button
          render={
            <Link
              to="/competitions/$id/submissions/new"
              params={{ id: competitionId }}
              search={{ trackId }}
            />
          }
        >
          Make submission
          <ArrowRight />
        </Button>
        <Button
          variant="outline"
          render={<Link to="/competitions/$id/submissions" params={{ id: competitionId }} />}
        >
          All submissions
        </Button>
      </PanelFooter>
    </Panel>
  );
}
