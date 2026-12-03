import { useMutation } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, RotateCcw, SearchX, User } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { AdminPageHeader, type AdminParent } from "@/components/admin-page-header";
import { formatWhen, QueryFailure } from "@/components/dashboard/parts";
import { PageBody } from "@/components/page-header-band";
import { PageSkeleton } from "@/components/skeletons";
import { SubmissionBody } from "@/components/submission-detail/body";
import { CopyId } from "@/components/submission-detail/parts";
import { SubmissionStats } from "@/components/submission-detail/stats";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { rerunAdminSubmission, useAdminSubmission } from "@/lib/dashboard-fn";
import { readResult } from "@/lib/submission-readout";
import type { SubmissionJob } from "@/lib/submission-fn";
import { queryClient } from "@/router";

export const Route = createFileRoute("/dashboard/$competitionId/submissions/$submissionId")({
  component: AdminSubmissionDetailPage,
});

const BACK: AdminParent = { label: "Submissions", section: "submissions" };

/**
 * One submission, as the organiser who has to answer for it reads it.
 *
 * The same figures and panels the entrant sees on their own copy: see
 * `SubmissionBody`. What differs is the frame around them. The header names
 * whose submission this is and links to the rest of their history.
 */
function AdminSubmissionDetailPage() {
  const { competitionId, submissionId } = Route.useParams();
  const {
    data: detail,
    isLoading,
    isError,
    error,
  } = useAdminSubmission(competitionId, submissionId);
  const rerun = useServerFn(rerunAdminSubmission);
  const [selectedJobId, setSelectedJobId] = useState<string | undefined>();

  // Memoised so the effect below keys off the jobs actually changing. A bare
  // `?? []` hands back a fresh array on every render.
  const jobs = useMemo(() => detail?.jobs ?? [], [detail?.jobs]);
  const selectedIndex = Math.max(
    jobs.findIndex((job) => job.id === selectedJobId),
    0,
  );
  const selectedJob: SubmissionJob | undefined = jobs[selectedIndex];

  useEffect(() => {
    if (!jobs.length) {
      setSelectedJobId(undefined);
      return;
    }
    // The newest run answers "what happened", so the page opens on it until
    // somebody picks another.
    if (!selectedJobId || !jobs.some((job) => job.id === selectedJobId)) {
      setSelectedJobId(jobs.at(-1)?.id);
    }
  }, [jobs, selectedJobId]);

  const mutation = useMutation({
    mutationFn: () => rerun({ data: { competitionId, submissionId } }),
    onSuccess: async (result: { jobs: string[] }) => {
      setSelectedJobId(result.jobs.at(-1));
      await queryClient.invalidateQueries({
        queryKey: ["dashboardSubmission", competitionId, submissionId],
      });
      // The list behind this page counts runs, so it is wrong the moment a new
      // one is created.
      await queryClient.invalidateQueries({
        queryKey: ["competitionActivity", competitionId],
      });
    },
  });

  if (isLoading) return <PageSkeleton rail />;

  if (isError || !detail) {
    return (
      <>
        <AdminPageHeader competitionId={competitionId} title="Submission" back={BACK} />
        <PageBody>
          {/* Told apart, because this page polls: a run that is still going
              refetches every two seconds, and one failed refetch reporting the
              submission as gone would be alarming and wrong. */}
          {isError ? (
            <QueryFailure error={error} />
          ) : (
            <Empty className="rounded-xl border border-border bg-card">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <SearchX />
                </EmptyMedia>
                <EmptyTitle>Submission not found</EmptyTitle>
                <EmptyDescription>
                  This competition has no entry with ID{" "}
                  <code className="font-mono">{submissionId}</code>.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </PageBody>
      </>
    );
  }

  const readout = readResult(selectedJob?.result ?? null);

  // The same header as the competitor's own page, framed for the organiser:
  // titled with whose submission this is, and with a way to the rest of their
  // history in place of a way to make another.
  return (
    <>
      <AdminPageHeader
        competitionId={competitionId}
        competitionName={detail.competitionName}
        back={BACK}
        title={detail.userName}
        description={
          <>
            <span className="block text-foreground">
              Submission {detail.number} to {detail.trackName}
              {detail.submittedAt ? `, ${formatWhen(detail.submittedAt)} UTC` : ""}
            </span>
            <CopyId value={detail.id} />
          </>
        }
        actions={
          <>
            {/* Always offered here, whatever the track allows its competitors:
                the reason to run a submission again is usually the organiser's,
                such as a runner that was misconfigured and has since been
                fixed. */}
            <Button
              variant="outline"
              size="lg"
              className="h-10 px-5"
              onClick={() => mutation.mutate()}
              disabled={mutation.isPending}
            >
              {mutation.isPending ? <Loader2 className="animate-spin" /> : <RotateCcw />}
              Run again
            </Button>
            <Button
              size="lg"
              className="h-10 px-5"
              render={
                <Link
                  to="/dashboard/$competitionId/participants/$user"
                  params={{ competitionId, user: detail.user }}
                />
              }
            >
              <User />
              This competitor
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

      <PageBody className="space-y-cards">
        <SubmissionBody
          submission={detail}
          jobs={jobs}
          selectedJob={selectedJob}
          selectedIndex={selectedIndex}
          readout={readout}
          onSelectJob={setSelectedJobId}
          noRunsHint="Select Run again to start a run. If it stays queued, check the runner settings."
          reader="organiser"
        />
      </PageBody>
    </>
  );
}
