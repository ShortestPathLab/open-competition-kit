# Arena plan

Head-to-head competitions: a competitor submits a bot, the kit plays it against
other competitors' bots without anyone asking, and a ladder ranks the bots by a
rating. Every entry plays at least a set number of rated games, and competitors
iterate by submitting new versions.

None of that is possible today. The kit assumes one submission produces one job,
which produces one score against a fixed benchmark. This plan changes core where
that assumption is built in, then adds an `arena` package that owns everything
specific to head-to-head play: matchmaking, ratings, the ladder and the panels
that explain them.

## What is built

Stages 1 to 7 are built, on the `arena` branch here and on branches of the same
name in the example project and the docs site. Stage 8 is untouched.

Checked end to end against Postgres and Docker, twice. Once with a toy referee:
house bots, uploaded entries, qualification, nine matches, replays kept, the
ladder, and an entry that always voids suspended. Once with the example's real
capture-the-flag referee and the contest harness, built from the config.

Then driven in a browser against the capture-the-flag config: sign-up, enrolment,
uploading a team through the form, a second entry replacing the first, the
ladder, the organiser dashboard and a match's page. That found three bugs the
scripted runs had missed, all fixed since:

- A form with one file field submits the file reference as the whole body. Only
  an object holding it was read, so an entry uploaded through the real form had
  no source.
- The example referee did not recognise a game won before time ran out, so
  every decisive early game was voided and the ladder was made of ties.
- A competitor was refused their own match's replay. An upload belongs to the
  account's id and a submission to the id the kit knows the competitor by, and
  the rule compared the wrong one.

Where the build departs from the plan below, the text has been changed to say
what was built. The departures worth knowing about:

- The `openskill` system is written out in the package, about forty lines from
  the paper, and pinned by a test to the reference library's figures. There is
  no dependency to check the licence of.
- The match list on a submission's page is a markdown table in a note, and not a
  component. Nothing in the package needs a build step.
- An entry qualifies when its own job ends as `done`. With `runner-script` a
  failed case does not fail the job, so a referee fails a test game by answering
  `reduce` with an error. The example referee and the docs both do this.
- Among the opponents nearest in rating, pairing takes whoever the entry has met
  least. An end-to-end run gave one entry the same opponent three times running
  by chance, which a pool of three makes likely enough to design out.
- `maxRepeats` is set aside when an entry has no other opponent left, which is
  simpler to state and to test than "too few to reach `min`".
- The config schema has to accept its own output. Core writes the parsed block
  back over the one in the config, so it is parsed again on every read. A
  default that a later check refused made a valid config invalid the second time
  it was read, and a test now parses every block twice.
- The capture-the-flag example is a config of its own,
  `competition.ctf.config.yaml`, and not a second competition in the main one.
  The published service images do not contain the arena package yet, and one
  missing package stops the whole config loading.

