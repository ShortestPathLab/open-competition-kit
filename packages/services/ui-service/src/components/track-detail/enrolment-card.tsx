import { NicknameEditor } from "@/components/nickname-editor";
import { Panel, PanelHeader, PanelTitle } from "@/components/panel";
import { SurfaceSlot } from "@/components/surface-slot";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { useMyNickname } from "@/lib/nickname-fn";
import { useSurface } from "@/lib/surface-fn";
import { surface } from "@open-competition-kit/sdk/surface";
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

/**
 * Everything about the reader's own place in a track, as one card: what a
 * package set up for them, and their nickname.
 *
 * Draws nothing when it would be empty. Both halves are asked for here as well
 * as by the components that draw them, which share the same cached answers.
 */
export function EnrolmentCard({
  competitionId,
  trackId,
  isEnrolled,
}: {
  competitionId: string;
  trackId: string;
  isEnrolled: boolean;
}) {
  const { data: session } = authClient.useSession();
  const subject = { competition: competitionId, track: trackId };
  const { data: contributed } = useSurface(surface.std.trackDetail, subject, session?.user?.id);
  const { data: nickname } = useMyNickname(trackId, session?.user?.id);

  const hasContributions = !!contributed?.items.length;
  const hasNickname = !!nickname?.enabled && nickname.enrolled;
  if (!hasContributions && !hasNickname) return null;

  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>{isEnrolled ? "Your enrolment" : "Enrolment"}</PanelTitle>
        {isEnrolled ? (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              render={<Link to="/competitions/$id/submissions" params={{ id: competitionId }} />}
            >
              Your submissions
            </Button>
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
          </div>
        ) : null}
      </PanelHeader>
      <div className="divide-y divide-border">
        {hasContributions ? (
          // Each contribution is a section of this card, so it gives up the
          // border, fill and padding it has when it stands alone.
          <SurfaceSlot
            surface={surface.std.trackDetail}
            subject={subject}
            layout="inline"
            className="gap-4 px-5 py-4 [&>*]:rounded-none [&>*]:border-0 [&>*]:bg-transparent [&>*]:p-0"
          />
        ) : null}
        {hasNickname ? (
          <div className="px-5 py-4">
            <NicknameEditor trackId={trackId} bare />
          </div>
        ) : null}
      </div>
    </Panel>
  );
}
