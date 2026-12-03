import { LabelledCell, WindowStatus } from "@/components/submission-window";
import { Panel, PanelFooter } from "@/components/panel";
import { StatusMark } from "@/components/status-mark";
import { TrackIcon } from "@/components/entity-icon";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Link } from "@tanstack/react-router";
import type { GateReport } from "@open-competition-kit/sdk/gate";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";

interface TrackCardProps {
  id: string;
  competitionId: string;
  name: string;
  description: string;
  /** The organiser's picture for this track, when they configured one. */
  icon?: string;
  /**
   * What the installed gates say about this track. Given a non-empty list, the
   * card says whether it is open and when that changes.
   */
  reports?: readonly GateReport[];
  /**
   * How many submissions the reader has made here. `undefined` means they are
   * not enrolled, which is a different statement from `0`.
   */
  submissions?: number;
  /**
   * Whether the card says anything about the reader. Off for a signed-out
   * visitor. On, a track they have not entered says so, so every card has the
   * same facts in the same places.
   */
  showEnrolment?: boolean;
  /** The step to take on this track, beside the link that opens it. */
  action?: ReactNode;
  /** Muted treatment for a track that has closed. */
  dim?: boolean;
  className?: string;
}

/**
 * A track, as a card: what it is, what state it is in, and what to do next.
 *
 * Three parts, top to bottom. The header names the track. The middle holds its
 * facts, each under a small label. The footer holds the actions, so they are
 * in the same place on every card whatever the card says above them.
 */
export function TrackCard({
  id,
  competitionId,
  name,
  description,
  icon,
  reports,
  submissions,
  showEnrolment = false,
  action,
  dim = false,
  className,
}: TrackCardProps) {
  const hasFacts = !!reports?.length || showEnrolment || submissions !== undefined;

  return (
    <Panel className={cn("flex flex-col", className)}>
      <div className="flex-1 p-inset">
        <div className="flex items-start gap-4">
          <TrackIcon
            competitionId={competitionId}
            trackId={id}
            icon={icon}
            className={cn("size-12 shrink-0 rounded-lg", dim && "opacity-60")}
          />
          <div className="min-w-0 flex-1">
            <h3
              className={cn(
                "text-base font-semibold tracking-tight",
                dim && "text-muted-foreground",
              )}
            >
              <Link
                to="/competitions/$id/tracks/$trackId"
                params={{ id: competitionId, trackId: id }}
                className="hover:text-primary"
              >
                {name}
              </Link>
            </h3>
            <p
              className={cn(
                "mt-1 line-clamp-3 text-sm leading-relaxed text-muted-foreground",
                dim && "text-muted-foreground/70",
              )}
            >
              {description}
            </p>
          </div>
        </div>
      </div>

      {/* Edge to edge, like the footer below it, so the card reads as three
          bands rather than a box with a rule drawn inside it. */}
      {hasFacts ? (
        <div className="flex flex-wrap gap-x-8 gap-y-4 border-t border-border px-inset py-4">
          {reports?.length ? <WindowStatus reports={reports} /> : null}
          {!showEnrolment && submissions === undefined ? null : (
            <LabelledCell label="You">
              {submissions === undefined ? (
                <StatusMark tone="unknown">Not entered</StatusMark>
              ) : (
                <Link
                  to="/me/enrolments/$trackId"
                  params={{ trackId: id }}
                  className="hover:text-primary"
                >
                  <StatusMark tone="success">
                    {submissions === 0
                      ? "Entered"
                      : `${submissions} submission${submissions === 1 ? "" : "s"}`}
                  </StatusMark>
                </Link>
              )}
            </LabelledCell>
          )}
        </div>
      ) : null}

      <PanelFooter>
        {action}
        <Button
          variant={action ? "ghost" : "outline"}
          render={
            <Link
              to="/competitions/$id/tracks/$trackId"
              params={{ id: competitionId, trackId: id }}
            />
          }
        >
          Open track
          <ArrowRight />
        </Button>
      </PanelFooter>
    </Panel>
  );
}
