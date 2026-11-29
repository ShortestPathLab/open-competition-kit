import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

/**
 * What a state means, not what it is called. A job's `done` and a track's
 * `open` are different words for the same good news, and a list showing both
 * should colour them the same way.
 */
export type PillTone = "success" | "destructive" | "pending" | "unknown";

const TONE_STYLES: Record<PillTone, string> = {
  success: "border-success/30 bg-success/10 text-success",
  destructive: "border-destructive/30 bg-destructive/10 text-destructive",
  pending: "border-warning/30 bg-warning/10 text-warning",
  unknown: "border-border bg-muted text-muted-foreground",
};

/**
 * A state, as a tinted word. The colour carries the tone, so there is no dot
 * beside it saying the same thing twice.
 */
export function StatusPill({
  tone,
  pulse = false,
  className,
  children,
}: {
  tone: PillTone;
  /** For a state that may change on its own, e.g. a job still running. */
  pulse?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "gap-1.5 px-2 py-0.5",
        TONE_STYLES[tone],
        pulse && "motion-safe:animate-pulse",
        className,
      )}
    >
      {children}
    </Badge>
  );
}
