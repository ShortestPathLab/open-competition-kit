import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { useLoadedLeaderboard, type LeaderboardSummary } from "@/lib/leaderboard-fn";
import { useKitComponent } from "@/hooks/use-kit-component";
import { TriangleAlert } from "lucide-react";

/**
 * One leaderboard: its heading, and its standings drawn by whichever package
 * answers for its `kind`.
 *
 * On its own so the leaderboards page and the competition's front page show
 * the same board the same way.
 */
export function LeaderboardSection({ leaderboard }: { leaderboard: LeaderboardSummary }) {
  const {
    data: def,
    isPending,
    isError,
    isFetching,
    refetch,
  } = useLoadedLeaderboard(leaderboard.id);

  // The board's `kind:` picks the renderer, and each installed leaderboard
  // package answers for the kinds it draws and passes the rest inward. A board
  // with no kind gets whatever answers for the empty string, which is how a
  // package offers a default look.
  //
  // Still resolved against *this* board rather than the root config, since a
  // board may install a renderer of its own that nothing above it has.
  const { Component: Leaderboard, isError: noRenderer } = useKitComponent("leaderboard.ui", {
    accessor: { competitions: { leaderboards: leaderboard.id } },
    args: { kind: leaderboard.kind ?? "" },
  });

  const headingId = `leaderboard-${leaderboard.id}`;

  return (
    // `scroll-mt` clears the sticky tab bar, so a link to one board lands with
    // its heading in view rather than under the chrome.
    <section id={leaderboard.id} aria-labelledby={headingId} className="scroll-mt-24">
      <div className="mb-4">
        <h2 id={headingId} className="text-lg font-semibold tracking-tight">
          {leaderboard.name}
        </h2>
        {leaderboard.description ? (
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{leaderboard.description}</p>
        ) : null}
      </div>

      {/* No panel around the renderer. Each one draws its own surface: the
          grid is a bordered table, the podium a row of cards. Wrapping that in
          another card made a card inside a card. */}
      {isPending ? (
        <Skeleton
          className="h-72 w-full rounded-xl"
          role="status"
          aria-label={`Loading ${leaderboard.name}`}
        />
      ) : isError ? (
        <Empty className="rounded-xl border border-dashed border-border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <TriangleAlert />
            </EmptyMedia>
            <EmptyTitle>Couldn't load standings</EmptyTitle>
            <EmptyDescription>Try again or reload the page.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" onClick={() => refetch()} disabled={isFetching}>
              {isFetching ? "Trying again..." : "Try again"}
            </Button>
          </EmptyContent>
        </Empty>
      ) : noRenderer ? (
        // Named rather than folded into the error above, because the fix is
        // different and only the organiser can make it. Without this the board
        // sat on a spinner for good: nothing answered for its `kind`, so the
        // component query failed while the rows query was perfectly happy, and
        // the renderer's own "still loading" state is indistinguishable from
        // that.
        <Empty className="rounded-xl border border-dashed border-border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <TriangleAlert />
            </EmptyMedia>
            <EmptyTitle>Leaderboard unavailable</EmptyTitle>
            <EmptyDescription>Contact the organiser for standings.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Leaderboard def={def} />
      )}
    </section>
  );
}
