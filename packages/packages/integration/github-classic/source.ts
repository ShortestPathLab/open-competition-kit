import { isFile, kit, reference, unsafe } from "@open-competition-kit/sdk";
import { maxArchiveBytes, octokit } from "./github";
import { selectionOf } from "./refs";

const SUBMISSION = "open-competition-kit/namespace/submission" as const;

/**
 * Store a submission's archive, unless it is already stored.
 *
 * The archive is the submission's and not the job's. It used to be fetched for
 * each job and deleted when the job ended, which was one download per
 * evaluation and, for a submission read from a branch, possibly a different
 * tree each time. Kept on the submission it is fetched once, and every job
 * that evaluates the submission reads the same bytes.
 *
 * A submission that already has a source is left alone whatever it is, which is
 * also how one this package did not create passes through: an entry the
 * organiser supplied has an archive and no GitHub ref, and is never asked for
 * one.
 *
 * Two jobs for the same new submission can both arrive here before either has
 * stored anything. Both download, the second reference written wins, and the
 * first file is left behind unreferenced. That costs one archive of storage in a
 * race that needs two runners to start on one submission in the same second,
 * and locking around a download to prevent it would cost more than it saves.
 */
export async function ensureSource(submissionId: string) {
  const existing = await unsafe(
    kit.submissions.context.get({
      owner: submissionId,
      reference: reference.std.submissionSource,
    }),
  );
  if (isFile(existing)) return;

  const submission = await unsafe(kit.submissions.get(submissionId));
  const selection = await selectionOf(submission);
  if (!selection) {
    throw new Error(
      `Submission ${submissionId} has no GitHub ref and no stored source, so there is ` +
        `nothing to evaluate.`,
    );
  }

  const client = await octokit();
  const { data } = await client.request("GET /repos/{owner}/{repo}/zipball/{ref}", {
    owner: selection.owner,
    repo: selection.repo,
    // The commit when the submission pinned one. A submission made before
    // pinning has only the branch, and is read as it stands today.
    ref: selection.sha ?? selection.ref,
  });
  const archive = Buffer.from(data as ArrayBuffer);
  const limit = await maxArchiveBytes();

  if (archive.byteLength > limit) {
    throw new Error(`Submission archive exceeds ${limit} bytes.`);
  }

  const ref = await unsafe(
    kit.files.write({
      owner: submissionId,
      namespace: SUBMISSION,
      body: archive,
      name: `${selection.repo}-${selection.sha ?? selection.ref}.zip`,
      contentType: "application/zip",
    }),
  );

  await unsafe(
    kit.submissions.context.set({
      owner: submissionId,
      reference: reference.std.submissionSource,
      value: ref,
    }),
  );
}
