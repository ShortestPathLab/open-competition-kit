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
            <Empty className="rounded-xl border border-border bg-card">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <SearchX />
                </EmptyMedia>
                <EmptyTitle>Job not found</EmptyTitle>
                <EmptyDescription>
                  This competition has no entry with ID <code className="font-mono">{jobId}</code>.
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
              {detail.createdAt ? `, ${formatWhen(detail.createdAt)} UTC` : ""}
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

      <PageBody className="space-y-cards">
        {match ? <SeatsPanel competitionId={competitionId} seats={detail.seats} /> : null}

        {detail.submission ? (
          <p className="text-sm text-muted-foreground">
            <Link
              className="text-foreground underline underline-offset-4"
              to="/dashboard/$competitionId/submissions/$submissionId"
              params={{ competitionId, submissionId: detail.submission }}
            >
              Open the submission
            </Link>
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

/** The plain values of a seat's result, which become that seat's columns. */
function cellsOf(row: AdminJobDetail["seats"][number]["row"]): Record<string, string> {
  if (row === null || typeof row !== "object" || Array.isArray(row)) return {};
  return Object.fromEntries(
    Object.entries(row)
      .filter(([, value]) => value === null || typeof value !== "object")
      .map(([key, value]) => [key, String(value)]),
  );
}

const titleOf = (key: string) => key.charAt(0).toUpperCase() + key.slice(1);

function SeatsPanel({
  competitionId,
  seats,
}: {
  competitionId: string;
  seats: AdminJobDetail["seats"];
}) {
  const cells = seats.map((seat) => cellsOf(seat.row));
  const columns = [...new Set(cells.flatMap((cell) => Object.keys(cell)))];

  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>Seats</PanelTitle>
      </PanelHeader>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs font-medium tracking-wide text-muted-foreground uppercase">
              <th className="w-16 px-inset py-2.5 font-medium">Seat</th>
              <th className="px-inset py-2.5 font-medium">Competitor</th>
              {columns.map((column) => (
                <th key={column} className="px-inset py-2.5 text-right font-medium">
                  {titleOf(column)}
                </th>
              ))}
              <th className="px-inset py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {seats.map((seat, index) => (
              <tr key={seat.position}>
                <td className="px-inset py-3 text-muted-foreground tabular-nums">
                  {seat.position + 1}
                </td>
                <td className="px-inset py-3 font-medium">{seat.userName}</td>
                {columns.map((column) => (
                  <td key={column} className="px-inset py-3 text-right tabular-nums">
                    {cells[index]?.[column] ?? <span className="text-muted-foreground">None</span>}
                  </td>
                ))}
                <td className="px-inset py-3 text-right">
                  <Link
                    className="text-muted-foreground underline underline-offset-4 hover:text-foreground"
                    to="/dashboard/$competitionId/submissions/$submissionId"
                    params={{ competitionId, submissionId: seat.submission }}
                  >
                    Submission
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function ArtifactsPanel({ artifacts }: { artifacts: AdminJobDetail["artifacts"] }) {
  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>Files</PanelTitle>
        <span className="text-xs text-muted-foreground tabular-nums">{artifacts.length}</span>
      </PanelHeader>
      <PanelBody className="space-y-2">
        {artifacts.map((artifact) => (
          <div key={artifact.key} className="flex items-center justify-between gap-4 text-sm">
            {artifact.deleted ? (
              <span className="text-muted-foreground">{artifact.name}</span>
            ) : (
              <a
                href={`/api/files/${artifact.key}`}
                className="flex items-center gap-2 underline underline-offset-4"
              >
                <Download className="size-4" />
                {artifact.name}
              </a>
            )}
            {artifact.deleted ? (
              <span className="text-muted-foreground">
                Deleted {formatWhen(artifact.deleted)} UTC
              </span>
            ) : artifact.expires ? (
              <span className="text-muted-foreground">
                Kept until {formatWhen(artifact.expires)} UTC
              </span>
            ) : null}
          </div>
        ))}
      </PanelBody>
    </Panel>
  );
}
