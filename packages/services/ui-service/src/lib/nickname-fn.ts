import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import sdk, { nicknames, unsafe } from "@open-competition-kit/sdk";
import { z } from "zod";
import { ensureAdmin } from "./admin";
import { authMiddleware, getAuthSession } from "./auth-server";
import { resolveId } from "./configure-user";

type Nickname = nicknames.Nickname;

/** What a competitor is shown about their own nickname in one track. */
export type MyNickname = {
  /** False where the competition has no `nicknames:` block. The editor then draws nothing. */
  enabled: boolean;
  enrolled: boolean;
  name: string | null;
  locked: boolean;
};

/** A change that worked, or the sentence saying why it did not. */
export type NicknameOutcome = { ok: true } | { ok: false; reason: string };

/**
 * A refusal is an answer, not a failure: the form shows the sentence beside
 * the field. Anything else is a real error and is thrown as one.
 */
const outcomeOf = async (change: Promise<unknown>): Promise<NicknameOutcome> => {
  try {
    await change;
    return { ok: true };
  } catch (error) {
    if (error instanceof nicknames.NicknameRefused) return { ok: false, reason: error.message };
    throw error;
  }
};

const getMyNickname = createServerFn({ method: "GET" })
  .inputValidator(z.object({ trackId: z.string() }))
  .middleware([authMiddleware])
  .handler(async ({ data, context: { session } }): Promise<MyNickname> => {
    const user = resolveId(session.user);
    const on = await nicknames.settings(data.trackId).catch(() => undefined);
    if (!on) return { enabled: false, enrolled: false, name: null, locked: false };

    const [enrolled, record] = await Promise.all([
      unsafe(sdk.enrolments.isEnrolled(user, data.trackId)),
      nicknames.of(user, data.trackId),
    ]);
    return { enabled: true, enrolled, name: record.name, locked: record.locked };
  });

const chooseMyNickname = createServerFn({ method: "POST" })
  .inputValidator(z.object({ trackId: z.string(), name: z.string().max(200) }))
  .middleware([authMiddleware])
  .handler(({ data, context: { session } }) =>
    outcomeOf(nicknames.choose(resolveId(session.user), data.trackId, data.name)),
  );

export function useMyNickname(trackId: string, sessionUserId?: string) {
  const get = useServerFn(getMyNickname);
  return useQuery({
    queryKey: ["myNickname", sessionUserId, trackId],
    queryFn: sessionUserId ? () => get({ data: { trackId } }) : skipToken,
  });
}

export function useChooseMyNickname(trackId: string) {
  const choose = useServerFn(chooseMyNickname);
  const client = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => choose({ data: { trackId, name } }),
    onSuccess: (outcome) => {
      if (outcome.ok) void client.invalidateQueries({ queryKey: ["myNickname"] });
    },
  });
}

/** One track's nickname as an organiser sees it, history included. */
export type AdminNickname = Nickname & { trackId: string; trackName: string };

/** The tracks of this competition that `user` is in, each with their nickname. */
const getAdminNicknames = createServerFn({ method: "GET" })
  .inputValidator(z.object({ competitionId: z.string(), user: z.string() }))
  .handler(async ({ data }): Promise<AdminNickname[] | null> => {
    await ensureAdmin();
    const competition = await unsafe(sdk.competitions.get(data.competitionId));
    if (!competition.nicknames) return null;

    const enrolments = await unsafe(sdk.enrolments.list({ user: data.user }));
    const entered = new Set(enrolments.map((enrolment) => enrolment.track));
    return Promise.all(
      (competition.tracks ?? [])
        .filter((track) => entered.has(track.id))
        .map(async (track) => ({
          ...(await nicknames.of(data.user, track.id)),
          trackId: track.id,
          trackName: track.name ?? track.id,
        })),
    );
  });

const moderation = z.discriminatedUnion("action", [
  z.object({ action: z.enum(["reset", "lock", "unlock"]) }),
  z.object({ action: z.literal("edit"), name: z.string().max(200) }),
]);

const moderateNickname = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      competitionId: z.string(),
      trackId: z.string(),
      user: z.string(),
      step: moderation,
    }),
  )
  .handler(async ({ data }) => {
    await ensureAdmin();
    const track = await unsafe(sdk.tracks.get(data.trackId));
    if (track.competition !== data.competitionId) {
      throw new Error("That track does not belong to this competition.");
    }
    const session = await getAuthSession();
    const by = session?.user ? resolveId(session.user) : "organiser";
    return outcomeOf(nicknames.moderate(data.user, data.trackId, by, data.step));
  });

export function useAdminNicknames(competitionId: string, user: string) {
  const get = useServerFn(getAdminNicknames);
  return useQuery({
    queryKey: ["adminNicknames", competitionId, user],
    queryFn: () => get({ data: { competitionId, user } }),
  });
}

export function useModerateNickname(competitionId: string, user: string) {
  const moderate = useServerFn(moderateNickname);
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { trackId: string; step: z.infer<typeof moderation> }) =>
      moderate({ data: { competitionId, user, ...input } }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["adminNicknames", competitionId, user] }),
  });
}
