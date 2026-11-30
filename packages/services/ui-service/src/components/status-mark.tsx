import { cn } from "@/lib/utils";
import { CircleCheck, CircleDashed, CircleX, Clock, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * What a state means, not what it is called. A job's `done` and a track's
 * `open` are different words for the same good news, and a list showing both
 * should colour them the same way.
 */
export type MarkTone = "success" | "destructive" | "pending" | "unknown";

const TONE_ICONS: Record<MarkTone, LucideIcon> = {
  success: CircleCheck,
  destructive: CircleX,
  pending: Clock,
  unknown: CircleDashed,
};

const TONE_STYLES: Record<MarkTone, string> = {
  success: "text-success",
  destructive: "text-destructive",
  pending: "text-warning",
  unknown: "text-muted-foreground",
};

/**
 * A state, as a tinted icon beside a word.
 *
 * The icon carries the tone and the word stays in the text colour, so a column
 * of these reads as text and lines up with the text around it.
 */
export function StatusMark({
  tone,
  icon: Icon = TONE_ICONS[tone],
  pulse = false,
  className,
  children,
}: {
  tone: MarkTone;
  /** Replaces the tone's own icon, for a state with a better picture. */
  icon?: LucideIcon;
  /** For a state that may change on its own, e.g. a job still running. */
  pulse?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm font-medium", className)}>
      <Icon
        className={cn("size-3.5 shrink-0", TONE_STYLES[tone], pulse && "motion-safe:animate-pulse")}
      />
      {children}
    </span>
  );
}
