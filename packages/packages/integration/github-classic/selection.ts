/**
 * The ref a competitor chose, as it is stored in a submission's body.
 *
 * Kept apart from `refs.ts` because nothing here talks to GitHub or to the kit:
 * it reads a string and writes a string. That is what lets the part with a
 * history, three body shapes deep, be tested without either.
 */
import { z } from "zod";
import { GITHUB_REF_FIELD_KEY } from "./constants";

export const githubRefSelection = z.object({
  owner: z.string(),
  repo: z.string(),
  ref: z.string(),
  /**
   * The commit `ref` pointed at when the submission was made.
   *
   * A branch moves and a submission should not. With this, every job that
   * evaluates the submission reads the same tree, whether it runs a second
   * after submitting or a week later against an opponent who had not entered
   * yet. Absent on submissions made before it was recorded, which go on being
   * read from the branch.
   */
  sha: z.string().optional(),
});

export type GithubRefSelection = z.infer<typeof githubRefSelection>;

const selectedRefValue = z.union([z.string(), z.object({ [GITHUB_REF_FIELD_KEY]: z.string() })]);

/** Every shape a submission body has used to carry the chosen ref. */
const selectedRefBody = z
  .union([
    z.string(),
    z.object({ [GITHUB_REF_FIELD_KEY]: z.string() }),
    z.object({ value: selectedRefValue }),
  ])
  .transform((body) => {
    if (typeof body === "string") return body;
    if (GITHUB_REF_FIELD_KEY in body) return body[GITHUB_REF_FIELD_KEY];
    return typeof body.value === "string" ? body.value : body.value[GITHUB_REF_FIELD_KEY];
  });

/** The stored ref, exactly as it was written, or nothing when the body has none. */
const rawRef = (body: string): string | undefined => {
  try {
    const selected = selectedRefBody.safeParse(JSON.parse(body));
    return selected.success ? selected.data : undefined;
  } catch {
    return undefined;
  }
};

/**
 * The selection in a body, or nothing when the body does not carry one.
 *
 * The stored value is usually the selection as JSON. A bare branch name is the
 * oldest form, and is read against the repository the caller says the
 * submission came from.
 */
export const readSelection = (
  body: string,
  owner: string,
  repo: string,
): GithubRefSelection | undefined => {
  const raw = rawRef(body);
  if (raw === undefined) return undefined;

  try {
    const parsed = githubRefSelection.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
  } catch {}

  return { owner, repo, ref: raw };
};

/**
 * The same body with its selection replaced.
 *
 * Written back in whichever shape it was found in, so that pinning a commit
 * changes one value and nothing else: every other answer on the form stays
 * where the form put it, and anything that reads the body by an older shape
 * still finds what it expects.
 *
 * A body with no selection is returned untouched, since there is nowhere in it
 * that a selection belongs.
 */
export const writeSelection = (body: string, selection: GithubRefSelection): string => {
  if (rawRef(body) === undefined) return body;

  const parsed = JSON.parse(body) as
    | string
    | { [GITHUB_REF_FIELD_KEY]?: string; value?: string | { [GITHUB_REF_FIELD_KEY]: string } };
  const next = JSON.stringify(selection);

  if (typeof parsed === "string") return JSON.stringify(next);
  if (GITHUB_REF_FIELD_KEY in parsed) {
    return JSON.stringify({ ...parsed, [GITHUB_REF_FIELD_KEY]: next });
  }
  if (typeof parsed.value === "string") return JSON.stringify({ ...parsed, value: next });
  return JSON.stringify({ ...parsed, value: { ...parsed.value, [GITHUB_REF_FIELD_KEY]: next } });
};
