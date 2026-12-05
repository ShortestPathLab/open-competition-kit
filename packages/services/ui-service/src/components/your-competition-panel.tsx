import { SignInButton } from "@/components/sign-in-button";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Panel, PanelBody, PanelFooter, PanelHeader, PanelTitle } from "@/components/panel";
import { ListSkeleton } from "@/components/skeletons";
import { SurfaceSlot, useSurfaceFacts } from "@/components/surface-slot";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { isActionable, phaseOf } from "@/lib/competition-window";
import type { TrackWithReports } from "@/lib/track-list";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Lock, Plus } from "lucide-react";
import BoringAvatar from "boring-avatars";
import { surface } from "@open-competition-kit/sdk/surface";
import type { CompetitionStandings } from "@/lib/leaderboard-fn";
import { useState } from "react";

function Box({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-secondary px-3 py-2.5">
      <div className="text-lg font-semibold tabular-nums">{value}</div>
      <div className="mt-0.5 text-[0.68rem] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </div>
    </div>
  );
}

/** The reader's part in one track: who they are, where they stand, and what next. */
function TrackPart({
  competitionId,
  track,
  name,
  enrolled,
  submissions,
  standings,
}: {
  competitionId: string;
  track: TrackWithReports;
  name?: string;
  enrolled: boolean;
  submissions: number;
  /** Given only when the board is unambiguously about this track. */
  standings?: CompetitionStandings | null;
}) {
  // A rank exists whether or not they were pushed out of the top rows, so
  // both places have to be checked.
  const rank = standings?.top.find((entry) => entry.isYou)?.rank ?? standings?.you?.rank;
  const open = isActionable(phaseOf(track.reports, Date.now()));
  const subject = { competition: competitionId, track: track.id };
  const figures = useSurfaceFacts(surface.std.competitionYou, subject);

  return (
    <>
      <PanelBody className="flex flex-col gap-3.5">
        <div className="flex items-center gap-3">
          <span className="size-9 shrink-0 overflow-hidden rounded-full">
            <BoringAvatar name={name ?? "you"} variant="beam" className="h-full w-full" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{name ?? "You"}</span>
            <span className="block text-xs text-muted-foreground">
              {enrolled ? "Enrolled" : "Not enrolled"}
            </span>
          </span>
        </div>

        {enrolled ? (
          <>
            {/* The figures a package gives, such as a rank and a rating, are
                tiles beside the submission count. Best rank is the board's
                answer to the same question, so it only shows when no package
                gave one, and is dropped rather than dashed out when there is
                no ranked board either. */}
            <div className="grid grid-cols-[repeat(auto-fit,minmax(6rem,1fr))] gap-2">
              <Box label="Submissions" value={submissions} />
              {figures.map((fact) => (
                <Box key={fact.id} label={fact.label} value={fact.value} />
              ))}
              {standings && figures.length === 0 ? (
                <Box label="Best rank" value={rank ? `#${rank}` : "-"} />
              ) : null}
            </div>

            {/* The rest of what a package has to say about how the reader works
                on their entry in this track, such as a checklist, as a section
                of this card rather than a card inside it. */}
            <SurfaceSlot
              surface={surface.std.competitionYou}
              subject={subject}
              omit={["fact"]}
              // The rule belongs to the caller rather than to the slot: it
              // separates the panel's own rows from a package's, and it draws
              // only because the slot renders nothing when no package
              // contributed.
              className="border-t border-border pt-3.5 [&>*]:rounded-none [&>*]:border-0 [&>*]:bg-transparent [&>*]:p-0"
            />
          </>
        ) : null}
      </PanelBody>

      <PanelFooter>
        {enrolled ? (
          <div className="grid w-full grid-cols-2 gap-2">
            {open ? (
              <Button
                size="lg"
                className="h-10"
                render={
                  <Link
                    to="/competitions/$id/submissions/new"
                    params={{ id: competitionId }}
                    search={{ trackId: track.id }}
                  />
                }
              >
                New submission
                <Plus />
              </Button>
            ) : (
              <Button size="lg" className="h-10" variant="outline" disabled>
                Closed
              </Button>
            )}
            <Button
              size="lg"
              variant="outline"
              className="h-10"
              render={<Link to="/me/enrolments/$trackId" params={{ trackId: track.id }} />}
            >
              Open enrolment
              <ArrowRight />
            </Button>
          </div>
        ) : (
          <Button
            size="lg"
            className="h-10 w-full"
            disabled={!open}
            render={
              open ? (
                <Link
                  to="/competitions/$id/enrol"
                  params={{ id: competitionId }}
                  search={{ trackId: track.id }}
                />
              ) : undefined
            }
          >
            {open ? "Enrol" : "Closed"}
            {open ? <ArrowRight /> : null}
          </Button>
        )}
      </PanelFooter>
    </>
  );
}

