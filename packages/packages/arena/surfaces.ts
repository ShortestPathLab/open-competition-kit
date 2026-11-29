/**
 * What the arena tells people inside the product.
 *
 * Notes and facts only, which the host already knows how to draw. A match list
 * is a table in a note's markdown and not a component, so nothing here needs a
 * build step or ships code to a browser.
 */
import {
  jobs,
  seats as seatRows,
  outputs,
  reference,
  submissions,
  surface,
  surfaces,
  unsafe,
  users,
  type SurfaceItem,
} from "@open-competition-kit/sdk";
import { arenaBoard, type ArenaTrack } from "./config";
import { entrantOf } from "./entrant";
import { outcomeOf } from "./result";
import { ladderRows, type Standing, type Standings } from "./standings";
import { arenaOf, arenaTracksOf } from "./state";
import { readStandings } from "./tick";
import type { Row } from "./types";

const RECENT = 10;

const record = (row: Pick<Standing, "wins" | "losses" | "draws">) =>
  `${row.wins} won, ${row.losses} lost, ${row.draws} drawn`;

const rating = (row: Standing) =>
  row.deviation === null ? `${row.rating}` : `${row.rating} ± ${row.deviation}`;

/** How one seat of a finished match is described to whoever sat in it. */
export const describeSeat = (
  status: string,
  rows: readonly Row[] | undefined,
  seats: number,
  seat: number,
  result: ArenaTrack["result"],
): string => {
  const outcome = outcomeOf(
    { id: "", createdAt: 0, status, seats: Array.from({ length: seats }, () => ""), rows },
    result,
  );
  if (outcome.kind === "open") return status === "running" ? "Running" : "Waiting";
  if (outcome.kind === "cancelled") return "Cancelled";
  if (outcome.kind === "void") return "No result";
  const mine = outcome.places[seat]!;
  if (outcome.places.some((place, other) => other !== seat && place === mine)) return "Drew";
  if (seats === 2) return mine === 0 ? "Won" : "Lost";
  return mine === 0 ? "Won" : `Placed ${mine + 1} of ${seats}`;
};

/**
 * Links to whatever a match kept, a replay most often.
 *
 * The host serves a stored file to anybody seated in the match it belongs to,
 * so the same link works for both sides and for nobody else.
 */
export const downloads = (kept: unknown): string => {
  if (!Array.isArray(kept)) return "";
  return kept
    .map((entry) => (entry as { file?: { key?: string; name?: string } } | null)?.file)
    .filter((file): file is { key: string; name?: string } => typeof file?.key === "string")
    .map((file) => `[${file.name ?? "file"}](/api/files/${file.key})`)
    .join(" ");
};

const nameOf = async (submission: string) => {
  const entry = await unsafe(submissions.get(submission)).catch(() => undefined);
  if (!entry) return "somebody";
  const user = await unsafe(users.get(entry.user)).catch(() => undefined);
  return user?.name || entry.user;
};

