import { JobStatusBadge } from "@/components/job-status-badge";
import { MePageHeader, type MeCrumb } from "@/components/me-page-header";
import { HeaderStats } from "@/components/page-header-band";
import { Stat } from "@/components/stat-strip";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import { Loader2, Plus, RotateCcw } from "lucide-react";
import type { SubmissionDetail, SubmissionJob } from "@/lib/submission-fn";
import { formatResultValue, type ResultReadout } from "@/lib/submission-readout";
import { surface } from "@open-competition-kit/sdk/surface";
import { useSurfaceFacts } from "@/components/surface-slot";
import { CopyId, ResultStat } from "./parts";

const findMeta = (readout: ResultReadout, keys: string[]) =>
  readout.meta.find((entry) => keys.includes(entry.key.toLowerCase()));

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
  const runtime = findMeta(readout, ["runtime", "duration", "elapsed"]);
  const warnings = findMeta(readout, ["warning", "warnings"]);
  // Figures a package puts ahead of the run's own. Where there are any, they
  // are what the submission is judged on, so the run's score and count give
  // way to them and only its status stays.
  const contributed = useSurfaceFacts(surface.std.submissionStats, { submission: detail.id });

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
        <HeaderStats>
          {contributed.map((fact) => (
            <Stat key={fact.id} label={fact.label} value={fact.value} />
          ))}
          {contributed.length > 0 ? null : (
            <>
              <ResultStat
                job={selectedJob}
                readout={readout}
                runNumber={selectedIndex + 1}
                runCount={jobs.length}
              />
              <Stat label="Runs" value={jobs.length} />
            </>
          )}
          <Stat
            label="Last run"
            value={
              <JobStatusBadge
                status={jobs.at(-1)?.status}
                className="gap-2 text-base font-semibold [&_svg]:size-4"
              />
            }
          />
          {runtime && contributed.length === 0 ? (
            <Stat label={runtime.label} value={formatResultValue(runtime.value)} />
          ) : null}
          {warnings && contributed.length === 0 ? (
            <Stat label={warnings.label} value={formatResultValue(warnings.value)} />
          ) : null}
        </HeaderStats>
      }
    />
  );
}