/**
 * Where the reader stands in this competition, one track at a time.
 *
 * A competitor enrols in tracks, not in the competition, so the header names
 * one track and everything below it is about that track: whether they are in
 * it, what they sent, what a package has to say, and the step left to take.
 *
 * Deliberately the only panel in the rail that speaks in the second person. The
 * deadline and the standings describe the competition and read the same for
 * everybody; this one is the reader's own row.
 */
export function YourCompetitionPanel({
  competitionId,
  isSignedIn,
  isLoading,
  name,
  tracks,
  enrolledTrackIds,
  submissionsByTrack,
  standings,
}: {
  competitionId: string;
  isSignedIn: boolean;
  isLoading: boolean;
  name?: string;
  tracks: TrackWithReports[];
  /** Tracks in *this* competition the reader has entered. */
  enrolledTrackIds: string[];
  /** The reader's submissions in each track, by track id. */
  submissionsByTrack: Record<string, number>;
  standings?: CompetitionStandings | null;
}) {
  // Opens on the first track they are in, which is the one they came back for.
  const [picked, setPicked] = useState<string>();
  const selected =
    picked ?? tracks.find((track) => enrolledTrackIds.includes(track.id))?.id ?? tracks[0]?.id;

  const header = (
    <PanelHeader>
      <PanelTitle>You</PanelTitle>
    </PanelHeader>
  );

  if (isLoading || !isSignedIn || !selected) {
    return (
      <Panel>
        {header}
        <PanelBody>
          {isLoading ? (
            <ListSkeleton rows={2} />
          ) : (
            <Empty className="border border-dashed border-border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Lock />
                </EmptyMedia>
                <EmptyTitle>Sign in to take part</EmptyTitle>
                <EmptyDescription>Sign in to see your submissions and ranking.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </PanelBody>
        {!isLoading && !isSignedIn ? (
          <PanelFooter>
            <SignInButton className="w-full" />
          </PanelFooter>
        ) : null}
      </Panel>
    );
  }

  const track = tracks.find((candidate) => candidate.id === selected)!;

  return (
    <Panel>
      <PanelHeader className="flex-nowrap">
        <PanelTitle className="shrink-0">You</PanelTitle>
        <Select
          items={tracks.map((candidate) => ({ label: candidate.name, value: candidate.id }))}
          value={selected}
          onValueChange={(value) => setPicked(String(value))}
        >
          <SelectTrigger size="sm" aria-label="Track" className="min-w-0 max-w-[65%]">
            <SelectValue className="min-w-0 truncate" />
          </SelectTrigger>
          <SelectContent align="end" alignItemWithTrigger={false} className="w-auto max-w-72">
            <SelectGroup>
              <SelectLabel>Tracks</SelectLabel>
              {tracks.map((candidate) => (
                <SelectItem key={candidate.id} value={candidate.id}>
                  {candidate.name}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </PanelHeader>
      <TrackPart
        // Keyed, so what a package drew for one track is not left on screen
        // while the next track's answer loads.
        key={track.id}
        competitionId={competitionId}
        track={track}
        name={name}
        enrolled={enrolledTrackIds.includes(track.id)}
        submissions={submissionsByTrack[track.id] ?? 0}
        // The board's rank is about the whole competition. With one track that
        // is the same thing; with several it would be credited to whichever
        // track is chosen.
        standings={tracks.length === 1 ? standings : undefined}
      />
    </Panel>
  );
}
