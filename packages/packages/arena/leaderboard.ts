import type { Package } from "@open-competition-kit/sdk";
import { arenaBoard } from "./config";
import { ladderRows } from "./standings";
import { readStandings } from "./tick";

type Loader = NonNullable<NonNullable<Package["leaderboard"]>["loader"]>;

/**
 * Rows for a board with an `arena:` block, read from the standings the
 * scheduler last wrote.
 *
 * Any other board is passed inward untouched, so this sits happily on either
 * side of the packages that compute rows from job outputs. A board whose track
 * has no standings yet is an empty ladder and not an error: that is what every
 * arena track looks like until its first match finishes.
 */
export const loader: Loader = async ({ def, competition }, next) => {
  const block = (def as { arena?: unknown }).arena;
  if (block === undefined || block === null) {
    return (await next?.({ def, competition })) as Awaited<ReturnType<Loader>>;
  }

  const board = arenaBoard.parse(block);
  const standings = await readStandings(board.track);
  const items = standings ? ladderRows(standings, board) : [];

  return { def: { ...def, items } };
};
