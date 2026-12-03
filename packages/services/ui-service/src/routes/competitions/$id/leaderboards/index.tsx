import { CompetitionPageHeader } from "@/components/competition-page-header";
import { HeaderStats, PageBody } from "@/components/page-header-band";
import { Stat } from "@/components/stat-strip";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { createFileRoute, useLocation } from "@tanstack/react-router";
import { LeaderboardSection } from "@/components/leaderboard-section";
import {
  useCompetition,
  useCompetitionEnrolmentCount,
  useCompetitionSubmissionCount,
} from "@/lib/competition-fn";
import { Trophy } from "lucide-react";
import { useEffect } from "react";
import { getCompetitionLeaderboards } from "@/lib/leaderboard-fn";

export const Route = createFileRoute("/competitions/$id/leaderboards/")({
  component: LeaderboardsPage,
  // Only the summaries, which come straight from the config. Each board's rows
  // are a separate query inside its own section, so a slow or failing board
  // holds up nothing but its own patch of the page.
  loader: async ({ params }) => ({
    leaderboards: await getCompetitionLeaderboards({ data: params.id }),
  }),
});

/** Anything the reader does with the page hands the scroll back to them. */
const HANDOVER_EVENTS = ["wheel", "touchmove", "keydown"] as const;

/**
 * Holds an anchored board in view while the rest of the page arrives.
 *
 * A link to one board scrolls to it immediately, while every board is still a
 * skeleton, and a skeleton is shorter than the standings that replace it. Every
 * board above the anchor pushed it further down as it filled in, so a shared
 * link landed on the middle of a different board. This holds the anchor where
 * it was asked for until the page stops changing shape, and lets go the moment
 * the reader scrolls for themselves.
 */
function useAnchoredSection(hash: string) {
  useEffect(() => {
    if (!hash) return;
    const target = document.getElementById(hash);
    if (!target) return;

    const align = () => target.scrollIntoView();
    align();

    let timer = 0;
    const observer = new ResizeObserver(align);
    const release = () => {
      observer.disconnect();
      window.clearTimeout(timer);
      for (const event of HANDOVER_EVENTS) {
        window.removeEventListener(event, release);
      }
    };

    observer.observe(document.body);
    timer = window.setTimeout(release, 6000);
    for (const event of HANDOVER_EVENTS) {
      window.addEventListener(event, release, { passive: true });
    }

    return release;
  }, [hash]);
}

function LeaderboardsPage() {
  const { id } = Route.useParams();
  const { leaderboards } = Route.useLoaderData();
  const { data: competition } = useCompetition(id);
  const { data: submissionCount } = useCompetitionSubmissionCount(id);
  const { data: enrolmentCount } = useCompetitionEnrolmentCount(id);
  const { hash } = useLocation();

  useAnchoredSection(hash);

  return (
    <>
      <CompetitionPageHeader
        competitionId={id}
        competitionName={competition?.name}
        // With one board, the title is singular. The board keeps its own
        // heading and anchor below.
        title={leaderboards.length === 1 ? "Leaderboard" : "Leaderboards"}
        description="Public standings."
        meta={
          <HeaderStats>
            <Stat label="Leaderboards" value={leaderboards.length} />
            <Stat label="Enrolments" value={enrolmentCount} />
            <Stat label="Submissions" value={submissionCount} />
          </HeaderStats>
        }
        tabs
      />
      <PageBody>
        {!leaderboards.length ? (
          <Empty className="rounded-xl border border-border bg-card">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Trophy />
              </EmptyMedia>
              <EmptyTitle>No leaderboards yet</EmptyTitle>
              <EmptyDescription>This competition has no leaderboards yet.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          // Every board on one page. A competition's boards are usually the
          // same standings cut different ways: a table, a podium, a chart.
          // Reading one against another used to cost a page load each, behind a
          // picker that presented them as alternatives. Stacked, comparing them
          // is scrolling.
          <div className="space-y-section">
            {leaderboards.map((leaderboard) => (
              <LeaderboardSection key={leaderboard.id} leaderboard={leaderboard} />
            ))}
          </div>
        )}
      </PageBody>
    </>
  );
}
