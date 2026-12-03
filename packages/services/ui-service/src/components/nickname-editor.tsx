import { ErrorNote } from "@/components/error-note";
import {
  Panel,
  PanelBody,
  PanelDescription,
  PanelFooter,
  PanelHeader,
  PanelTitle,
} from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { useChooseMyNickname, useMyNickname } from "@/lib/nickname-fn";
import { Loader2, Lock } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * A competitor's nickname in one track: what it is, and a field to change it.
 *
 * Draws nothing where the competition has no nicknames or the reader is not in
 * the track, so a page can place it without asking either question.
 */
export function NicknameEditor({
  trackId,
  bare = false,
}: {
  trackId: string;
  /** Without a card of its own, for a caller that puts it inside one. */
  bare?: boolean;
}) {
  const { data: session } = authClient.useSession();
  const { data: mine } = useMyNickname(trackId, session?.user?.id);
  const choose = useChooseMyNickname(trackId);
  const [draft, setDraft] = useState("");

  // The field follows the saved name until somebody types in it.
  useEffect(() => setDraft(mine?.name ?? ""), [mine?.name]);

  if (!mine?.enabled || !mine.enrolled) return null;

  const refused = choose.data && !choose.data.ok ? choose.data.reason : undefined;
  const unchanged = draft.trim() === (mine.name ?? "");

  const description = mine.name
    ? "The leaderboard and other competitors see this name."
    : "Other competitors see you as Anonymous unless you choose a nickname.";

  const lockedNote = (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <Lock className="size-4 shrink-0" aria-hidden />
      {mine.name ? `Your nickname is ${mine.name}. ` : null}
      An organiser has locked it in this track.
    </p>
  );

  const field = (
    <div className="min-w-48 flex-1 space-y-2">
      <Input
        aria-label="Nickname"
        placeholder="Anonymous"
        maxLength={24}
        value={draft}
        aria-invalid={refused ? true : undefined}
        onChange={(event) => {
          setDraft(event.target.value);
          choose.reset();
        }}
      />
      {refused ? <ErrorNote>{refused}</ErrorNote> : null}
      {choose.isError ? <ErrorNote>The nickname was not saved. Try again.</ErrorNote> : null}
    </div>
  );

  const save = (
    <Button type="submit" disabled={unchanged || choose.isPending}>
      {choose.isPending ? <Loader2 className="animate-spin" /> : null}
      {draft.trim() || !mine.name ? "Save" : "Remove"}
    </Button>
  );

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    choose.mutate(draft);
  };

  // As one section of a card that is about more than the nickname, so the
  // button sits beside the field rather than in a footer of its own.
  if (bare) {
    return (
      <div className="space-y-3">
        <div>
          <p className="text-sm font-semibold">Nickname</p>
          <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
        </div>
        {mine.locked ? (
          lockedNote
        ) : (
          <form className="flex flex-wrap items-start gap-2" onSubmit={submit}>
            {field}
            {save}
          </form>
        )}
      </div>
    );
  }

  const header = (
    <PanelHeader className="flex-col items-start gap-1">
      <PanelTitle>Nickname</PanelTitle>
      <PanelDescription>{description}</PanelDescription>
    </PanelHeader>
  );

  if (mine.locked) {
    return (
      <Panel>
        {header}
        <PanelBody>{lockedNote}</PanelBody>
      </Panel>
    );
  }

  return (
    <form onSubmit={submit}>
      <Panel>
        {header}
        <PanelBody>{field}</PanelBody>
        <PanelFooter>{save}</PanelFooter>
      </Panel>
    </form>
  );
}
