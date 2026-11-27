# Single-entity behaviour in ui-service

A deployment often has one competition, and that competition often has one track. Both sample configs do. Labels and pickers written for many entities then offer a choice of one, or point at a list that redirects. This page records which surfaces handle that case and which are still planned.

The counts come from `useSingleEntity()` in `src/lib/competition-fn.ts`, backed by `getCatalogue`, which reads the same visibility-checked list as the competitions index. Until the count arrives, every surface renders its usual multi-entity form.

## Single competition: implemented

`/competitions` resolves the complete list visible to the current visitor before rendering. Exactly one result redirects to `/competitions/:id`, replacing the history entry. Zero results retain the empty state; multiple results retain the searchable index. Search filtering must never trigger this redirect. Errors use the route error boundary rather than looking like an empty list.

Visibility is viewer-specific: a public visitor may go directly to the only published competition while an administrator sees a list that also includes drafts. Existing links to `/competitions` remain valid entry points.

The rest of the chrome uses the same count, so nothing offers a list that would only redirect back to the one competition:

- The navbar link uses the competition's name and goes to its page. There is no Home link in any mode, since `/` redirects to `/competitions` and the brand already links to `/`.
- Pages inside the competition have no Competitions breadcrumb.
- The Browse competitions button on `/me`, `/me/enrolments`, `/me/submissions` and the 404 page becomes Go to {name}. The 404 page has no separate Go home button.
- `/me` has no Competitions stat, and its enrolment and submission cards leave out the competition name. Page descriptions under `/me` do not mention competitions.

## One track in the deployment: implemented

When the reader can see exactly one track across every competition, they can hold one enrolment at most, because enrolling twice in a track does nothing. Their enrolment list can never grow past one row, which is different from a list that happens to hold one row today.

- `/me` shows that enrolment in full (gate status, latest result, submit action) in an Enrolment panel above Submissions. There is no Enrolments tab, and `/me/enrolments` redirects to `/me`, replacing the history entry.
- `/me` has no Enrolled tracks stat, and `/me/submissions` has no Tracks stat.
- Submission cards on `/me` lead with the submission number instead of the track name. The list on `/me/submissions` has no Track column, and its search placeholder does not mention tracks.

## Single track in a competition: agreed direction, implementation draft

Audience: competitors arriving to understand the competition, enrol, submit, and view results. Keep the current visual system, competition name, and `/competitions/:id` URL. Present the only track as the competition's participation experience.

Proposed overview, in reading order:

1. Competition name, organiser, description, and competition window.
2. Participation action: sign in, enrol, or submit, based on the existing authentication, enrolment, and gate checks. Explain closed or unavailable actions using the existing window/gate components.
3. Competition overview, followed by any distinct track overview and entry requirements. Preserve organiser-authored content; do not silently discard track content because its title disappears.
4. Existing participant status, standings links, and extension content.

Replace the Tracks section/card with the track's useful content and actions. Remove the Tracks tab, track picker popover, and “1 track” statistic. Use “Enrol” and “Submit” for actions. Keep track IDs in API calls and extension subjects; presentation does not merge the underlying entities.

Rules: show competition rules followed by track rules on the competition Rules page, with clear section headings if both exist. Preserve both competition and track extension slots in their appropriate subject contexts; do not execute either twice.

Enrolment and submission: select the sole track automatically and omit the selector. Keep requirements, forms, submission windows, consent, and the explicit Enrol/Submit action. A single option never authorises an enrolment or submission by itself. Invalid explicit track IDs must retain their validation rather than silently submitting elsewhere.

Navigation: the track index and the sole track's detail URL should resolve to the competition overview with history replacement, after normal existence/visibility checks. Keep enrolment and submission URLs and track parameters valid. Remove redundant Tracks breadcrumb steps in this mode. A track referenced by an invalid URL remains a 404.

Responsive behaviour: reuse the current overview's main column and side rail, stacking the rail on mobile. Participation actions remain next to their requirements; no new modal or additional screen is needed.

Cardinality comes from the loaded competition's full track list, never filtered search results, enrolment status, or the number of tracks currently open for submissions. Zero tracks retain their unavailable/empty state. Two or more tracks restore the existing browsing and selection flow automatically. Do not infer single-track mode while loading.

Acceptance checks before shipping: signed-out, unenrolled and enrolled visitors; open and closed gates; both sets of rules and extension slots; bookmarked track links; zero/one/two tracks; adding a second track; mobile and keyboard use. This remains a draft, not an implemented track-page change.

One piece is built: the Your competition panel in the overview rail says enrolled or not enrolled yet instead of counting tracks, and its button reads Enrol and opens the enrol page with the track selected.

## Other single-item cases: implemented

- One run on a submission: both submission pages, the competitor's and the organiser's, hide the run picker and its Evaluation history heading. Run again creates a second run, and the picker appears with it. The result panel title and the failed-run label leave out the run number.
- One sign-in method, meaning no password form and one OAuth provider: every Sign in button outside `/sign-in` reads Sign in with {Provider} and starts that provider's flow when clicked. `/sign-in` still works for guards that redirect there, and it names the one provider instead of asking the visitor to choose a method.
- One leaderboard: the tab, the page title and the overview panel say Leaderboard. The page has no Boards count and the overview panel has no All link. The board keeps its own heading and anchor.
- One track in a competition, on the organiser's participant page: the entry date sits in the header instead of a one-row Tracks panel. A participant with no current enrolment still gets the panel and its explanation.
- Track filter chips on the competitor's submission list need at least two tracks among the reader's submissions, since one chip would select the same rows as All.

## Other places to simplify

| Surface                                  | Current behaviour                                                | Proposed single-item handling                                                                                                                          |
| ---------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Enrolment track chooser                  | Already defaults to a track, but renders a selector              | Hide the selector for one track; retain requirements and explicit enrolment. Part of the single-track work.                                            |
| Submission track picker                  | Renders a track select                                           | Resolve the sole track before loading its form and gates; hide the selector. Part of the single-track work.                                            |
| Organiser competition selector           | One-item dropdown also contains View as competitor               | With one competition, show its name and a separate View as competitor link; preserve that useful action. Keep organiser terminology for configuration. |
| Overview stat strip                      | Counts leaderboards even when there is one                       | With one board, drop the count, alongside the “1 track” statistic in the single-track work.                                                            |
| Organiser participant/submission filters | Some already hide track filters when only one exists             | Preserve this behaviour and apply it consistently to any remaining track filters. Do not hide useful row status or record identity.                    |
| Submission outputs                       | Already varies labels based on the number of facts in some lists | Review any remaining output chooser for a direct open/download action when exactly one output is available. Keep filenames and metadata.               |

Do not redirect a one-row submission, enrolment, or participant list: these are changing collections whose list view still provides status, history, and room for the next record. The exception is a list the deployment caps at one row, as one track does for enrolments. Do not collapse one-field forms or automatically invoke actions just because only one is available.
