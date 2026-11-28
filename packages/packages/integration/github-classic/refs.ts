import { kit, unsafe } from "@open-competition-kit/sdk";
import { GITHUB_WEB } from "./constants";
import { branchesFor, repositoryFor } from "./github";
import { readSelection, writeSelection, type GithubRefSelection } from "./selection";

export type { GithubRefSelection } from "./selection";

export type GithubRefOption = { id: string; label: string; value: string };

export async function listLatestRefsForUser(user: string): Promise<GithubRefOption[]> {
  const { owner, repo } = await repositoryFor(user);
  const branches = await branchesFor(owner, repo);

  return branches.map(({ name }) => ({
    id: name,
    label: name,
    value: JSON.stringify({
      owner,
      repo,
      ref: name,
    } satisfies GithubRefSelection),
  }));
}

/**
 * The ref a submission was taken from, or nothing when it was not taken from one.
 *
 * A submission that predates the integration, came from a track that uploads an
 * archive, or belongs to nobody with a GitHub account has no ref in its body.
 * That is ordinary, so it reads as an absent contribution and not as a failure.
 */
export async function selectionOf(submission: {
  user: string;
  body: string;
}): Promise<GithubRefSelection | undefined> {
  // Asked first, so a body with no ref never costs a lookup of whose it is.
  if (!readSelection(submission.body, "", "")) return undefined;
  const { owner, repo } = await repositoryFor(submission.user);
  return readSelection(submission.body, owner, repo);
}

/**
 * A submission body with the chosen branch pinned to the commit it is on now.
 *
 * Called while the submission is being made, which is the only moment the
 * answer is the one the competitor meant. Left until a job runs, the branch is
 * read whenever the queue gets to it: a push after submitting changes what is
 * evaluated, and a submission that plays many matches over several days plays
 * the later ones as different code.
 *
 * Two refusals, both made here so that they reach the competitor as the reason
 * their submission was not taken, where a job failing later would reach them as
 * a stack trace:
 *
 * - The selection has to name the competitor's own repository. The body comes
 *   from the browser, and without this check a body naming somebody else's
 *   repository would have their work evaluated as this competitor's.
 * - The branch has to exist.
 *
 * A body with no ref is returned as it came. A track that takes an upload is
 * not this package's to pin.
 */
export async function pinBody(user: string, body: string): Promise<string> {
  if (!readSelection(body, "", "")) return body;

  const mine = await repositoryFor(user);
  const selection = readSelection(body, mine.owner, mine.repo)!;

  if (selection.owner !== mine.owner || selection.repo !== mine.repo) {
    throw new Error(
      `This submission names ${selection.owner}/${selection.repo}, which is not your ` +
        `repository. Choose a branch of ${mine.owner}/${mine.repo}.`,
    );
  }

  const branches = await branchesFor(mine.owner, mine.repo);
  const branch = branches.find(({ name }) => name === selection.ref);
  if (!branch) {
    throw new Error(
      `${mine.owner}/${mine.repo} has no branch called ${selection.ref}. It may have ` +
        `been deleted since the form loaded. Reload and choose again.`,
    );
  }

  return writeSelection(body, { ...selection, sha: branch.sha });
}

/** Where to read about a submission's source: the commit when pinned, else the branch. */
export async function refOfSubmission(id: string) {
  const submission = await unsafe(kit.submissions.get(id));
  const selected = await selectionOf(submission).catch(() => undefined);
  if (!selected) return undefined;

  return {
    ...selected,
    url: `${GITHUB_WEB}/${selected.owner}/${selected.repo}/tree/${selected.sha ?? selected.ref}`,
  };
}
