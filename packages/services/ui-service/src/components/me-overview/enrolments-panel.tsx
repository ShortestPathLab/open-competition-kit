import {
  EnrolmentActions,
  EnrolmentRow,
  type EnrolmentResult,
} from "@/components/enrolment-browser";
import { Panel, PanelBody, PanelFooter, PanelHeader, PanelTitle } from "@/components/panel";
import { Button } from "@/components/ui/button";
import type { EnrolmentSummary } from "@/lib/competition-data";
import type { GateReport } from "@open-competition-kit/sdk/gate";
import { Link } from "@tanstack/react-router";
import { Layers3 } from "lucide-react";
import { PanelEmpty, PreviewPanel } from "./preview-panel";

/** How many fit beside the submissions panel without either one scrolling. */
const PREVIEW_COUNT = 4;

function EnrolmentCard({
  enrolment,
  showCompetition,
}: {
  enrolment: EnrolmentSummary;
  showCompetition: boolean;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="font-semibold">{enrolment.track.name}</p>
      {showCompetition ? (
        <p className="text-sm text-muted-foreground">{enrolment.competition.name}</p>
      ) : null}
      <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
        {enrolment.track.description}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          variant="outline"
          render={
            <Link
              to="/competitions/$id/tracks/$trackId"
              params={{
                id: enrolment.competition.id,
                trackId: enrolment.track.id,
              }}
            />
          }
        >
          Open track
        </Button>
        <Button
          variant="outline"
          render={
            <Link
              to="/competitions/$id/submissions/new"
              params={{ id: enrolment.competition.id }}
              search={{ trackId: enrolment.track.id }}
            />
          }
        >
          Make submission
        </Button>
      </div>
    </div>
  );
}

export function EnrolmentsPanel({
  enrolments,
  soleCompetitionName,
}: {
  enrolments: EnrolmentSummary[];
  /** Set when the reader can see one competition, which every row would then repeat. */
  soleCompetitionName?: string;
}) {
  return (
    <PreviewPanel
      title="Enrolments"
      seeAll={
        <Button variant="outline" render={<Link to="/me/enrolments" />}>
          See all
        </Button>
      }
    >
      {enrolments.length === 0 ? (
        <PanelEmpty
          icon={<Layers3 />}
          title="No enrolments yet"
          description={
            soleCompetitionName
              ? `Join a track in ${soleCompetitionName} to see it here.`
              : "Browse competitions to join your first track."
          }
        />
      ) : (
        <div className="space-y-3">
          {enrolments.slice(0, PREVIEW_COUNT).map((enrolment) => (
            <EnrolmentCard
              key={enrolment.id}
              enrolment={enrolment}
              showCompetition={!soleCompetitionName}
            />
          ))}
        </div>
      )}
    </PreviewPanel>
  );
}

/**
 * The reader's enrolment when the deployment has one track, so they can hold
 * at most one.
 *
 * This takes the place of both the preview panel and the Enrolments page, so it
 * uses the full row from that page, with gate status and latest result. It has
 * no See all link, since the row is the whole list.
 */
export function SoleEnrolmentPanel({
  enrolment,
  reports,
  result,
  competitionName,
}: {
  enrolment?: EnrolmentSummary;
  reports: readonly GateReport[];
  result?: EnrolmentResult;
  /** Absent when the one track's competition is not the only competition. */
  competitionName?: string;
}) {
  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>Enrolment</PanelTitle>
      </PanelHeader>
      {enrolment ? (
        <>
          <EnrolmentRow enrolment={enrolment} reports={reports} result={result} actions={false} />
          <PanelFooter>
            <EnrolmentActions enrolment={enrolment} reports={reports} />
          </PanelFooter>
        </>
      ) : (
        <PanelBody>
          <PanelEmpty
            icon={<Layers3 />}
            title="Not enrolled yet"
            description={
              competitionName
                ? `Enrol in ${competitionName} to start submitting.`
                : "Enrol in a competition to start submitting."
            }
          />
        </PanelBody>
      )}
    </Panel>
  );
}
