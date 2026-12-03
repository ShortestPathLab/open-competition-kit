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

  return (
    <div className="space-y-4">
      <LeaderboardSection leaderboard={first} />
      <Button
        variant="outline"
        render={<Link to="/competitions/$id/leaderboards" params={{ id: competitionId }} />}
      >
        {leaderboards.length > 1 ? "All leaderboards" : "Open leaderboard"}
        <ArrowRight />
      </Button>
    </div>
  );
}
