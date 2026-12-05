import { Panel, PanelHeader, PanelTitle } from "@/components/panel";
import { StatusMark } from "@/components/status-mark";
import { LabelledCell, WindowStatus } from "@/components/submission-window";
import { SurfaceSlot } from "@/components/surface-slot";
import { authClient } from "@/lib/auth-client";
import type { EnrolmentSummary } from "@/lib/competition-data";
import { useSurface } from "@/lib/surface-fn";
import type { GateReport } from "@open-competition-kit/sdk/gate";
import { formatInstant } from "@open-competition-kit/sdk/instant";
import { surface } from "@open-competition-kit/sdk/surface";

/** A contribution drawn as a section of the card rather than a card of its own. */
const SECTION =
  "gap-4 px-inset py-4 [&>*]:rounded-none [&>*]:border-0 [&>*]:bg-transparent [&>*]:p-0";

/**
 * Where an enrolment stands: entered, since when, and whether its track takes
 * submissions now. Below that, whatever a package set up for it, such as a
 * repository, whether the competitor can push to it yet, and what they have
 * pushed.
 *
 * Controls for the enrolment itself belong in a footer on this card.
 */
export function EnrolmentStatusCard({
  enrolment,
  reports,
}: {
  enrolment: EnrolmentSummary;
  reports: readonly GateReport[];
}) {
  const { data: session } = authClient.useSession();
  const subject = {
    competition: enrolment.competition.id,
    track: enrolment.track.id,
  };
  const { data: readiness } = useSurface(surface.std.trackDetail, subject, session?.user?.id);

  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>Status</PanelTitle>
      </PanelHeader>
      <div className="grid grid-cols-2 gap-x-8 gap-y-4 px-inset py-4 md:grid-cols-4">
        <LabelledCell label="Enrolment">
          <StatusMark tone="success">Enrolled</StatusMark>
        </LabelledCell>
        <LabelledCell label="Since">
          <time dateTime={enrolment.enrolledAt} className="tabular-nums">
            {formatInstant(enrolment.enrolledAt)}
          </time>
        </LabelledCell>
        <WindowStatus reports={reports} statusLabel="Track" />
      </div>
      {/* Each contribution is a section of this card, so it gives up the
          border, fill and padding it has when it stands alone. */}
      {readiness?.items.length ? (
        <div className="border-t border-border">
          <SurfaceSlot
            surface={surface.std.trackDetail}
            subject={subject}
            layout="inline"
            className={SECTION}
          />
        </div>
      ) : null}
    </Panel>
  );
}
