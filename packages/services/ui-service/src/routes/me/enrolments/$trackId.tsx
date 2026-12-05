import { latestResult, NewSubmissionButton } from "@/components/enrolment-browser";
import { EnrolmentStatusCard } from "@/components/enrolment-detail/status-card";
import { EnrolmentSubmissionsCard } from "@/components/enrolment-detail/submissions-card";
import { TrackIcon } from "@/components/entity-icon";
import { MePageHeader } from "@/components/me-page-header";
import { SignedOut } from "@/components/me-overview/signed-out";
import { NicknameEditor } from "@/components/nickname-editor";
import { HeaderStats, PageBody } from "@/components/page-header-band";
import { PageSkeleton } from "@/components/skeletons";
import { Stat } from "@/components/stat-strip";
import { useSurfaceFacts } from "@/components/surface-slot";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { authClient } from "@/lib/auth-client";
import { useUserEnrolments } from "@/lib/enrolment-fn";
import { useTrackReports } from "@/lib/gate-fn";
import { useUserSubmissionOutcomes } from "@/lib/submission-fn";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Layers3 } from "lucide-react";
import { surface } from "@open-competition-kit/sdk/surface";

export const Route = createFileRoute("/me/enrolments/$trackId")({
  component: EnrolmentPage,
});

/**
 * One enrolment: where it stands, the competitor's name in its track, and
 * every submission made under it.
 *
 * Addressed by track, since a competitor enrols in a track at most once. The
 * track's own page links here and keeps none of this itself.
 */
function EnrolmentPage() {
  const { trackId } = Route.useParams();
  const { data: session, isPending: sessionLoading } = authClient.useSession();
  const userId = session?.user?.id;
  const { data: enrolments, isLoading } = useUserEnrolments(userId);
  const { data: outcomes } = useUserSubmissionOutcomes(userId);
  const { reports } = useTrackReports(trackId, userId);
  // Asked by track alone: the server works out the competition from it.
  const standing = useSurfaceFacts(surface.std.competitionYou, { track: trackId });

  if (sessionLoading || (userId && isLoading)) return <PageSkeleton />;

  const enrolment = enrolments?.find((candidate) => candidate.track.id === trackId);

  if (!userId || !enrolment) {
    return (
      <>
        <MePageHeader title="Enrolment" trail={[{ label: "Enrolments", section: "enrolments" }]} />
        <PageBody>
          {!userId ? (
            <SignedOut />
          ) : (
            <Empty className="rounded-xl border border-border bg-card">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Layers3 />
                </EmptyMedia>
                <EmptyTitle>Not enrolled</EmptyTitle>
                <EmptyDescription>You have no enrolment in this track.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button variant="outline" render={<Link to="/me/enrolments" />}>
                  Your enrolments
                </Button>
              </EmptyContent>
            </Empty>
          )}
        </PageBody>
      </>
    );
  }

  const { track, competition } = enrolment;
  const result = latestResult(
    enrolment.submissions.map((submission) => submission.id),
    outcomes,
  );

  return (
    <>
      <MePageHeader
        title={track.name}
        trail={[{ label: "Enrolments", section: "enrolments" }]}
        description={competition.name}
        media={
          <TrackIcon
            competitionId={competition.id}
            trackId={track.id}
            icon={track.icon}
            className="hidden size-16 rounded-xl border border-border sm:block"
          />
        }
        actions={
          <>
            <NewSubmissionButton
              enrolment={enrolment}
              reports={reports}
              size="lg"
              className="h-10 px-5"
            />
            <Button
              variant="outline"
              size="lg"
              className="h-10 px-5"
              render={
                <Link
                  to="/competitions/$id/tracks/$trackId"
                  params={{ id: competition.id, trackId: track.id }}
                />
              }
            >
              Open track
              <ArrowRight />
            </Button>
          </>
        }
        meta={
          <HeaderStats>
            <Stat label="Submissions" value={enrolment.submissions.length} />
            {/* Where a package gives figures for the track, they say how the
                entry stands better than its latest submission's does. */}
            {result && standing.length === 0 ? (
              <Stat label={result.label} value={result.value} />
            ) : null}
            {/* The figures a package gives for this track in the rail's "You"
                card, such as a rank and a rating. */}
            {standing.map((fact) => (
              <Stat key={fact.id} label={fact.label} value={fact.value} />
            ))}
          </HeaderStats>
        }
      />
      <PageBody className="space-y-cards">
        <EnrolmentStatusCard enrolment={enrolment} reports={reports} />
        <div className="grid items-start gap-cards lg:grid-cols-[minmax(0,1fr)_24rem]">
          <EnrolmentSubmissionsCard enrolment={enrolment} reports={reports} />
          <NicknameEditor trackId={track.id} />
        </div>
      </PageBody>
    </>
  );
}
