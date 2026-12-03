import { MePageHeader, type MeCrumb } from "@/components/me-page-header";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import { Loader2, Plus, RotateCcw } from "lucide-react";
import type { SubmissionDetail, SubmissionJob } from "@/lib/submission-fn";
import type { ResultReadout } from "@/lib/submission-readout";
import { CopyId } from "./parts";
import { SubmissionStats } from "./stats";

export function SubmissionHeader({
  detail,
  trail,
  jobs,
  selectedJob,
  selectedIndex,
  readout,
  onRerun,
  rerunning,
}: {
  detail: SubmissionDetail;
  trail: MeCrumb[];
  jobs: SubmissionJob[];
  selectedJob?: SubmissionJob;
  selectedIndex: number;
  readout: ResultReadout;
  onRerun: () => void;
  rerunning: boolean;
}) {
  return (
    <MePageHeader
      trail={trail}
      crumb={`Submission ${detail.number}`}
      title={detail.trackName}
      description={
        <>
          <span className="block text-foreground">{detail.competitionName}</span>
          <CopyId value={detail.id} />
        </>
      }
      actions={
        <>
          {/* Running again scores the same submission, so the header carries both
              that and the way to send a different one. */}
          {detail.canRerun ? (
            <Button
              variant="outline"
              size="lg"
              className="h-10 px-5"
              onClick={onRerun}
              disabled={rerunning}
            >
              {rerunning ? <Loader2 className="animate-spin" /> : <RotateCcw />}
              Run again
            </Button>
          ) : null}
          <Button
            size="lg"
            className="h-10 px-5"
            render={
              <Link
                to="/competitions/$id/submissions/new"
                params={{ id: detail.competitionId }}
                search={{ trackId: detail.trackId }}
              />
            }
          >
            <Plus />
            New submission
          </Button>
        </>
      }
      meta={
        <SubmissionStats
          submissionId={detail.id}
          jobs={jobs}
          selectedJob={selectedJob}
          selectedIndex={selectedIndex}
          readout={readout}
        />
      }
    />
  );
}