Still open from this plan: an upload that is not a zip cannot be read by a
runner ([#3](https://github.com/ShortestPathLab/open-competition-kit/issues/3)).
The fallback in Stage 2 covers a zip.

## Decisions already made

- Core learns that a job can hold several submissions, and gains a hook that runs
  on a timer. It learns nothing about games, ratings or pairing.
- `@open-competition-kit/arena` is a new package that is not installed by default.
- These are organiser settings rather than fixed behaviour: whether a rating
  belongs to an entry or to a competitor, which entries stay in the pool, how
  many games each entry costs, and the order the queue runs jobs in.
- Opponents share one container. The Pacman capture-the-flag harness imports both
  teams into one Python process, so separate sandboxes would not help that game
  anyway, and building them means a multi-container machine. The risk is written
  into the docs instead (see [Risks](#risks)).
- Competitors do not see match logs for now, because a match log holds every
  seat's output. Organisers do.
- House bots appear on the ladder by default.
- `glicko2` is the default rating system. Its deviation drives the provisional
  state.

## Words used below

- Entry: a submission on a track that runs the arena.
- Entrant: whoever an entry belongs to. Today that is always one user. The arena
  finds it through a single function, `entrantOf(submission)` in `entrant.ts`,
  so that teams ([#2](https://github.com/ShortestPathLab/open-competition-kit/issues/2)) change that function and nothing else. The settings
  below that say "competitor" mean the entrant.
- Match: a job that holds several submissions.
- Seat: one submission's place in a match, numbered from 0.
- House bot: an entry the organiser supplies. House bots fill an empty pool and
  anchor the rating scale.
- Qualification: the ordinary single-submission job every entry already gets.
  On an arena track it is a smoke test, and an entry joins the pool once it
  passes.
- Placement: an entry's first `games.min` rated matches.

## Stage 1: jobs that hold several submissions

The data model, in [`hook/db.ts`](../packages/core/hook/db.ts):

- A `seat` table: `{ job, submission, track, position }`. `track` is there so the
  scheduler can load every seat on a track in one query; `db.list` matches
  columns exactly and has no joins.
- Two new job fields. `track` lets a job find its competition without going
  through a submission. `priority` is an integer, higher runs first, default 0.
  A match job leaves `submission` empty, so every page and loader that lists a
  submission's jobs leaves matches out without being told.
- `scheduledAt` on `competition`, an ISO string, for the scheduling lease in
  Stage 3.
- `JobStatus.cancelled`, added to `TERMINAL` in [`job.ts`](../packages/core/job.ts),
  for matches the arena withdraws before they run.

`db-prisma` generates its schema from these tables and runs `prisma db push` on
boot, so the new table and columns appear on the next start with their defaults.
Rows written before the change have an empty `track` and fall back to their
submission.

The API, in [`participation.ts`](../packages/core/kit/participation.ts) and
[`collections.ts`](../packages/core/collections.ts):

- `jobs.createMatch({ track, seats, priority })` writes the seat rows first, then
  the job, using an id it generates itself. In the other order a runner polling
  between the two writes could claim a pending match that has no seats.
- `jobs.seats(job)` returns the seats ordered by position, and `seats.list` /
  `seats.of(submission)` find the matches an entry played.
- `jobs.trackOf(job)` and `jobs.competitionOf(job)` read `job.track` and fall
  back to the submission. `jobs.run` routes its hooks through these instead of
  `jobs.owner`, which keeps meaning "the submission" and fails clearly for a
  match.
- `standard`'s `submit` and `jobs.createFromSubmission` set `track` on the jobs
  they create.
- A `track` namespace in [`namespace.ts`](../packages/core/namespace.ts), with its
  case in the context owner match, so a package can keep state on a track. The
  arena keeps its rating snapshot there.
- `schedule.lease(competition, { now, everyMs })` answers whether this caller may
  run the scheduler for a competition right now. It reads `scheduledAt` and, when
  the last run is older than `everyMs`, claims the row with a compare-and-set on
  the value it read. A database package without `db.claim` gets the same
  read-then-write fallback and warn-once that `jobs.claim` has. The due check,
  `scheduleDue`, is a pure function beside `staleClaims` so it can be tested on
  its own. `schedule.run(competition)` calls the hook below.
- `jobs.cancel(job)` withdraws a pending job with a claim guarded on `pending`,
  so it loses cleanly to a runner that got there first.
- A competition's row is created if missing and otherwise left alone. An upsert
  on every boot would reset `scheduledAt`.

The hook, in [`hook/index.ts`](../packages/core/hook/index.ts):

```ts
runner: S.Struct({
  prepare: hook<{ competition: string }, void>(),
  schedule: hook<{ competition: string }, void>(),
  // ...
}),
```

`schedule` is the only hook that runs repeatedly with no job and no request
behind it. `noop` gains `schedule: noop`. The API type in
[`api.ts`](../packages/core/api.ts) and the exports in
[`sdk/index.ts`](../packages/sdk/index.ts) gain `seats` and the new job and
competition methods.

Nothing here changes an existing hook signature, so it ships without a `!`.

## Stage 2: submissions as snapshots, one source per seat

A match runs days after its entry was submitted. Today the GitHub integration
stores a branch name and downloads whatever the branch holds when the job
starts, so a competitor who pushes after submitting has their later games played
by different code. Solo competitions have the same problem with re-runs and long
queues.

github-classic
([`index.ts`](../packages/packages/integration/github-classic/index.ts),
[`refs.ts`](../packages/packages/integration/github-classic/refs.ts)):

- Implement `submissions.submit`. Resolve the selected branch to its head commit
  (`branchesFor` already returns `sha`), write `sha` into the body next to
  `owner`, `repo` and `ref`, then call `next` with the new body. A branch that
  cannot be resolved refuses the submission there, rather than failing a job
  later. The selection is a JSON string held inside the JSON body, and the body
  has had three shapes over time (`selectedRefBody` in `refs.ts` reads all of
  them), so the rewrite parses the inner value, adds `sha`, and writes it back in
  the shape it found.
- Download the zipball at `sha` when the body has one. Older bodies keep using
  the branch.
- Store the archive once per submission instead of once per job: write it as a
  submission-owned file and set `submissionSource` in the submission's context.
  `runner.setup` does this for the job's submission, or for every seat of a match,
  and skips any submission that already has a source. An entry playing 50 matches
  is downloaded once, so GitHub API calls grow with entries rather than with
  matches.
- Remove the `teardown` purge. It deletes every file a job owns, which after
  Stage 4 includes replays, and archives no longer belong to jobs.
- Link the submission page to the commit's tree rather than the branch's.

[`sdk/source.ts`](../packages/sdk/source.ts):

- `source.archive(job, { seat })` and `source.files(job, { allow, seat })` look
  in this order: the job's own `submissionSource` (jobs created before this
  change, and only when no seat is given), then the submission's
  `submissionSource`, then the legacy base64 value on the job.
- One more fallback closes an existing gap. Nothing sets `submissionSource` for a
  track that takes an uploaded file, so no runner can read those submissions
  today. When a submission body holds exactly one `FileRef`, use it.
  [#3](https://github.com/ShortestPathLab/open-competition-kit/issues/3) tracks the whole of that bug, which also covers uploads that are not
  zips and moving an upload's ownership to its submission. This stage does the
  fallback, and the rest can follow separately.
- `source.seats(job, { allow })` returns `{ position, files }` for every seat.

## Stage 3: the runner service schedules and prioritises

Both changes are in
[`runner-service/index.ts`](../packages/services/runner/runner-service/index.ts)
and [`queue.ts`](../packages/services/runner/runner-service/queue.ts).

### Scheduling

A third polling worker, beside the job poll and the stale-claim sweep, runs
every `OCK_RUNNER_SCHEDULE_MS` (default 10000). For each competition it asks
`schedule.lease`, and the winner calls `runner.schedule` resolved through
that competition's `with:` list. A competition that throws is logged and
skipped, as `prepareRunners` does. The lease means two runner services do not
both schedule within one interval. A tick that runs longer than the interval can
overlap the next one on another host, so the arena re-reads pending matches
before creating any (Stage 5).

The hook is not specific to the arena. A scheduled final evaluation
([#8](https://github.com/ShortestPathLab/open-competition-kit/issues/8)) would be its second user.

### Priority

The job poll lists every pending job and awaits the whole batch before it looks
again, so a job queued behind a batch of 50 matches waits for all 50. Replace
that with slots:

- `pickNext(pending, free)` sorts by `priority` descending, then `createdAt`,
  then id, and takes `free` of them. It is pure and tested on its own.
- Each poll works out `free` as `OCK_RUNNER_CONCURRENCY` minus jobs in flight,
  claims that many, and starts them without awaiting. A finished job frees its
  slot for the next poll.
- `busy()` becomes "a poll is running or a job is in flight", which is what the
  config watcher waits on before it restarts. The scheduler stops first when the
  service drains.

Solo competitions benefit as well: a fresh submission no longer waits behind a
long batch.

Priority is strict. A class of jobs that is always being topped up will hold
back everything below it for as long as it has work, which is why the arena's
defaults in Stage 5 put placement matches level with ordinary jobs. Jobs at the
same priority run oldest first, so the two interleave.

Choosing which runner services take which competitions' jobs
([#9](https://github.com/ShortestPathLab/open-competition-kit/issues/9)) builds on `job.track` from Stage 1 and is not part of this plan.

## Stage 4: runner-script plays matches

[`runner/script`](../packages/packages/runner/script/index.ts) keeps its three
phases. A job with seats is a match, and the request and reply change shape.
Its own `competitionOf` walks from the job to its submission to the track, which
has nothing to walk through on a match, so it moves to `jobs.competitionOf` from
Stage 1.

The request in [`protocol.ts`](../packages/packages/runner/script/protocol.ts)
gains a field and changes none, so `PROTOCOL` stays 1:

```ts
/** Every seat, in position order. Only in a match. */
seats?: readonly {
  position: number;
  /** Only on `evaluate`, where the files are on disk. */
  root?: string;
  files?: readonly string[];
}[];
```

Seat files land under `/ock/seats/<position>/`, filtered by
`submission.allow` like a solo submission. A match request carries no user,
submission or entry ids, so a referee cannot treat a known opponent
differently.

In a match, `evaluate` and `reduce` answer with a list holding one flat row per
seat, in position order, each checked by `row()`. A list of the wrong length is
an error that names the phase. A `reduce` of `null` sums each seat's rows across
cases. A failed case scores an empty row for every seat, as it does for a solo
submission. The list is stored under `reference.std.output`.

An empty row is not a result. A case fails when the container is killed, and a
container is killed for the whole match, so nobody can say which seat caused
it. The arena treats a match with any seat missing its result field as void
(Stage 5) and never as a draw, or a losing bot could hang until the timeout to
escape the loss. The referee has to do the attributing: enforce its own
per-move and per-game time limits, well inside `timeoutMs`, and score the seat
that broke them as the loser. The runner-script docs say this where they
describe matches.

A new optional `artifacts:` key lists absolute paths to take out of each
`evaluate` run, for example `/tmp/replay-0`, which is where a replay goes. Each
file that exists is written as a job-owned file, and the refs are recorded under
`open-competition-kit/tag/artifacts`. This works for solo jobs too.

Internally, the plan/evaluate/reduce loop takes a list of participants, one for a
solo job and several for a match, so both paths share it. `row.test.ts` gains
cases for per-seat validation and the per-seat sum.

## Stage 5: the arena package

`packages/packages/arena`, published as `@open-competition-kit/arena`. The
logic is pure functions over plain data with an injected clock and random
number generator. The hooks load state, call them, and write the results back.

```
arena/
  index.ts          the Package: hook wiring only
  config.ts         zod schemas for the track and leaderboard `arena:` blocks
  entrant.ts        who an entry belongs to
  state.ts          loads a track's entries, matches and results
  result.ts         a match's per-seat rows to placements
  pool.ts           which entries may be matched
  pairing.ts        chooses opponents
  plan.ts           state + config + now -> matches to create and cancel
  rating/           elo.ts, glicko2.ts, openskill.ts, bradley-terry.ts
  house.ts          house bot users, submissions and archives
  leaderboard.ts    rows for boards with an `arena:` block
  surfaces.ts       panels
```

### Track configuration

Declared as a `track` config extension, so a misspelled key fails at boot.

```yaml
arena:
  seats: 2
  qualify: true # an entry joins the pool once its own job is done
  pool:
    keep: latest # latest | newest | all
    count: 3 # with keep: newest, how many per competitor
  games:
    min: 50 # rated games before an entry leaves placement
    max: 200 # optional; stop scheduling an entry after this many
    ongoing: false # keep matching entries past min, up to max
    queueDepth: 2 # pending or running matches per entry at once
    maxVoids: 5 # void matches in a row before an entry is suspended
    budget: # optional ceiling for the whole track
      matches: 600
      windowMinutes: 60
    until: "2027-06-01T09:00:00+10:00" # optional; no new matches after this
  pairing:
    by: rating # rating | random
    explore: 0.1 # chance of a uniformly random opponent instead
    sameCompetitor: false # may two entries by one competitor meet
    maxRepeats: 5 # meetings per pair, relaxed when the pool is too small
    mirror: false # play each pairing twice with seats swapped
  priority: # higher runs first; standard's jobs are 0
    qualification: 10
    placement: 0
    ongoing: -10
  rating:
    system: glicko2 # elo | glicko2 | openskill | bradley-terry
    per: entry # entry | competitor
    inherit: true # a new entry starts from its competitor's last rating
    params: {} # per system, e.g. { k: 32 } for elo
  result:
    field: score # the per-seat field that decides placement
    order: desc # equal values are a draw
  house:
    - id: baseline
      name: Baseline
      files:
        myTeam.py: ${{ text("./house/baselineTeam.py") }}
```

The schema refuses combinations that mean nothing: `elo`, `glicko2` and
`bradley-terry` with more than two seats, `pool.count` without `keep: newest`,
`inherit` with `per: competitor`, and `max` below `min`.

The priority defaults follow from the queue being strict. Placement matches sit
at 0, level with every other competition's jobs, so a deployment that also runs
solo competitions serves both in the order they arrived. Ongoing matches sit
below that and only use idle capacity. Qualification sits above, because it is
one short job that a competitor is waiting on. An organiser who raises
`placement` above 0 is choosing to make other competitions wait.

How the organiser settings map to the decisions:

| Decision                       | Settings                                                                                                                                                |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rating per entry or competitor | `rating.per`, `rating.inherit`, and the board's `show`                                                                                                  |
| Which entries stay in the pool | `pool.keep`, `pool.count`                                                                                                                               |
| Compute budget                 | `games.min`, `games.max`, `games.ongoing`, `games.budget`, `games.until`, `games.maxVoids`, plus `maxSubmissions` and `rateLimit` from `gates-standard` |
| Queue priority                 | `priority.*`, `games.queueDepth`                                                                                                                        |

### Hooks

`runner.prepare` makes sure each house bot exists: a user row, and a submission
whose id includes a hash of its files, with the files zipped into a
submission-owned archive and `submissionSource` set. Editing a house bot's files
produces a new submission, and the old version leaves the pool. House bots skip
qualification.

`runner.schedule`, for each arena track in the competition:

1. Load the state: the track's submissions and their qualification jobs, its
   match jobs (`jobs.list({ track })`), seats (`seats.list({ track })`) and the
   outputs of finished matches.
2. Turn each finished match into placements by `result.field` and `result.order`.
   A match is void and not rated when it ended in `error` or `skipped`, or when
   any seat's row has no `result.field`. The referee is expected to score a bot
   that crashes or runs out of time as the loser, so a void means the referee or
   the machine failed, or a bot got past the referee's own limits.
3. Compute ratings from every result, ordered by job `createdAt` then id, and
   write a snapshot to the track's context under
   `open-competition-kit/tag/arena/standings`: a line per entry that has played,
   the suspended entries, the latest matches with no result, the counts the
   organiser's panel reports, and when it was computed.
4. Plan, in `plan.ts`:
   - The pool is every qualified entry the `pool` rule keeps, plus the current
     house bots.
   - An entry whose last `games.maxVoids` matches were all void is suspended: it
     leaves the pool and its pending matches are cancelled. A void gives no
     rating, so without this an entry that always voids would be scheduled
     forever, and hanging on purpose would cost nothing. A suspended entry stays
     out until the competitor submits a new one. House bots are never suspended,
     since a house bot that voids is the organiser's problem to see, and the
     dashboard panel reports it.
   - Pending matches that include an entry no longer in the pool are cancelled.
   - An entry needs games when it is in placement, or when `ongoing` is set and it
     is under `max`. Entries with `queueDepth` matches already pending or running
     are skipped. Placement goes first, then fewest games, then oldest entry.
   - The budget counts matches created in the trailing window, and nothing is
     created after `until`.
   - Opponents come from `pairing.ts`: by rating distance with `explore` chance
     of a random pick, taking whoever the entry has met least among the nearest,
     skipping the same entrant unless allowed, and skipping pairs at `maxRepeats`
     unless the entry has nobody else left to play. The dashboard panel says
     when it had to set that aside.
   - Seat order is random, or both orders when `mirror` is set.
5. Re-read pending matches, then create the planned matches with
   `jobs.createMatch` at the `placement` or `ongoing` priority, and cancel with
   `jobs.cancel`.

`submissions.submit` calls `next`, then sets the new qualification job's priority
on arena tracks.

`leaderboard.loader` answers for boards with an `arena:` block by reading the
snapshot, so drawing the ladder costs one context read. Every other board passes
inward.

```yaml
leaderboards:
  - id: ladder
    name: Ladder
    arena:
      track: main
      show: best # best | latest | all entries per competitor
      provisional: last # show | hide | last
      house: true # include house bots
      rank: conservative # rating | conservative
    shape:
      - { id: rank, name: Rank, kind: number }
      - { id: user, name: Competitor }
      - { id: rating, name: Rating, kind: number }
      - { id: games, name: Games, kind: number }
      - { id: wins, name: Wins, kind: number }
```

A row carries `rank`, `user`, `userId`, `submission`, `entry` (the attempt
number), `rating`, `deviation` and `conservative` where the system has them,
`games`, `wins`, `losses`, `draws`, `provisional` and `house`. The existing
ag-grid, card and chart packages draw these rows unchanged.

`surface.content` adds:

- On `submission/detail`: rating, games out of `min`, wins, losses and draws,
  whether the entry is active, retired, suspended or waiting to qualify, and its
  last ten
  matches with opponent, result and replay link. The match list is a markdown
  table in a note.
- On `competition/you`: where the competitor's active entry sits on the ladder.
- On `dashboard/overview`: matches pending and running, matches per hour, the
  void rate, suspended entries, entries short of `min`, budget used, and any
  `maxRepeats` relaxation.

### Ratings

Each system implements one interface: results in, ordered, and a rating per unit
out, where a unit is an entry or an entrant depending on `rating.per`.

- `elo`: `k` (default 32) and `initial` (1500). No deviation.
- `glicko2`: Glickman's algorithm with each game as its own rating period.
  Defaults 1500, deviation 350, volatility 0.06, `tau` 0.5. Tested against the
  worked example in Glickman's paper.
- `openskill`: the Plackett-Luce model from Weng and Lin's paper, which the
  OpenSkill libraries use by default. The only choice for more than two seats.
  Tested against the reference library's figures for a two-player game.
- `bradley-terry`: a batch fit over every two-seat result by the MM algorithm,
  draws counted as half a win each way, with a weak prior so an unbeaten or
  winless entry still gets a finite rating. Scaled to Elo-like numbers. It is the
  only system where the order of games does not matter, which suits the final
  ranking, because a submitted bot does not change between games.

`conservative` is `rating - 2 * deviation` for Glicko-2 and `mu - 3 * sigma` for
OpenSkill, and equals `rating` otherwise. With `inherit`, a new entry starts at
its competitor's previous rating with the deviation reset to the system's
starting value.

Ratings are recomputed from the full history on every tick. That is simple and
always reproducible, and the cost is reading every match on the track rather than
the arithmetic. Stage 8 makes it incremental if a real competition shows the
reads are too slow.

### Tests

- Unit tests for each rating system against published or hand-computed values.
- `pool`, `pairing` and `plan` with a seeded random number generator: constraints
  hold, budgets hold, cancellation catches retired entries, `maxRepeats` relaxes
  only when it must, and an entry is suspended after `maxVoids` voids in a row.
- `result.ts`: a match with a seat missing its result field is void, and equal
  values are a draw only when every seat has one.
- A simulation: 30 bots with hidden strengths, a fake referee that decides each
  match from those strengths, and the scheduler run tick by tick until it stops
  creating matches. Every entry reaches `min`, and the ladder's order correlates
  with the hidden strengths (Spearman above 0.9).

## Stage 6: the UI service

- [`files.server.ts`](../packages/services/ui-service/src/lib/files.server.ts):
  downloads go through a new `requireReadableFile`, which lets a competitor read
  a file owned by a job when the job's submission is theirs or they hold one of
  its seats. `requireOwnedFile` is unchanged and still guards uploads. A submission-owned file
  stays readable by that submission's competitor only, so a seat never opens an
  opponent's source. Organisers keep reading everything.
- [`surface-fn.ts`](../packages/services/ui-service/src/lib/surface-fn.ts):
  `widen` fills `track` from `job.track` when a job has no submission, and
  `mayRead` lets a seat holder read a match job's subject.
- A new organiser page, `dashboard/$competitionId/jobs/$jobId`, shows any job:
  status, seats, per-seat result, log and artifacts. It reuses the
  submission-readout pieces, and the arena's dashboard panel links to it. Server
  functions follow the current `lib/*-fn.ts` layout.
- Match logs stay organiser-only, because a match log carries every bot's output.
- Dashboard counts group jobs by submission, so matches already fall out of them.
  Check that, rather than change it.

## Stage 7: an example competition, and the docs

The example project gains a `ctf` competition, in a config of its own:

- The Pacman dockerfile built with `PACMAN_REF=master`.
- `referee.py`: `plan` picks layouts, and `evaluate` copies seat 0 in as the red
  team and seat 1 as the blue team, runs `capture.py` with `--record`, and returns
  one row per seat with `score` as 1, 0.5 or 0.
- `submission.allow: [myTeam.py]`, `artifacts: ["/tmp/replay-0"]`.
- The harness's `berkeleyTeam` and `emptyTeam` as house bots, a ladder board,
  and the existing gates. `staffTeam` needs a planner the image does not have.

The docs site, following its standing conventions (npm names, Docker as the only
stated requirement in the Guide, package pages written by hand):

- `packages/arena.md`, and an entry in the sidebar.
- A Guide page on head-to-head competitions, with the shared-container risk in
  plain terms.
- The match protocol and `artifacts:` in `extending/runners.md` and
  `packages/runner-script.md`.
- Pinned commits in `packages/integration-github-classic.md`.
- `OCK_RUNNER_SCHEDULE_MS` in `reference/environment.md`. The new hook and fields
  reach `reference/hooks.md` and `reference/config.md` once those are generated.

## Stage 8: later

- Incremental ratings: fold new results into the snapshot with a cursor, and
  recompute fully only when the rating settings' hash changes.
- `@@index` support in `toPrisma`, starting with `seat.submission` and
  `seat.track`.
- A sandbox per seat, which needs a machine that runs several containers wired
  to a referee over standard input and output.
- Unrated practice matches against a chosen opponent, a final round-robin, and a
  rating history chart.
- Match logs filtered to the reader's own seat.

## Order of work

| Stage | Depends on | Size | Useful on its own                                      |
| ----- | ---------- | ---- | ------------------------------------------------------ |
| 1     |            | M    | No, but harmless                                       |
| 2     | 1          | M    | Yes: reproducible GitHub submissions, uploads runnable |
| 3     | 1          | S    | Yes: priority and slots for every competition          |
| 4     | 1, 2       | M    | Yes: artifacts for solo jobs                           |
| 5     | 1, 3, 4    | L    |                                                        |
| 6     | 1, 5       | M    |                                                        |
| 7     | 5, 6       | M    |                                                        |

Stages 2, 3 and 4 can proceed in parallel once Stage 1 lands. Commits follow the
existing scopes: `core`, `sdk`, `runner-service`, `runner-script`,
`github-classic`, `arena`, `ui-service`, `docs`.

## Risks

### Shared container

During a match every bot and the referee run in one container. A bot can read
its opponent's files and, in principle, interfere with the referee or overwrite
the reply file. The referee writing its reply last narrows that, but it is not a
security boundary. The docs say so, and suggest reviewing the code and replays of
the top entries, and re-running matches among them, before results are final.

A shared container also means a kill cannot be blamed on one seat. Voiding those
matches and suspending entries that keep voiding (Stage 5) removes the reward
for hanging, but it depends on the referee enforcing its own time limits.

### Compute

Every entry costs about `games.min` matches. 100 competitors making 20
submissions each at 50 games is 100,000 matches; at an estimated minute per
capture-the-flag match and four concurrent runs, that is roughly 17 days of
runner time. `games.budget`, `pool.keep` and the submission gates are how an
organiser keeps that in hand, and the arena docs should carry this arithmetic.

### Snapshot lag

The ladder is at most one scheduling interval behind the last finished match.

### Overlapping ticks

A tick longer than `OCK_RUNNER_SCHEDULE_MS` can overlap a tick on another runner
service. Re-reading pending matches before creating any limits the damage to a
few extra matches.
