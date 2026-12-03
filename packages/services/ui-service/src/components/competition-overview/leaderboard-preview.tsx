import { LeaderboardSection } from "@/components/leaderboard-section";
import { Button } from "@/components/ui/button";
import type { LeaderboardSummary } from "@/lib/leaderboard-fn";
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

/**
 * The competition's first leaderboard, in full, on its front page.
 *
 * Standings are what most visitors come for, and a link in the side column
 * was easy to miss. The first board in the config is the one shown, so an
 * organiser chooses it by ordering their boards.
 */
export function LeaderboardPreview({
  competitionId,
  leaderboards,
}: {
  competitionId: string;
  leaderboards: LeaderboardSummary[] | undefined;
}) {
  const first = leaderboards?.[0];
  if (!first) return null;

  // Beside the board's heading, the way "All tracks" sits beside the tracks.
  return (
    <LeaderboardSection
      leaderboard={first}
      action={
        <Button
          variant="link"
          className="h-auto shrink-0 px-0"
          render={<Link to="/competitions/$id/leaderboards" params={{ id: competitionId }} />}
        >
          Show leaderboards
          <ArrowRight />
        </Button>
      }
    />
  );
}