/** An entry's most recent matches, newest first, as a markdown table. */
const recentMatches = async (submission: string, arena: ArenaTrack) => {
  const mine = await unsafe(seatRows.list({ submission }));
  const newest = mine
    .toSorted((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    .slice(0, RECENT);
  if (!newest.length) return undefined;

  const lines: string[] = [];
  for (const seat of newest) {
    const job = await unsafe(jobs.get(seat.job)).catch(() => undefined);
    if (!job) continue;
    const all = await unsafe(jobs.seats(seat.job));
    const stored = await unsafe(
      outputs.get({ owner: seat.job, reference: reference.std.output }),
    ).catch(() => undefined);
    const rows = Array.isArray(stored) ? (stored as Row[]) : undefined;
    const others = await Promise.all(
      all.filter((other) => other.position !== seat.position).map((o) => nameOf(o.submission)),
    );
    const result = describeSeat(job.status, rows, all.length, seat.position, arena.result);
    const kept = await unsafe(
      outputs.get({ owner: seat.job, reference: reference.std.artifacts }),
    ).catch(() => undefined);
    lines.push(`| ${others.join(", ")} | ${result} | ${downloads(kept)} |`);
  }

  return ["| Against | Result | Files |", "| --- | --- | --- |", ...lines].join("\n");
};

const STATES = {
  active: "In the pool",
  retired: "Replaced by a newer entry",
  suspended: "Suspended",
} as const;

const forSubmission = async (submissionId: string): Promise<SurfaceItem[]> => {
  const submission = await unsafe(submissions.get(submissionId));
  const arena = await arenaOf(submission.track);
  if (!arena) return [];

  const standings = await readStandings(submission.track);
  const row =
    standings?.rows.find((line) => line.submission === submissionId) ??
    (arena.rating.per === "competitor"
      ? standings?.rows.find((line) => line.userId === entrantOf(submission))
      : undefined);

  const items: SurfaceItem[] = [];
  const suspended = standings?.suspended.includes(submissionId) ?? false;

  if (row) {
    items.push(
      { kind: "fact", id: "arena/rating", label: "Rating", value: rating(row) },
      {
        kind: "fact",
        id: "arena/games",
        label: "Rated games",
        value: row.provisional
          ? `${row.games} of ${arena.games.min}, in placement`
          : `${row.games}`,
      },
      { kind: "fact", id: "arena/record", label: "Record", value: record(row) },
      { kind: "fact", id: "arena/state", label: "Status", value: STATES[row.state] },
    );
  }

  if (suspended) {
    items.push({
      kind: "note",
      id: "arena/suspended",
      tone: "warning",
      title: "This entry has been suspended",
      body:
        `Its last ${arena.games.maxVoids} matches all ended without a result, which usually ` +
        `means it is crashing or running out of time. It will not be matched again. ` +
        `Submit a new entry to rejoin the pool.`,
    });
  } else if (!row) {
    items.push({
      kind: "note",
      id: "arena/waiting",
      tone: "info",
      title: "Not rated yet",
      body: arena.qualify
        ? "This entry joins the pool once its own run has finished, and is rated from its first finished match."
        : "This entry is rated from its first finished match.",
    });
  }

  const table = await recentMatches(submissionId, arena);
  if (table) {
    items.push({ kind: "note", id: "arena/matches", title: "Recent matches", body: table });
  }

  return items;
};

const forCompetitor = async (competition: string, user?: string): Promise<SurfaceItem[]> => {
  if (!user) return [];
  const items: SurfaceItem[] = [];

  const tracks = await arenaTracksOf(competition);
  for (const { track } of tracks) {
    const standings = await readStandings(track);
    if (!standings) continue;
    const ladder = ladderRows(standings, arenaBoard.parse({ track }));
    const mine = ladder.find((row) => row.userId === entrantOf({ user }));
    if (!mine) continue;
    items.push({
      kind: "fact",
      id: `arena/position/${track}`,
      // One ladder needs no name. Several are told apart by their track.
      label: tracks.length > 1 ? `Rank (${track})` : "Rank",
      value: `${mine.rank} of ${ladder.length}`,
    });
    items.push({
      kind: "fact",
      id: `arena/rating/${track}`,
      label: tracks.length > 1 ? `Rating (${track})` : "Rating",
      value: rating(mine),
    });
  }

  return items;
};

/** What an organiser should be told about one track, in the order they would ask. */
export const organiserItems = (
  track: string,
  standings: Standings,
  competition?: string,
  /** Whether this is the competition's only head-to-head track, which needs no name. */
  only = false,
): SurfaceItem[] => {
  const named = (label: string) => (only ? label : `${label} (${track})`);
  const { stats } = standings;
  const finished = stats.rated + stats.void;
  const items: SurfaceItem[] = [
    {
      kind: "fact",
      id: `arena/${track}/matches`,
      label: named("Matches"),
      value: `${stats.rated} rated, ${stats.waiting} waiting, ${stats.running} running`,
    },
    {
      kind: "fact",
      id: `arena/${track}/pool`,
      label: named("Pool"),
      value: `${stats.pool} entries, ${stats.short} in placement`,
    },
    {
      kind: "fact",
      id: `arena/${track}/pace`,
      label: named("Last hour"),
      value: `${stats.lastHour} ${stats.lastHour === 1 ? "match" : "matches"}`,
    },
  ];

  const warnings: string[] = [];
  if (finished >= 10 && stats.void / finished > 0.1) {
    warnings.push(
      `${stats.void} of ${finished} finished matches had no result. A referee that scores a ` +
        `crashed or stalled bot as the loser should leave almost none.`,
    );
  }
  if (stats.suspended) {
    warnings.push(
      `${stats.suspended} ${stats.suspended === 1 ? "entry is" : "entries are"} suspended for ` +
        `ending match after match without a result.`,
    );
  }
  if (stats.relaxed) {
    warnings.push(
      `The pool is too small for \`pairing.maxRepeats\`: ${stats.relaxed} ` +
        `${stats.relaxed === 1 ? "entry was" : "entries were"} matched against an opponent ` +
        `past it, having nobody else to play.`,
    );
  }
  if (stats.stopped === "budget") {
    warnings.push("The match budget is spent for now. More are made as the window moves on.");
  }
  if (stats.stopped === "until") {
    warnings.push("The track is past `games.until`. No more matches are being made.");
  }

  // Where to look. A void match has no page of its own for a competitor, and
  // its log is the only thing that says whether the referee or a bot failed.
  const voids = standings.voids ?? [];
  if (competition && voids.length && warnings.length) {
    const links = voids
      .map((job, index) => `[match ${index + 1}](/dashboard/${competition}/jobs/${job})`)
      .join(", ");
    warnings.push(`The most recent matches with no result: ${links}.`);
  }

  if (warnings.length) {
    items.push({
      kind: "note",
      id: `arena/${track}/warnings`,
      tone: "warning",
      title: `Head-to-head on ${track}`,
      body: warnings.map((line) => `- ${line}`).join("\n"),
    });
  }

  return items;
};

export const content = surfaces({
  [surface.std.submissionDetail]: ({ subject }) => forSubmission(subject.submission),
  [surface.std.competitionYou]: ({ subject, user }) => forCompetitor(subject.competition, user),
  [surface.std.dashboardOverview]: async ({ subject }) => {
    const items: SurfaceItem[] = [];
    const tracks = await arenaTracksOf(subject.competition);
    for (const { track } of tracks) {
      const standings = await readStandings(track);
      if (standings) {
        items.push(...organiserItems(track, standings, subject.competition, tracks.length === 1));
      }
    }
    return items;
  },
});
