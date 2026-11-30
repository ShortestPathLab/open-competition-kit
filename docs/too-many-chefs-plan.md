# Closing the Too Many Chefs gaps

Moving Part 4 of Too Many Chefs onto the kit turned up 26 gaps, listed in
`GAPS.md` of the `open-competition-kit-too-many-chefs` project. This is what
was decided about each on 2026-11-30, and the order to build them in.

## Decisions

| Gap                                           | Decision                                                                                                                        |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Teams (ratings, records, who you played with) | The track says `teams: { size: 2 }` and the arena deals seats into teams itself.                                                |
| Team ratings                                  | Team support in both `elo` and `openskill`. Too Many Chefs uses `elo` with `k: 16`, `initial: 1000`, as its specification says. |
| Choosing a teammate                           | Left random.                                                                                                                    |
| A crash that costs only the crasher           | A referee marks the seat at fault with `forfeit`. That seat is rated as a loss, and nobody else is rated.                       |
| Telling a competitor why they crashed         | A private `note` per seat, shown to that seat's competitor and to organisers.                                                   |
| What a competitor sees of a set               | "With" and "Against" apart, the result by team, and the row fields the track lists in `result.columns`.                         |
| A container for each seat                     | Build it: the referee in one container and each seat in its own.                                                                |
| Old replays                                   | A retention setting on `artifacts`, with the dates shown.                                                                       |
| Who may submit                                | A new gate package: allowed email domains and an allow-list.                                                                    |
| One entry in the queue at a time              | Build it, as a gate.                                                                                                            |
| Repository contents                           | `integration-github-classic` fills a new repository from a folder beside the config.                                            |
| A check set that fails through nobody's fault | A referee can answer `retry: true`, and the job is queued again.                                                                |
| Building from a local template                | Make `runner.build.context` take a local folder, and document it.                                                               |
| Hiding staff from the ladder, nicknames       | Not building.                                                                                                                   |
| Read-only staff, CSV export                   | Not building.                                                                                                                   |

The small rough edges are fixed without further discussion: the "Not rated
yet" note on an entry that failed its check, "No headline score" on one that
passed, and the dashboard widgets that ignore ladder sets.

## Order of work

### 1. Teams, forfeits and what competitors see (built, branch `arena-teams`)

All in the `arena` package. Nothing in core, the runner or the UI changed.

- `teams.size` on a track. Seats are dealt to teams in order, so with a size
  of 2, positions 0 and 1 are one team. Seating is random, so teammates are
  too.
- A team's score is the mean of its seats' scores, and every seat takes its
  team's place. A place shared with a teammate is no longer a draw.
- `elo` rates a team at the mean of its members and moves each member by the
  same amount. `round: 1` moves ratings by whole numbers. `openskill` rates a
  team as the sum of its members, as the OpenSkill libraries do.
- `glicko2` and `bradley-terry` are refused on a track with teams.
- `result.forfeit` names the row field a referee sets on a seat at fault.
  Under `elo` and `openskill` only that seat is rated and only it has the game
  counted, so the other seats are still owed a game. Under the other two
  systems a forfeit is an ordinary loss and the other seat takes the win.
- `result.note` and `result.columns` put a referee's message and chosen
  fields from a competitor's own row beside each of their matches.

Still to do for this item: the arena's page in the docs repository, and the
organiser's match page, which still titles a 2v2 set "A v B v C v D".

### 2. Small fixes

- The arena's note for an entry whose own job failed.
- A headline for a check result. The likely fix is in the example's referee:
  answer with one number.
- Dashboard: count ladder sets in "Evaluated", and hide "Best score per
  competitor" on a track that has an arena.

### 3. Retry

`runner-script` accepts `{ "ok": false, "retry": true }` from any phase. The
job goes back to pending, up to a small limit kept on the job, and then fails
as it does now. For a match, the limit reached is a void.

### 4. Starter files for GitHub

`github: { starter: ./starter }` on a competition. At enrolment the package
pushes the folder as the repository's first commit. Editing the folder affects
only people who enrol afterwards.

### 5. Gates

- A new `gates-eligibility` package: `allowDomains` and `allowEmails` on a
  competition or a track, checked against the account's verified email when
  somebody enrols and when they submit.
- `maxQueued` in `gates-standard`: refuse a submission while the competitor
  has that many whose own job has not finished.

### 6. Replay retention

`artifacts` grows a long form, `{ paths, keepDays }`. The runner service's
scheduler deletes files past their date and marks the stored record, and the
places that list a file say when it expires or when it went.

### 7. Local build context

Check what `runner.build.context` does today. If it already takes a folder
beside the config, document it and move the Too Many Chefs image onto a local
template build. If not, make it.

### 8. A container for each seat

The largest item, and the only one that changes the machine hooks.

- `machine` gains a way to run several containers that share one small volume
  and nothing else.
- `runner-script` gains `seats: { command, limits }`. With it, the referee
  starts in one container and each seat's command in its own, with that
  seat's files and its own CPU and memory limits.
- The request tells the referee where each seat's socket folder is, and the
  kit tells the referee how each seat's container ended, so an entry that ran
  out of memory can be told so.

Open questions for this item: what the shared volume is on a machine that is
not Docker, and whether a seat's container may start before the referee is
listening.

## Found while building

- A competitor's list of matches now has up to eight columns and sits in the
  narrow side column of the submission page, where it scrolls sideways. It
  needs a region in the main column, or a page of its own.
