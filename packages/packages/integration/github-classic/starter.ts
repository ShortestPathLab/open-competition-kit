/**
 * What a competitor's repository starts with.
 *
 * `github.starter` names a folder beside the config. When a repository is made
 * for somebody, the folder's contents become its one and only commit, so the
 * competitor clones something they can run and not an empty README.
 *
 * Pushed with git, in one push. It used to go through GitHub's API a file at a
 * time, and GitHub's secondary rate limit stops that after a few hundred
 * files, which left a real starter's repository empty. The service therefore
 * needs `git` on its path.
 */
import { execFile } from "node:child_process";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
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

/** Where `starter` points, given where the config file is. */
export const starterPath = (starter: string, configFile: string | undefined) =>
  resolve(configFile ? dirname(configFile) : ".", starter);

/** Whether the folder has anything in it to push. */
export const hasFiles = async (folder: string) =>
  (await readdir(folder)).some((name) => name !== ".git");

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

const run = promisify(execFile);

/** Who the starter commit is by. */
export type Author = { name: string; email: string };

/**
 * Make the folder's contents the repository's only commit on `branch`.
 *
 * A commit with no parent, and the branch moved onto it by force, so the
 * README GitHub made the repository with is gone and not merely deleted in a
 * second commit.
 *
 * The commit is built in a temporary git directory with the folder as its work
 * tree, so nothing is copied and nothing is written into the folder. A `.git`
 * of the folder's own is not pushed, and the folder's `.gitignore` applies: a
 * virtual environment somebody left in the starter stays out of every
 * competitor's repository.
 *
 * The token reaches git through its environment and never its arguments, so it
 * does not show in a process list.
 */
export const pushStarter = async ({
  folder,
  url,
  branch,
  token,
  author,
}: {
  folder: string;
  /** Where to push: an `https://` remote, or a path for a test. */
  url: string;
  branch: string;
  /** Sent as the password for `url`. Left out for a remote that needs none. */
  token?: string;
  author: Author;
}) => {
  const gitDir = await mkdtemp(join(tmpdir(), "ock-starter-"));
  const env: Record<string, string> = {
    PATH: process.env.PATH ?? "",
    GIT_DIR: gitDir,
    GIT_WORK_TREE: folder,
    GIT_AUTHOR_NAME: author.name,
    GIT_AUTHOR_EMAIL: author.email,
    GIT_COMMITTER_NAME: author.name,
    GIT_COMMITTER_EMAIL: author.email,
    // Whatever git is configured with on this machine is none of this push's
    // business, and a prompt would wait for somebody who is not there.
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
  };
  if (token) {
    const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
    env.GIT_CONFIG_COUNT = "1";
    env.GIT_CONFIG_KEY_0 = "http.extraheader";
    env.GIT_CONFIG_VALUE_0 = `Authorization: Basic ${basic}`;
  }

  const git = async (...args: string[]) => {
    try {
      return (await run("git", args, { cwd: folder, env, maxBuffer: 16 * 1024 * 1024 })).stdout;
    } catch (error) {
      const failure = error as { code?: unknown; stderr?: string };
      if (failure.code === "ENOENT") {
        throw new Error("git is not installed, and the GitHub starter is pushed with it.");
      }
      const said = (failure.stderr ?? String(error)).trim().split("\n").slice(-3).join(" ");
      throw new Error(`git ${args[0]} failed while pushing the starter: ${said}`);
    }
  };

  try {
    await git("init", "--quiet", `--initial-branch=${branch}`);
    await git("add", "--all", ".");
    await git("commit", "--quiet", "--message", "Starter files");
    await git("push", "--quiet", "--force", url, `HEAD:refs/heads/${branch}`);
    return (await git("rev-parse", "HEAD")).trim();
  } finally {
    await rm(gitDir, { recursive: true, force: true });
  }
};
