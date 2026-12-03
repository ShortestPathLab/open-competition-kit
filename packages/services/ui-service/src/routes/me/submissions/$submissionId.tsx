import { MePageHeader, type MeCrumb } from "@/components/me-page-header";
import { PageBody } from "@/components/page-header-band";
import { PageSkeleton } from "@/components/skeletons";
import { SubmissionBody } from "@/components/submission-detail/body";
import { SubmissionHeader } from "@/components/submission-detail/header";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { useMutation } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { Lock, SearchX } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import sdk, { unsafe } from "@open-competition-kit/sdk";
import { authClient } from "@/lib/auth-client";
import { authMiddleware } from "@/lib/auth-server";
import { resolveId } from "@/lib/configure-user";
import { ensureSubmissionVisible } from "@/lib/route-guards";
import { useSubmissionDetail, type SubmissionJob } from "@/lib/submission-fn";
import { readResult } from "@/lib/submission-readout";
import { queryClient } from "@/router";
import { z } from "zod";

export const Route = createFileRoute("/me/submissions/$submissionId")({
  // Ownership decides existence here. A submission belonging to another entrant is
  // a 404, not a "forbidden": the second would tell a stranger that the id they
  // guessed is real. In the loader rather than `beforeLoad` so the 404 keeps this
  // route's id and renders inside the personal area.
  loader: ({ params }) => ensureSubmissionVisible(params.submissionId),
  component: SubmissionDetailPage,
});

/** Where this page sits: below the submissions list, which is a section. */
const SUBMISSIONS_TRAIL: MeCrumb[] = [{ label: "Submissions", section: "submissions" }];

const rerunSubmission = createServerFn({ method: "POST" })
  .inputValidator(z.object({ submissionId: z.string() }))
  .middleware([authMiddleware])
  .handler(async ({ data, context: { session } }) => {
    const submission = await unsafe(sdk.submissions.get(data.submissionId));

    if (submission.user !== resolveId(session.user)) {
      throw new Error("Unauthorized");
    }

    // The page hides the button, but this is a public endpoint either way.
    const track = await unsafe(sdk.tracks.get(submission.track));
    if (track.rerun === false) {
      throw new Error("This track does not allow a submission to be run again.");
    }

    return unsafe(sdk.jobs.createFromSubmission(submission.id));
  });

/** A full-page message with an icon, for the states that have no submission. */
function DetailNotice({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <MePageHeader title="Submission" crumb="Submission" trail={SUBMISSIONS_TRAIL} />
      <PageBody>
        <Empty className="rounded-xl border border-border bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">{icon}</EmptyMedia>
            <EmptyTitle>{title}</EmptyTitle>
            <EmptyDescription>{children}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </PageBody>
    </>
  );
}

function SubmissionDetailPage() {
  const { submissionId } = Route.useParams();
  const { data: session, isPending: sessionLoading } = authClient.useSession();
  // No assertion on the session: it is undefined on the first render of every
  // visit, and throwing there took the whole page down before the signed-out
  // branch below ever got a chance to render.
  const { data: detail, isLoading } = useSubmissionDetail(session?.user?.id, submissionId);
  const rerunSubmissionFn = useServerFn(rerunSubmission);
  const [selectedJobId, setSelectedJobId] = useState<string | undefined>();

  // Memoised so the effect below keys off the jobs actually changing. A bare
  // `?? []` hands back a fresh array every render, which re-ran the effect on
  // every render.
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
    mutationFn: () => (rerunSubmissionFn as any)({ data: { submissionId } }),
    onSuccess: async (result: { jobs: string[] }) => {
      setSelectedJobId(result.jobs.at(-1));
      await queryClient.invalidateQueries({
        queryKey: ["submissionDetail", session?.user?.id, submissionId],
      });
    },
  });

  if (sessionLoading || isLoading) return <PageSkeleton rail />;

  if (!session?.user) {
    return (
      <DetailNotice icon={<Lock />} title="Sign in to inspect your submissions">
        Your submissions are only visible when you're signed in.
      </DetailNotice>
    );
  }

  if (!detail) {
    return (
      <DetailNotice icon={<SearchX />} title="Submission not found">
        {/* The one place the id belongs: somebody following a link that does not
            work needs to see what was looked up. */}
        Your account has no submission with ID <code className="font-mono">{submissionId}</code>.
      </DetailNotice>
    );
  }

  const readout = readResult(selectedJob?.result ?? null);

  return (
    <>
      <SubmissionHeader
        detail={detail}
        trail={SUBMISSIONS_TRAIL}
        jobs={jobs}
        selectedJob={selectedJob}
        selectedIndex={selectedIndex}
        readout={readout}
        onRerun={() => mutation.mutate()}
        rerunning={mutation.isPending}
      />

      <PageBody className="space-y-cards">
        <SubmissionBody
          submission={detail}
          jobs={jobs}
          selectedJob={selectedJob}
          selectedIndex={selectedIndex}
          readout={readout}
          onSelectJob={setSelectedJobId}
          noRunsHint={detail.canRerun ? "Select Run again to start a run." : undefined}
        />
      </PageBody>
    </>
  );
}
