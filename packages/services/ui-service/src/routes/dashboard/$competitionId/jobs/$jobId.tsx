import { createFileRoute, Link } from "@tanstack/react-router";
import { surface } from "@open-competition-kit/sdk/surface";
import { Download, SearchX } from "lucide-react";
import { AdminPageHeader, type AdminParent } from "@/components/admin-page-header";
import { formatWhen, QueryFailure } from "@/components/dashboard/parts";
import { JobStatusBadge } from "@/components/job-status-badge";
import { HeaderStats, PageBody } from "@/components/page-header-band";
import { Panel, PanelBody, PanelHeader, PanelTitle } from "@/components/panel";
import { PageSkeleton } from "@/components/skeletons";
import { Stat } from "@/components/stat-strip";
import { CopyId } from "@/components/submission-detail/parts";
import { LogsPanel, OtherOutputsPanel } from "@/components/submission-detail/result-panel";
import { SurfaceSlot } from "@/components/surface-slot";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { ValueTree } from "@/components/value-tree";
import { useAdminJob, type AdminJobDetail } from "@/lib/dashboard-fn";

export const Route = createFileRoute("/dashboard/$competitionId/jobs/$jobId")({
  component: AdminJobPage,
});

const BACK: AdminParent = { label: "Submissions", section: "submissions" };

/**
 * One job, read by its own id.
 *
 * Most jobs are reached through the submission they evaluate, and that page is
 * the better place to read them. This one exists for the job that has no such
 * page: a match, which holds several submissions and belongs to none of them.
 * It is where an organiser goes to find out why a match ended without a
 * result, so the seats and the log are what it leads with.
 */
function AdminJobPage() {
  const { competitionId, jobId } = Route.useParams();
  const { data: detail, isLoading, isError, error } = useAdminJob(competitionId, jobId);

  if (isLoading) return <PageSkeleton />;

  if (isError || !detail) {
    return (
      <>
        <AdminPageHeader competitionId={competitionId} title="Job" back={BACK} />
        <PageBody>
          {/* Told apart, because this page polls and one failed refetch should
              not report the job as gone. */}
          {isError ? (
            <QueryFailure error={error} />
          ) : (
            <Empty className="rounded-2xl border border-dashed border-border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <SearchX />
                </EmptyMedia>
                <EmptyTitle>Job not found</EmptyTitle>
                <EmptyDescription>
                  Nothing in this competition has the id <code className="font-mono">{jobId}</code>.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </PageBody>
      </>
    );
  }

  const match = detail.seats.length > 0;

  return (
    <>
      <AdminPageHeader
        competitionId={competitionId}
        competitionName={detail.competitionName}
        back={BACK}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {match ? detail.seats.map((seat) => seat.userName).join(" v ") : "Job"}
            <JobStatusBadge status={detail.job.status} />
          </span>
        }
        description={
          <>
            <span className="block text-foreground">
              {match ? "Match" : "Evaluation"} on {detail.trackName}
              {detail.createdAt ? `, created ${formatWhen(detail.createdAt)} UTC` : ""}
            </span>
            <CopyId value={detail.job.id} />
          </>
        }
        meta={
          <HeaderStats>
            <Stat label={match ? "Seats" : "Kind"} value={match ? detail.seats.length : "Solo"} />
            <Stat label="Priority" value={detail.priority} />
            <Stat
              label="Track"
              value={<span className="font-sans text-base">{detail.trackName}</span>}
            />
          </HeaderStats>
        }
      />

      <PageBody className="space-y-4">
        {match ? <SeatsPanel competitionId={competitionId} seats={detail.seats} /> : null}

        {detail.submission ? (
          <p className="text-sm text-muted-foreground">
            This job evaluates one submission.{" "}
            <Link
              className="text-foreground underline underline-offset-4"
              to="/dashboard/$competitionId/submissions/$submissionId"
              params={{ competitionId, submissionId: detail.submission }}
            >
              Read it on the submission's page
            </Link>
            , with its other runs.
          </p>
        ) : null}

        {detail.artifacts.length ? <ArtifactsPanel artifacts={detail.artifacts} /> : null}

        <LogsPanel job={detail.job} />
        <SurfaceSlot
          surface={surface.std.jobDetail}
          subject={{ job: detail.job.id }}
          layout="inline"
        />
        <OtherOutputsPanel job={detail.job} />
      </PageBody>
    </>
  );
}

function SeatsPanel({
  competitionId,
  seats,
}: {
  competitionId: string;
  seats: AdminJobDetail["seats"];
}) {
  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>Seats</PanelTitle>
        <span className="font-mono text-xs text-muted-foreground">{seats.length}</span>
      </PanelHeader>
      <PanelBody className="space-y-3">
        {seats.map((seat) => (
          <div key={seat.position} className="rounded-lg border border-border p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm font-medium">
                <span className="mr-2 font-mono text-xs text-muted-foreground">
                  Seat {seat.position}
                </span>
                {seat.userName}
              </p>
              <Link
                className="text-sm text-muted-foreground underline underline-offset-4"
                to="/dashboard/$competitionId/submissions/$submissionId"
                params={{ competitionId, submissionId: seat.submission }}
              >
                Their submission
              </Link>
            </div>
            {seat.row === null ? (
              <p className="mt-2 text-sm text-muted-foreground">No result for this seat.</p>
            ) : (
              <ValueTree className="mt-2" value={seat.row} />
            )}
          </div>
        ))}
      </PanelBody>
    </Panel>
  );
}

function ArtifactsPanel({ artifacts }: { artifacts: AdminJobDetail["artifacts"] }) {
  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>Files kept from this run</PanelTitle>
        <span className="font-mono text-xs text-muted-foreground">{artifacts.length}</span>
      </PanelHeader>
      <PanelBody className="space-y-2">
        {artifacts.map((artifact) => (
          <a
            key={artifact.key}
            href={`/api/files/${artifact.key}`}
            className="flex items-center gap-2 text-sm underline underline-offset-4"
          >
            <Download className="size-4" />
            {artifact.name}
          </a>
        ))}
      </PanelBody>
    </Panel>
  );
}
