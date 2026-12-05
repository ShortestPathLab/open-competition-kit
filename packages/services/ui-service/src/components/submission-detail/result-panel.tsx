import { Panel, PanelBody, PanelDescription, PanelHeader, PanelTitle } from "@/components/panel";
import { ValueTree } from "@/components/value-tree";
import type { SubmissionJob } from "@/lib/submission-fn";
import {
  describeJobStatus,
  formatResultValue,
  formatScore,
  type ResultReadout,
  scoreCeiling,
} from "@/lib/submission-readout";
import { LogConsole, RawDisclosure, type RunName } from "./parts";

/** What the selected run produced, or why there is nothing to show. */
export function ResultPanel({
  job,
  readout,
  runNumber,
  name,
}: {
  job?: SubmissionJob;
  readout: ResultReadout;
  /** Left out when the submission has one run, which needs no number. */
  runNumber?: number;
  /** What a package calls this run, which then titles the panel. */
  name?: RunName;
}) {
  const ceiling = scoreCeiling(readout);
  // A run with no result yet is not a run that failed to produce one. Until it
  // settles, the empty panel says it is waiting and does not point at the logs
  // for a reason.
  const running = job ? !describeJobStatus(job.status).isSettled : false;

  return (
    <Panel>
      <PanelHeader className={name?.description ? "flex-col items-start gap-1" : undefined}>
        <PanelTitle>
          {name
            ? job && runNumber
              ? `${name.title}, run ${runNumber}`
              : name.title
            : job && runNumber
              ? `Result from run ${runNumber}`
              : "Result"}
        </PanelTitle>
        {/* What the run is for, so its score is not read as the entry's
            standing. */}
        {name?.description ? <PanelDescription>{name.description}</PanelDescription> : null}
      </PanelHeader>
      {!job || !readout.present ? (
        <PanelBody className="py-8 text-center">
          {/* No job only happens with no runs at all; otherwise the latest
              run is selected. */}
          <p className="text-sm font-medium">
            {!job ? "Not run yet" : running ? "Still running" : "This run produced no result"}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {!job
              ? "The result appears here once a run finishes."
              : running
                ? "The result appears here once this run finishes."
                : job.logs.length
                  ? "The run stopped without a result. Check the logs below."
                  : "The run wrote no output and no logs."}
          </p>
        </PanelBody>
      ) : (
        <>
          {readout.meta.length > 0 ? (
            <div className="flex flex-wrap gap-x-6 gap-y-1 px-inset pt-4">
              {readout.meta.map((entry) => (
                <span key={entry.key} className="text-sm text-muted-foreground">
                  {entry.label}{" "}
                  <b className="font-medium text-foreground tabular-nums">
                    {formatResultValue(entry.value)}
                  </b>
                </span>
              ))}
            </div>
          ) : null}

          <PanelBody className="p-2">
            {readout.scores.map((score) => (
              <div
                key={score.key}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-b border-border px-3 py-2.5 last:border-b-0"
              >
                <span className="text-sm">{score.label}</span>
                <span className="text-sm font-semibold tabular-nums">
                  {formatScore(score.value)}
                </span>
                {/* One ceiling for the whole run, so every row is drawn to the same
                    scale and a bar means the same thing in each of them. */}
                {ceiling ? (
                  <span className="col-span-2 h-1 overflow-hidden rounded-full bg-muted">
                    <span
                      className="block h-full bg-primary/60"
                      style={{ width: `${(score.value / ceiling) * 100}%` }}
                    />
                  </span>
                ) : null}
              </div>
            ))}
            {readout.headline ? (
              <div className="mt-1 flex items-center justify-between gap-4 rounded-lg bg-muted px-3 py-2.5">
                <span className="text-sm font-semibold">{readout.headline.label}</span>
                <span className="text-lg font-semibold tabular-nums">
                  {formatScore(readout.headline.value)}
                </span>
              </div>
            ) : null}
            {readout.nested.map((entry) => (
              <div key={entry.key} className="px-3 py-2.5">
                <p className="text-sm font-medium">{entry.label}</p>
                <ValueTree className="mt-2" value={entry.value} />
              </div>
            ))}
          </PanelBody>
          <RawDisclosure label="Raw output" value={job.result} />
        </>
      )}
    </Panel>
  );
}

export function LogsPanel({ job }: { job?: SubmissionJob }) {
  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>Logs</PanelTitle>
        {job?.logs.length ? (
          <span className="text-xs text-muted-foreground tabular-nums">
            {job.logs.length} {job.logs.length === 1 ? "line" : "lines"}
          </span>
        ) : null}
      </PanelHeader>
      {job?.logs.length ? (
        <LogConsole lines={job.logs} />
      ) : (
        <PanelBody className="py-8 text-center">
          <p className="text-sm font-medium">{job ? "No logs for this run" : "No logs yet"}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {job ? "No log entries for this run." : "Logs appear when a run starts."}
          </p>
        </PanelBody>
      )}
    </Panel>
  );
}

/** Anything the run wrote beyond the default output reference. */
export function OtherOutputsPanel({ job }: { job: SubmissionJob }) {
  if (!job.outputs.length) return null;

  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>Other outputs</PanelTitle>
        <span className="text-xs text-muted-foreground tabular-nums">{job.outputs.length}</span>
      </PanelHeader>
      <PanelBody className="space-y-3">
        {job.outputs.map((output) => (
          <div key={output.id} className="rounded-lg border border-border p-4">
            <p className="font-mono text-xs text-muted-foreground">{output.reference}</p>
            <ValueTree className="mt-2" value={output.value} />
          </div>
        ))}
      </PanelBody>
    </Panel>
  );
}
