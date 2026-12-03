import { TrackIcon } from "@/components/entity-icon";
import { SubmissionWindowSummary } from "@/components/submission-window";
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { TrackSummary } from "@/lib/competition-data";
import type { GateReport } from "@open-competition-kit/sdk/gate";

/** A track as one line of the picker: its icon, its name, and what it is. */
function TrackOption({ track }: { track: TrackSummary }) {
  return (
    <Item size="xs" className="min-w-0 flex-nowrap border-0 p-0">
      <ItemMedia>
        <TrackIcon
          competitionId={track.competitionId}
          trackId={track.id}
          icon={track.icon}
          className="size-9 rounded-md"
        />
      </ItemMedia>
      <ItemContent className="min-w-0 gap-0.5">
        <ItemTitle className="w-full truncate">{track.name}</ItemTitle>
        {track.description ? (
          <ItemDescription className="line-clamp-1 whitespace-normal">
            {track.description}
          </ItemDescription>
        ) : null}
      </ItemContent>
    </Item>
  );
}

/** Which track a submission is for, and what its gates currently say. */
export function TrackPicker({
  tracks,
  trackId,
  onSelect,
  selectedTrack,
  reports,
}: {
  tracks: TrackSummary[];
  trackId: string;
  onSelect: (trackId: string | null | undefined) => void;
  selectedTrack: TrackSummary | undefined;
  reports: readonly GateReport[];
}) {
  return (
    <div className="grid gap-2">
      <label htmlFor="track-picker" className="text-sm font-medium">
        Track
      </label>
      <Select
        items={tracks.map((track) => ({
          label: track.name,
          value: track.id,
        }))}
        value={trackId}
        onValueChange={onSelect}
      >
        <SelectTrigger id="track-picker" className="h-auto! w-full py-2 pl-2 pr-3">
          <SelectValue placeholder="Choose a track">
            {(value: string | null) => {
              const track = tracks.find((candidate) => candidate.id === value);
              return track ? <TrackOption track={track} /> : "Choose a track";
            }}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectLabel>Tracks</SelectLabel>
            {tracks.map((track) => (
              <SelectItem key={track.id} value={track.id} className="py-1.5">
                <TrackOption track={track} />
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {selectedTrack ? <SubmissionWindowSummary reports={reports} /> : null}
    </div>
  );
}
