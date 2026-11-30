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

## Where it stands

Everything decided above is built, on the `arena-teams` branch of the kit, the
Too Many Chefs project and the docs repository. Each item was run against the
Too Many Chefs test ladder unless it says otherwise.

| Item                                                              | Where                                                 | Checked                                 |
| ----------------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------- |
| Teams, forfeits, notes and columns                                | `arena`                                               | Live                                    |
| Small fixes: failed-entry note, headline score, empty score chart | `arena`, UI                                           | Live                                    |
| `retry: true` in a reply                                          | `runner-script`                                       | Live: two retries, then the job fails   |
| Starter folder for a new repository                               | `integration-github-classic`                          | Unit tests only. Not run against GitHub |
| `maxQueued`, and `gates-eligibility`                              | `gates-standard`, new package                         | Live                                    |
| `artifacts: { paths, keepDays }`                                  | `runner-script`, `arena`, UI                          | Live, with a short expiry               |
| Relative `build.context`                                          | `runner-script`                                       | Live                                    |
| A container for each entry                                        | core `machine.run`, `machine-docker`, `runner-script` | Live                                    |

## Still open

- A competitor's list of matches has up to eight columns and sits in the narrow
  side column of the submission page, where it scrolls sideways. It needs a
  region in the main column, or a page of its own.
- The organiser's match page titles a 2v2 set "A v B v C v D".
- "Evaluated" on the dashboard counts an entry's own job and not its matches.
- `gates-eligibility` checks the address on the account. It cannot tell whether
  the address was confirmed, and with GitHub it sees only the primary address.
  The interim server checked every verified address on the GitHub account.
- An entry's container still has a writable root, because the kit copies files
  into it and Docker will not do that to a read-only one.
- A companion's wall-clock limit is the whole run's. A seat cannot be given a
  limit of its own.
- The starter folder upload needs a run against a real organisation.
- Service images. No published release has any of this yet.

## How each item was built

### 1. Teams, forfeits and what competitors see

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

### 8. A container for each entry

The only item that changed a core hook.

- `machine.run` takes `companions`: other commands to run beside the main one.
  Each shares one folder with the main command and nothing with the others, and
  the result says how each ended, including whether it ran out of memory.
- `machine-docker` gives each companion a container and a volume. The local
  machine refuses, since it cannot keep processes apart.
- `runner-script` takes `seats: { command, include, limits }`. The program's
  container then holds no entry. Each entry gets a container with its files at
  `/ock/submission`, and the request names a `room` per entry where it named a
  directory of files.
- `reduce` is told how each entry's container ended in `exits`, which is how a
  referee tells a competitor that their entry ran out of memory.
