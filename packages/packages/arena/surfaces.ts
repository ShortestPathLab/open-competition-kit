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
  nicknames,
  reference,
  submissions,
  surface,
  surfaces,
  unsafe,
  type SurfaceItem,
} from "@open-competition-kit/sdk";
import { arenaBoard, type ArenaTrack } from "./config";
import { entrantOf } from "./entrant";
import { tally } from "./rating";
import { outcomeOf, teamsOf, type MatchShape, type ResultRule } from "./result";
import { shapeOf } from "./ladder";
import { ladderRows, type Standing, type Standings } from "./standings";
import { arenaOf, arenaTracksOf } from "./state";
import { readStandings } from "./tick";
import type { Row } from "./types";

const RECENT = 10;

/** Won, lost and drawn, short enough for a tile. */
const record = (row: Pick<Standing, "wins" | "losses" | "draws">) =>
  `${row.wins} / ${row.losses} / ${row.draws}`;

const rating = (row: Standing) =>
  row.deviation === null ? `${row.rating}` : `${row.rating} ± ${row.deviation}`;

/** How one seat of a finished match is described to whoever sat in it. */
export const describeSeat = (
  status: string,
  rows: readonly Row[] | undefined,
  seats: number,
  seat: number,
  result: ResultRule,
  shape: MatchShape = {},
): string => {
  const outcome = outcomeOf(
    { id: "", createdAt: 0, status, seats: Array.from({ length: seats }, () => ""), rows },
    result,
    shape,
  );
  if (outcome.kind === "open") return status === "running" ? "Running" : "Waiting";
  if (outcome.kind === "cancelled") return "Cancelled";
  if (outcome.kind === "void") return "No result";
  // Somebody was at fault. It cost them the game and counted for nobody else.
  if (outcome.forfeit) return outcome.forfeit.includes(seat) ? "Forfeited" : "Not counted";

  const mine = outcome.places[seat]!;
  const standing = tally(outcome.places, seat, outcome.teams);
  if (standing === "draw") return "Drew";
  const sides = outcome.teams ? new Set(outcome.teams).size : seats;
  if (sides === 2) return standing === "win" ? "Won" : "Lost";
  return mine === 0 ? "Won" : `Placed ${mine + 1} of ${sides}`;
};

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/**
 * Links to whatever a match kept, a replay most often.
 *
 * The host serves a stored file to anybody seated in the match it belongs to,
 * so the same link works for both sides and for nobody else.
 *
 * A runner that keeps files for a set time stamps each with the day it goes.
 * That day is said beside the links, and once the files are gone, in place of
 * them, so a competitor is not left clicking a link to nothing.
 */
export const downloads = (kept: unknown): string => {
  if (!Array.isArray(kept)) return "";
  type Kept = {
    file?: { key?: string; name?: string };
    expires?: string;
    deleted?: string;
  };
  const entries = (kept as (Kept | null)[]).filter(
    (entry): entry is Kept & { file: { key: string; name?: string } } =>
      typeof entry?.file?.key === "string",
  );

  const live = entries.filter((entry) => !entry.deleted);
  const links = live.map((entry) => `[${entry.file.name ?? "file"}](/api/files/${entry.file.key})`);

  const soonest = live
    .flatMap((entry) => (entry.expires ? [entry.expires] : []))
    .toSorted()
    .at(0);
  if (soonest) links.push(`until ${day(soonest)}`);

  const gone = entries.flatMap((entry) => (entry.deleted ? [entry.deleted] : [])).toSorted();
  if (gone.length) links.push(`Deleted ${day(gone.at(-1)!)}`);

  return links.join(" ");
};

const nameOf = async (submission: string) => {
  const entry = await unsafe(submissions.get(submission)).catch(() => undefined);
  if (!entry) return "somebody";
  return nicknames.publicName(entry.user, entry.track);
};

/** Text that can sit in one cell of a markdown table. */
const cell = (value: unknown) =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .replaceAll("|", "\\|")
    .trim();

