/**
 * Nicknames: what a competitor is called in public, track by track.
 *
 * A competition opts in with a `nicknames:` block. Without it every function
 * here answers with account names, so a caller never has to ask whether the
 * feature is on.
 *
 * A nickname belongs to one person in one track. It is kept on the user, under
 * a reference that names the track, so one read lists a whole track's
 * nicknames and no two competitors write to the same row.
 */
import { kit } from "./kit";
import {
  ANONYMOUS,
  NO_NICKNAME,
  refusal,
  tidy,
  type Nickname,
  type NicknameChange,
} from "./nickname-rules";
import { unsafe } from "./result";

export * from "./nickname-rules";

const NAMESPACE = "open-competition-kit/namespace/user" as const;
const referenceOf = (track: string) => `open-competition-kit/tag/nickname/${track}`;

/** A nickname that was refused. The message is written for the person who chose it. */
export class NicknameRefused extends Error {}

/** The competition's `nicknames:` block for a track, or nothing when it has none. */
export const settings = async (track: string) => {
  const { competition } = await unsafe(kit.tracks.get(track));
  const { nicknames } = await unsafe(kit.competitions.get(competition));
  return nicknames;
};

const read = (value: unknown): Nickname => {
  const stored = (value ?? {}) as Partial<Nickname>;
  return {
    name: typeof stored.name === "string" ? stored.name : null,
    locked: stored.locked === true,
    history: Array.isArray(stored.history) ? stored.history : [],
  };
};

/** Every nickname record in a track, by user. */
export const inTrack = async (track: string) => {
  const rows = await unsafe(
    kit.context.list({ namespace: NAMESPACE, reference: referenceOf(track) }),
  );
  return new Map(rows.map((row) => [row.owner, read(row.value)]));
};

/** One competitor's record in one track. */
export const of = async (user: string, track: string): Promise<Nickname> =>
  read(
    (
      await unsafe(
        kit.context.list({ namespace: NAMESPACE, owner: user, reference: referenceOf(track) }),
      )
    )[0]?.value,
  );

/**
 * What to call people in a track, in public.
 *
 * Returns a function, so a ladder of a hundred rows costs the same three reads
 * as a ladder of one. Somebody who is not enrolled keeps their account name:
 * that is a house bot or another entry the organiser supplied, and has nothing
 * to hide.
 */
export const namer = async (track: string) => {
  const on = await settings(track).catch(() => undefined);
  const accounts = async (user: string) =>
    (await unsafe(kit.users.get(user)).catch(() => undefined))?.name || user;
  if (!on) return accounts;

  const [records, enrolments] = await Promise.all([
    inTrack(track),
    unsafe(kit.enrolments.list({ track })),
  ]);
  const enrolled = new Set(enrolments.map((enrolment) => enrolment.user));

  return async (user: string) =>
    enrolled.has(user) ? (records.get(user)?.name ?? ANONYMOUS) : accounts(user);
};

/** One person's public name in one track. Use `namer` for more than a couple. */
export const publicName = async (user: string, track: string) => (await namer(track))(user);

const write = async (user: string, track: string, record: Nickname, change: NicknameChange) => {
  await unsafe(
    kit.context.set({
      namespace: NAMESPACE,
      owner: user,
      reference: referenceOf(track),
      value: { ...record, history: [...record.history, change] },
    }),
  );
};

const takenBy = (records: Map<string, Nickname>, except: string) =>
  [...records].flatMap(([user, record]) => (user !== except && record.name ? [record.name] : []));

/**
 * A competitor choosing their own nickname. An empty name clears it.
 *
 * Refuses with `NicknameRefused` where the competition has no nicknames, the
 * competitor is not in the track, an organiser has locked them, or the name
 * breaks a rule.
 */
export const choose = async (user: string, track: string, raw: string) => {
  const on = await settings(track);
  if (!on) throw new NicknameRefused("This competition does not use nicknames.");
  if (!(await unsafe(kit.enrolments.isEnrolled(user, track)))) {
    throw new NicknameRefused("Enrol in this track before choosing a nickname.");
  }

  const records = await inTrack(track);
  const current = records.get(user) ?? NO_NICKNAME;
  if (current.locked) {
    throw new NicknameRefused("An organiser has locked your nickname in this track.");
  }

  const name = tidy(raw);
  const at = new Date().toISOString();
  if (!name) {
    if (current.name === null) return current;
    await write(
      user,
      track,
      { ...current, name: null },
      {
        at,
        by: user,
        action: "clear",
        from: current.name,
        to: null,
      },
    );
    return { ...current, name: null };
  }

  const problem = refusal(name, { taken: takenBy(records, user), blocklist: on.blocklist });
  if (problem) throw new NicknameRefused(problem);
  if (current.name === name) return current;

  await write(
    user,
    track,
    { ...current, name },
    {
      at,
      by: user,
      action: "set",
      from: current.name,
      to: name,
    },
  );
  return { ...current, name };
};

export type Moderation = { action: "reset" | "lock" | "unlock" } | { action: "edit"; name: string };

/**
 * An organiser acting on somebody's nickname. The caller checks that `by` is
 * an organiser.
 *
 * `reset` clears the name. `lock` stops the competitor choosing one, and
 * `unlock` lets them again. `edit` sets the name outright, held to the same
 * rules as a competitor's choice except the blocklist.
 */
export const moderate = async (user: string, track: string, by: string, step: Moderation) => {
  const records = await inTrack(track);
  const current = records.get(user) ?? NO_NICKNAME;
  const at = new Date().toISOString();
  const change = (to: string | null): NicknameChange => ({
    at,
    by,
    action: step.action,
    from: current.name,
    to,
  });

  if (step.action === "edit") {
    const name = tidy(step.name);
    const problem = refusal(name, { taken: takenBy(records, user) });
    if (problem) throw new NicknameRefused(problem);
    await write(user, track, { ...current, name }, change(name));
  } else if (step.action === "reset") {
    await write(user, track, { ...current, name: null }, change(null));
  } else {
    await write(user, track, { ...current, locked: step.action === "lock" }, change(current.name));
  }

  return of(user, track);
};
