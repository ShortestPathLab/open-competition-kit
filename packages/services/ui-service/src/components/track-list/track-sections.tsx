import { TrackCard } from "@/components/track-card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import type { TrackList } from "@/lib/track-list-fn";
import { Layers3, SearchX } from "lucide-react";
import { TrackAction } from "./track-action";

type TrackSectionsProps = Pick<
  TrackList,
  "isLoading" | "trackCount" | "sections" | "isSignedIn"
> & { competitionId: string };

function LoadingRows() {
  return (
    <>
      {Array.from({ length: 4 }).map((_, index) => (
        <Skeleton
          key={index}
          className="h-56 w-full rounded-xl"
          role="status"
          aria-label="Loading"
        />
      ))}
    </>
  );
}

function NoTracks() {
  return (
    <Empty className="rounded-xl border border-border bg-card">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Layers3 />
        </EmptyMedia>
        <EmptyTitle>No tracks yet</EmptyTitle>
        <EmptyDescription>No published tracks yet.</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

function NoMatches() {
  return (
    <Empty className="rounded-xl border border-border bg-card">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <SearchX />
        </EmptyMedia>
        <EmptyTitle>No tracks match your filters</EmptyTitle>
        <EmptyDescription>Try another search or select all tracks.</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

/** The list itself: still loading, empty, filtered to nothing, or grouped. */
export function TrackSections({
  competitionId,
  isLoading,
  trackCount,
  sections,
  isSignedIn,
}: TrackSectionsProps) {
  const body = isLoading ? (
    <div className="grid gap-cards md:grid-cols-2 xl:grid-cols-3">
      <LoadingRows />
    </div>
  ) : trackCount === 0 ? (
    <NoTracks />
  ) : sections.length === 0 ? (
    <NoMatches />
  ) : (
    sections.map((section) => (
      <section key={section.key} className="flex flex-col gap-cards">
        <h2 className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          {section.label}
          <span className="tracking-normal tabular-nums">{section.rows.length}</span>
        </h2>
        <div className="grid gap-cards md:grid-cols-2 xl:grid-cols-3">
          {section.rows.map(({ track, phase, submissions }) => (
            <TrackCard
              key={track.id}
              id={track.id}
              competitionId={competitionId}
              name={track.name}
              description={track.description}
              icon={track.icon}
              reports={track.reports}
              submissions={submissions}
              showEnrolment={isSignedIn}
              dim={phase === "closed"}
              action={
                <TrackAction
                  competitionId={competitionId}
                  track={track}
                  phase={phase}
                  entered={submissions !== undefined}
                />
              }
            />
          ))}
        </div>
      </section>
    ))
  );

  return <div className="mt-cards flex flex-col gap-section">{body}</div>;
}