/**
 * An entry's most recent matches, newest first, as a markdown table.
 *
 * On a track with teams, the other seats are split into who the entry played
 * with and who it played against. The columns after the result are the
 * competitor's own row and nobody else's: the fields the track's
 * `result.columns` names, and the referee's note to this seat where any match
 * has one.
 */
const recentMatches = async (submission: string, arena: ArenaTrack) => {
  const mine = await unsafe(seatRows.list({ submission }));
  const newest = mine
    .toSorted((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    .slice(0, RECENT);
  if (!newest.length) return undefined;

  const shape = shapeOf(arena);
  const lines: { cells: string[]; note: string; files: string }[] = [];
  for (const seat of newest) {
    const job = await unsafe(jobs.get(seat.job)).catch(() => undefined);
    if (!job) continue;
    const all = (await unsafe(jobs.seats(seat.job))).toSorted((a, b) => a.position - b.position);
    const stored = await unsafe(
      outputs.get({ owner: seat.job, reference: reference.std.output }),
    ).catch(() => undefined);
    const rows = Array.isArray(stored) ? (stored as Row[]) : undefined;

    const teams = arena.teams ? teamsOf(all.length, arena.teams.size) : undefined;
    const index = all.findIndex((other) => other.position === seat.position);
    const namesOf = (keep: (other: number) => boolean) =>
      Promise.all(
        all.flatMap((other, i) => (i !== index && keep(i) ? [nameOf(other.submission)] : [])),
      ).then((names) => names.join(", "));

    const result = describeSeat(job.status, rows, all.length, index, arena.result, shape);
    const own = rows?.[index];
    const kept = await unsafe(
      outputs.get({ owner: seat.job, reference: reference.std.artifacts }),
    ).catch(() => undefined);

    lines.push({
      cells: [
        ...(teams ? [await namesOf((i) => teams[i] === teams[index])] : []),
        await namesOf((i) => !teams || teams[i] !== teams[index]),
        result,
        ...arena.result.columns.map(({ field }) => cell(own?.[field])),
      ],
      note: cell(own?.[arena.result.note]),
      files: downloads(kept),
    });
  }

  const noted = lines.some((line) => line.note);
  const header = [
    ...(arena.teams ? ["With"] : []),
    "Against",
    "Result",
    ...arena.result.columns.map(({ field, name }) => name ?? field),
    ...(noted ? ["Note"] : []),
    "Files",
  ];
  const row = (cells: string[]) => `| ${cells.join(" | ")} |`;
  return [
    row(header),
    row(header.map(() => "---")),
    ...lines.map((line) => row([...line.cells, ...(noted ? [line.note] : []), line.files])),
  ].join("\n");
};

const UNFINISHED = new Set(["pending", "running", "queued", "prepared"]);

/**
 * What an entry with no rating is told, which depends on how its own run went.
 *
 * An entry whose run failed is not waiting for anything. Telling it that it
 * joins the pool once its run has finished would be true of no future.
 */
export const unratedNote = (qualify: boolean, status: string | undefined): SurfaceItem => {
  if (qualify && status !== undefined && status !== "done" && !UNFINISHED.has(status)) {
    return {
      kind: "note",
      id: "arena/rejected",
      tone: "warning",
      title: "Rating",
      body: "Not in the pool. This entry's own run failed, so it is not matched. The log has the reason. Submit a new entry to join.",
    };
  }
  return {
    kind: "note",
    id: "arena/waiting",
    tone: "info",
    title: "Rating",
    body:
      qualify && status !== "done"
        ? "Not rated yet. This entry joins the pool once its own run has finished, and is rated from its first finished match."
        : "Not rated yet. This entry is rated from its first finished match.",
  };
};

const STATES = {
  active: "In the pool",
  retired: "Replaced by a newer entry",
  suspended: "Suspended",
} as const;

/** A submission, its track's arena, and its row on the standings if it has one. */
const standingOf = async (submissionId: string) => {
  const submission = await unsafe(submissions.get(submissionId));
  const arena = await arenaOf(submission.track);
  if (!arena) return undefined;

  const standings = await readStandings(submission.track);
  const row =
    standings?.rows.find((line) => line.submission === submissionId) ??
    (arena.rating.per === "competitor"
      ? standings?.rows.find((line) => line.userId === entrantOf(submission))
      : undefined);

  return { arena, standings, row };
};

/** The header tiles: what an entry is judged on. Nothing until it is rated. */
const statsForSubmission = async (submissionId: string): Promise<SurfaceItem[]> => {
  const found = await standingOf(submissionId);
  if (!found?.row) return [];
  const { arena, row } = found;

  return [
    { kind: "fact", id: "arena/rating", label: "Rating", value: rating(row) },
    {
      kind: "fact",
      id: "arena/games",
      label: row.provisional ? "Rated games, in placement" : "Rated games",
      value: row.provisional ? `${row.games} of ${arena.games.min}` : `${row.games}`,
    },
    { kind: "fact", id: "arena/record", label: "Won, lost, drawn", value: record(row) },
    { kind: "fact", id: "arena/state", label: "Status", value: STATES[row.state] },
  ];
};

/**
 * What a listing shows in place of the run's score: the entry's rating. The
 * run is its check set, whose score says nothing about how it plays, so an entry
 * the ladder has not rated shows no figure rather than that one.
 */
const resultForSubmission = async (submissionId: string): Promise<SurfaceItem[]> => {
  const found = await standingOf(submissionId);
  // `figure: score` keeps the job's own score in lists.
  if (!found || found.arena.figure !== "rating") return [];
  return [
    {
      kind: "fact",
      id: "arena/rating",
      label: "Rating",
      value: found.row ? rating(found.row) : "-",
    },
  ];
};

/**
 * What an entry's own run is. With `qualify` on, it is the check an entry
 * passes before it is matched, and its score is not the entry's standing.
 */
const runForSubmission = async (submissionId: string): Promise<SurfaceItem[]> => {
  const submission = await unsafe(submissions.get(submissionId));
  const arena = await arenaOf(submission.track);
  if (!arena?.qualify) return [];
  return [
    {
      kind: "note",
      id: "arena/check",
      title: arena.check.title,
      body: arena.check.description,
    },
  ];
};

/** The main column: an entry's matches. */
const mainForSubmission = async (submissionId: string): Promise<SurfaceItem[]> => {
  const found = await standingOf(submissionId);
  if (!found) return [];

  const table = await recentMatches(submissionId, found.arena);
  return table ? [{ kind: "note", id: "arena/matches", title: "Recent matches", body: table }] : [];
};

/** The side column: why an entry has no rating, when it has none. */
const forSubmission = async (submissionId: string): Promise<SurfaceItem[]> => {
  const found = await standingOf(submissionId);
  if (!found) return [];
  const { arena, standings, row } = found;

  if (standings?.suspended.includes(submissionId)) {
    return [
      {
        kind: "note",
        id: "arena/suspended",
        tone: "warning",
        title: "This entry has been suspended",
        body:
          `Its last ${arena.games.maxVoids} matches all ended without a result, which usually ` +
          `means it is crashing or running out of time. It will not be matched again. ` +
          `Submit a new entry to rejoin the pool.`,
      },
    ];
  }
  if (row) return [];

  const own = arena.qualify
    ? (await unsafe(jobs.list({ submission: submissionId })))
        .toSorted((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
        .at(0)
    : undefined;
  return [unratedNote(arena.qualify, own?.status)];
};

const forCompetitor = async (
  competition: string,
  user?: string,
  /** The one track the host is showing, when it shows one at a time. */
  only?: string,
): Promise<SurfaceItem[]> => {
  if (!user) return [];
  const items: SurfaceItem[] = [];

  const tracks = (await arenaTracksOf(competition)).filter(
    ({ track }) => only === undefined || track === only,
  );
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
  [surface.std.submissionStats]: ({ subject }) => statsForSubmission(subject.submission),
  [surface.std.submissionMain]: ({ subject }) => mainForSubmission(subject.submission),
  [surface.std.submissionResult]: ({ subject }) => resultForSubmission(subject.submission),
  [surface.std.submissionRun]: ({ subject }) => runForSubmission(subject.submission),
  [surface.std.competitionYou]: ({ subject, user }) =>
    forCompetitor(subject.competition, user, subject.track),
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
