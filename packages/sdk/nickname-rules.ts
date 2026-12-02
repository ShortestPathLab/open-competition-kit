/**
 * What a nickname may be.
 *
 * Free of imports, so the rules can be tested without a database and shown by
 * a form without the kit behind them.
 */

export const NICKNAME_MIN = 3;
export const NICKNAME_MAX = 24;

/** What a competitor with no nickname is called in public. */
export const ANONYMOUS = "Anonymous";

/** One change to a nickname, kept so a complaint can be checked after the name is gone. */
export type NicknameChange = {
  at: string;
  /** The user who made the change: the competitor, or an organiser. */
  by: string;
  action: "set" | "clear" | "edit" | "reset" | "lock" | "unlock";
  from: string | null;
  to: string | null;
};

export type Nickname = {
  name: string | null;
  /** Set by an organiser. A locked competitor cannot choose a nickname. */
  locked: boolean;
  history: NicknameChange[];
};

export const NO_NICKNAME: Nickname = { name: null, locked: false, history: [] };

/** Outer spaces off, and runs of spaces down to one. */
export const tidy = (name: string) => name.trim().replaceAll(/\s+/g, " ");

/** Two nicknames that differ only by case or spacing are the same nickname. */
export const keyOf = (name: string) => tidy(name).toLowerCase();

/**
 * Why a nickname is refused, or nothing when it is fine.
 *
 * `taken` holds the nicknames other competitors in the track already have. An
 * organiser's edit passes no blocklist: the list is there to stop competitors,
 * and an organiser has already decided.
 */
export const refusal = (
  raw: string,
  { taken = [], blocklist = [] }: { taken?: readonly string[]; blocklist?: readonly string[] } = {},
): string | undefined => {
  const name = tidy(raw);
  if (name.length < NICKNAME_MIN) return `A nickname has at least ${NICKNAME_MIN} characters.`;
  if (name.length > NICKNAME_MAX) return `A nickname has at most ${NICKNAME_MAX} characters.`;
  if (!/^[\p{L}\p{N} ._-]+$/u.test(name)) {
    return "A nickname has only letters, digits, spaces, dots, hyphens and underscores.";
  }
  const key = keyOf(name);
  if (key === ANONYMOUS.toLowerCase()) return `"${ANONYMOUS}" is not available.`;
  if (taken.some((other) => keyOf(other) === key)) return "That nickname is taken in this track.";
  if (blocklist.some((word) => word.trim() && key.includes(word.trim().toLowerCase()))) {
    return "That nickname is not allowed here.";
  }
  return undefined;
};
