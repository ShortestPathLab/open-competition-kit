import { formatWhen } from "@/components/dashboard/parts";
import { ErrorNote } from "@/components/error-note";
import { Panel, PanelBody, PanelFooter, PanelHeader, PanelTitle } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAdminNicknames, useModerateNickname, type AdminNickname } from "@/lib/nickname-fn";
import { Lock, LockOpen, Pencil, RotateCcw } from "lucide-react";
import { useState } from "react";

const ACTIONS = {
  set: "Chose",
  clear: "Removed",
  edit: "Edited by an organiser",
  reset: "Reset by an organiser",
  lock: "Locked",
  unlock: "Unlocked",
} as const;

/** One line of history: what happened, to which name, who did it and when. */
function describe(change: AdminNickname["history"][number]) {
  const names =
    change.action === "lock" || change.action === "unlock"
      ? ""
      : change.to
        ? ` "${change.to}"`
        : change.from
          ? ` "${change.from}"`
          : "";
  return `${ACTIONS[change.action]}${names}`;
}

function TrackNickname({
  competitionId,
  user,
  nickname,
  named,
}: {
  competitionId: string;
  user: string;
  nickname: AdminNickname;
  /** Whether to say which track this is. One track needs no name. */
  named: boolean;
}) {
  const moderate = useModerateNickname(competitionId, user);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const refused = moderate.data && !moderate.data.ok ? moderate.data.reason : undefined;
  const act = (step: Parameters<typeof moderate.mutate>[0]["step"]) =>
    moderate.mutate(
      { trackId: nickname.trackId, step },
      { onSuccess: (outcome) => outcome.ok && setEditing(false) },
    );

  return (
    <div>
      <div className="space-y-3 px-inset py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            {named ? <p className="text-xs text-muted-foreground">{nickname.trackName}</p> : null}
            <p className="flex items-center gap-2 text-sm font-medium">
              {nickname.name ?? <span className="text-muted-foreground">Anonymous</span>}
              {nickname.locked ? (
                <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground">
                  <Lock className="size-3.5" aria-hidden />
                  Locked
                </span>
              ) : null}
            </p>
          </div>
        </div>

        {editing ? (
          <form
            className="flex flex-wrap items-start gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              act({ action: "edit", name: draft });
            }}
          >
            <div className="min-w-48 flex-1 space-y-2">
              <Input
                aria-label="Nickname"
                maxLength={24}
                value={draft}
                aria-invalid={refused ? true : undefined}
                onChange={(event) => setDraft(event.target.value)}
              />
              {refused ? <ErrorNote>{refused}</ErrorNote> : null}
            </div>
            <Button type="submit" disabled={moderate.isPending}>
              Save
            </Button>
          </form>
        ) : null}
        {moderate.isError ? <ErrorNote>The change was not saved. Try again.</ErrorNote> : null}

        {nickname.history.length ? (
          <ol className="space-y-1 border-t border-border pt-3 text-sm text-muted-foreground">
            {[...nickname.history].reverse().map((change, index) => (
              <li key={`${change.at}-${index}`} className="flex flex-wrap justify-between gap-x-4">
                <span>
                  {describe(change)}
                  {change.by === user ? "" : `, by ${change.by}`}
                </span>
                <span className="tabular-nums">{formatWhen(change.at)} UTC</span>
              </li>
            ))}
          </ol>
        ) : null}
      </div>
      <PanelFooter>
        <Button
          variant="outline"
          onClick={() => {
            setDraft(nickname.name ?? "");
            setEditing((open) => !open);
            moderate.reset();
          }}
        >
          <Pencil />
          Edit
        </Button>
        <Button
          variant="outline"
          disabled={nickname.name === null || moderate.isPending}
          onClick={() => act({ action: "reset" })}
        >
          <RotateCcw />
          Reset
        </Button>
        <Button
          variant="outline"
          disabled={moderate.isPending}
          onClick={() => act({ action: nickname.locked ? "unlock" : "lock" })}
        >
          {nickname.locked ? <LockOpen /> : <Lock />}
          {nickname.locked ? "Unlock" : "Lock"}
        </Button>
      </PanelFooter>
    </div>
  );
}

/**
 * A competitor's nicknames, for an organiser: each track's name, its history,
 * and the controls to edit, reset and lock it.
 *
 * Draws nothing where the competition has no nicknames.
 */
export function NicknameModeration({
  competitionId,
  user,
}: {
  competitionId: string;
  user: string;
}) {
  const { data: nicknames } = useAdminNicknames(competitionId, user);
  if (!nicknames) return null;

  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>Nickname</PanelTitle>
        <span className="text-xs text-muted-foreground">
          Reset removes it. Lock stops them choosing one.
        </span>
      </PanelHeader>
      {nicknames.length ? (
        <div className="divide-y divide-border">
          {nicknames.map((nickname) => (
            <TrackNickname
              key={nickname.trackId}
              competitionId={competitionId}
              user={user}
              nickname={nickname}
              named={nicknames.length > 1}
            />
          ))}
        </div>
      ) : (
        <PanelBody className="text-sm text-muted-foreground">
          This person is not in a track, so they have no nickname.
        </PanelBody>
      )}
    </Panel>
  );
}
