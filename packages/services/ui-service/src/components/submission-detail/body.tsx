import { SectionHeader } from "@/components/section-header";
import { SurfaceSlot } from "@/components/surface-slot";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import type { SubmissionJob } from "@/lib/submission-fn";
import { readBody, type ResultReadout } from "@/lib/submission-readout";
import { surface } from "@open-competition-kit/sdk/surface";
import { Inbox } from "lucide-react";
import type { ReactNode } from "react";
import { RunCard, useRunName } from "./parts";
import { LogsPanel, OtherOutputsPanel, ResultPanel } from "./result-panel";
import { SubmittedPanel, TrackLinksPanel } from "./submitted-panel";

/**
 * Everything under a submission page's header: its runs, what a package says
 * about it, the selected run's result and logs, and what was submitted.
 *
 * Shared by the competitor's page and the organiser's, which differ only in
 * the header around it. A support thread about a failed run goes better when
 * both people are looking at the same result, the same logs and the same body.
 */
export function SubmissionBody({
  submission,
  jobs,
  selectedJob,
  selectedIndex,
  readout,
  onSelectJob,
  noRunsHint,
  reader = "competitor",
}: {
  submission: { id: string; body: string; competitionId: string; trackId: string };
  jobs: SubmissionJob[];
  selectedJob?: SubmissionJob;
  selectedIndex: number;
  readout: ResultReadout;
  onSelectJob: (jobId: string) => void;
  /** What to do about a submission that has not run, said to whoever is reading. */
  noRunsHint?: ReactNode;
  /** Who is reading: the competitor who submitted it, or an organiser. */
  reader?: "competitor" | "organiser";
}) {
  const name = useRunName(submission.id);

  return (
    <>
      {/* With one run there is nothing to pick between, so the heading and
          the strip of runs appear from the second run on. Run again in the
          header is how a second one gets made. */}
      {jobs.length === 1 ? null : (
        <>
          <SectionHeader
            title="Evaluation history"
            description={
              jobs.length > 1
                ? "Each run evaluates the same submission. Pick one to read its result and logs."
                : "Each run evaluates the same submission."
            }
          />

          {jobs.length === 0 ? (
            <Empty className="rounded-xl border border-border bg-card">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Inbox />
                </EmptyMedia>
                <EmptyTitle>No runs yet</EmptyTitle>
                <EmptyDescription>
                  This submission has not run yet.{noRunsHint ? <> {noRunsHint}</> : null}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div
              role="group"
              aria-label="Runs for this submission"
              className="flex gap-cards overflow-x-auto pb-1"
            >
              {jobs.map((job, index) => (
                <RunCard
                  key={job.id}
                  job={job}
                  index={index}
                  selected={job.id === selectedJob?.id}
                  onSelect={() => onSelectJob(job.id)}
                  name={name}
                />
              ))}
            </div>
          )}
        </>
      )}

      <div className="grid grid-cols-1 gap-cards lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
        <div className="space-y-cards">
          {/* What a package says matters most about this submission, ahead of
              its own run. A head-to-head track puts its matches here. */}
          <SurfaceSlot
            surface={surface.std.submissionMain}
            subject={{ submission: submission.id }}
            layout="inline"
          />
          <ResultPanel
            job={selectedJob}
            readout={readout}
            runNumber={jobs.length > 1 ? selectedIndex + 1 : undefined}
            name={name}
          />
          <LogsPanel job={selectedJob} />

          {/* Keyed by the run, so a package that keeps something per attempt (a
              workflow, an artefact, a log elsewhere) points at this one rather
              than at the submission behind all of them. */}
          {selectedJob ? (
            <>
              <SurfaceSlot
                surface={surface.std.jobDetail}
                subject={{ job: selectedJob.id }}
                layout="inline"
              />
              <OtherOutputsPanel job={selectedJob} />
            </>
          ) : null}
        </div>

        <div className="space-y-cards">
          <SubmittedPanel
            body={readBody(submission.body)}
            raw={submission.body}
            title={reader === "organiser" ? "What they submitted" : undefined}
          />

          {/* Under what was submitted, because that is what this is about:
              where the contents actually came from, which the body alone cannot
              say once a form field holds a ref or a file reference. */}
          <SurfaceSlot
            surface={surface.std.submissionDetail}
            subject={{ submission: submission.id }}
          />

          <TrackLinksPanel
            competitionId={submission.competitionId}
            trackId={submission.trackId}
            showOwn={reader === "competitor"}
          />
        </div>
      </div>
    </>
  );
}
