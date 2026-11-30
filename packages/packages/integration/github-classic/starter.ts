/**
 * What a competitor's repository starts with.
 *
 * `github.starter` names a folder beside the config. When a repository is made
 * for somebody, the folder's contents become its one and only commit, so the
 * competitor clones something they can run and not an empty README.
 *
 * Pushed through GitHub's API and not with git, because the service this runs
 * in has no git to call, and a token on a command line is a token in a process
 * list.
 */
import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { z } from "zod";
import type { ConfigExtensions } from "@open-competition-kit/sdk";

export const github = z.object({
  /**
   * A folder whose contents every new repository starts with. Relative to the
   * config file. Editing it changes what later competitors are given and
   * nothing in a repository that already exists.
   */
  starter: z.string().min(1).optional(),
});

export const config = {
  root: {
    schema: z.object({ github: github.optional() }),
    group: { id: "github", label: "GitHub" },
    shape: [
      {
        id: "github",
        label: "GitHub",
        kind: "object",
        description:
          "`starter` names a folder beside the config whose contents every new competitor repository starts with.",
      },
    ],
  },
} satisfies ConfigExtensions;

export type StarterFile = {
  /** Relative to the repository root, with forward slashes. */
  path: string;
  /** The file's bytes, base64 encoded, which is how the API takes a blob. */
  content: string;
  /** Git's mode for a file: executable or not. */
  mode: "100644" | "100755";
};

/** Where `starter` points, given where the config file is. */
export const starterPath = (starter: string, configFile: string | undefined) =>
  resolve(configFile ? dirname(configFile) : ".", starter);

/**
 * Every file under a folder, as blobs to push.
 *
 * `.git` is left out at any depth: a starter kept as a checkout would otherwise
 * push its own history into every competitor's repository as loose files.
 * Symbolic links are left out too, since one can point anywhere on the machine
 * this runs on.
 */
export const readStarter = async (root: string): Promise<StarterFile[]> => {
  const files: StarterFile[] = [];

  const walk = async (directory: string) => {
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries.toSorted((a, b) => (a.name < b.name ? -1 : 1))) {
      const full = join(directory, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== ".git") await walk(full);
      } else if (entry.isFile()) {
        const executable = ((await stat(full)).mode & 0o111) !== 0;
        files.push({
          path: relative(root, full).split(sep).join("/"),
          content: (await readFile(full)).toString("base64"),
          mode: executable ? "100755" : "100644",
        });
      }
    }
  };

  await walk(root);
  return files;
};

type Commit = { commit?: { message?: string }; parents?: readonly unknown[] };

/**
 * Whether a repository holds nothing but what GitHub put there when it was
 * made. Only then is it safe to replace its history with the starter: one
 * commit of the competitor's own is one too many to overwrite.
 */
export const isUntouched = (commits: readonly Commit[]) =>
  commits.length === 1 &&
  (commits[0]!.parents?.length ?? 0) === 0 &&
  commits[0]!.commit?.message === "Initial commit";

/** The part of the GitHub client this needs, so a test can stand in for it. */
export type Requester = {
  request: (route: string, parameters: Record<string, unknown>) => Promise<{ data: any }>;
};

/** How many blobs are uploaded at once. Enough to be quick, few enough to stay polite. */
const UPLOADS = 8;

/**
 * Make `files` the repository's only commit on `branch`.
 *
 * A commit with no parent, and the branch moved onto it by force, so the
 * README GitHub made the repository with is gone and not merely deleted in a
 * second commit.
 */
export const pushStarter = async (
  client: Requester,
  { owner, repo, branch }: { owner: string; repo: string; branch: string },
  files: readonly StarterFile[],
) => {
  const tree: { path: string; mode: string; type: "blob"; sha: string }[] = [];
  for (let start = 0; start < files.length; start += UPLOADS) {
    const batch = files.slice(start, start + UPLOADS);
    const blobs = await Promise.all(
      batch.map((file) =>
        client.request("POST /repos/{owner}/{repo}/git/blobs", {
          owner,
          repo,
          content: file.content,
          encoding: "base64",
        }),
      ),
    );
    batch.forEach((file, index) =>
      tree.push({ path: file.path, mode: file.mode, type: "blob", sha: blobs[index]!.data.sha }),
    );
  }

  const made = await client.request("POST /repos/{owner}/{repo}/git/trees", { owner, repo, tree });
  const commit = await client.request("POST /repos/{owner}/{repo}/git/commits", {
    owner,
    repo,
    message: "Starter files",
    tree: made.data.sha,
    parents: [],
  });
  await client.request("PATCH /repos/{owner}/{repo}/git/refs/{ref}", {
    owner,
    repo,
    ref: `heads/${branch}`,
    sha: commit.data.sha,
    force: true,
  });
  return commit.data.sha as string;
};
