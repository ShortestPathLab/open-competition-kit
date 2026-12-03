import { PageSection } from "@/components/section-header";
import { TrackCard } from "@/components/track-card";
import { Button } from "@/components/ui/button";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import type { TrackSummary } from "@/lib/competition-data";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Layers3 } from "lucide-react";

/** How many fit above the fold without the section becoming the page. */
const PREVIEW_COUNT = 4;

export function TracksSection({
  competitionId,
  tracks,
}: {
  competitionId: string;
  tracks: TrackSummary[];
}) {
  return (
    <PageSection
      title="Tracks"
      description="Pick one to see its rules and standings."
      actions={
        <Button
          variant="link"
          className="h-auto px-0"
          render={<Link to="/competitions/$id/tracks" params={{ id: competitionId }} />}
        >
          All tracks
          <ArrowRight />
        </Button>
      }
    >
      {tracks.length > 0 ? (
        <div className="grid gap-cards sm:grid-cols-2">
          {tracks.slice(0, PREVIEW_COUNT).map((track) => (
            <TrackCard
              key={track.id}
              id={track.id}
              competitionId={competitionId}
              name={track.name}
              description={track.description}
              icon={track.icon}
            />
          ))}
        </div>
      ) : (
        <Empty className="rounded-xl border border-border bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Layers3 />
            </EmptyMedia>
            <EmptyTitle>No tracks yet</EmptyTitle>
          </EmptyHeader>
        </Empty>
      )}
    </PageSection>
  );
}
