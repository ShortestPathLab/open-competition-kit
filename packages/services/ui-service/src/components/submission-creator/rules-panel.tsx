import { MarkdownPanel } from "@/components/markdown-panel";
import type { TrackSummary } from "@/lib/competition-data";

/** The rail beside the form: the selected track's rules, as published. */
export function RulesPanel({ track }: { track: TrackSummary | undefined }) {
  return (
    <MarkdownPanel
      title={track?.name ?? "Rules"}
      description={track?.description ?? "Choose a track to see its rules."}
      markdown={track?.rules}
      fallback="No rules published."
    />
  );
}
