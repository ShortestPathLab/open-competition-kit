import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hasFiles, isUntouched, pushStarter, starterPath } from "./starter";

describe("starterPath", () => {
  it("reads a relative folder against the config file's directory", () => {
    expect(starterPath("./starter", "/competition/competition.config.yaml")).toBe(
      "/competition/starter",
    );
  });

  it("leaves an absolute folder alone", () => {
    expect(starterPath("/srv/starter", "/competition/config.yaml")).toBe("/srv/starter");
  });
});

describe("isUntouched", () => {
  const initial = { commit: { message: "Initial commit" }, parents: [] };

  it("is a repository holding only the commit it was made with", () => {
    expect(isUntouched([initial])).toBe(true);
  });

  it("is not one the competitor has pushed to", () => {
    expect(isUntouched([{ commit: { message: "my bot" }, parents: [{}] }, initial])).toBe(false);
    expect(isUntouched([{ commit: { message: "Starter files" }, parents: [] }])).toBe(false);
    expect(isUntouched([])).toBe(false);
  });
});

describe("pushStarter", () => {
  let root: string;
  let remote: string;
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "starter-"));
    await mkdir(join(root, "src", "deep"), { recursive: true });
    await mkdir(join(root, ".git"), { recursive: true });
    await mkdir(join(root, "__pycache__"), { recursive: true });
    await writeFile(join(root, "README.md"), "hello\n");
    await writeFile(join(root, "src", "deep", "bot.py"), "pass\n");
    await writeFile(join(root, "run.sh"), "#!/bin/sh\n");
    await chmod(join(root, "run.sh"), 0o755);
    await writeFile(join(root, ".git", "HEAD"), "ref: refs/heads/main\n");
    await writeFile(join(root, ".gitignore"), "__pycache__/\n");
    await writeFile(join(root, "__pycache__", "bot.pyc"), "");

    // A repository as GitHub makes one: a single commit holding a README.
    remote = await mkdtemp(join(tmpdir(), "starter-remote-"));
    const seed = await mkdtemp(join(tmpdir(), "starter-seed-"));
    git(remote, "init", "--quiet", "--bare", "--initial-branch=main");
    git(seed, "init", "--quiet", "--initial-branch=main");
    await writeFile(join(seed, "README.md"), "# made by GitHub\n");
    git(seed, "add", ".");
    git(
      seed,
      "-c",
      "user.name=g",
      "-c",
      "user.email=g@example.com",
      "commit",
      "-qm",
      "Initial commit",
    );
    git(seed, "push", "--quiet", remote, "main");
    await rm(seed, { recursive: true, force: true });
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
    await rm(remote, { recursive: true, force: true });
  });

  it("makes the folder the branch's only commit, by the author it was given", async () => {
    const sha = await pushStarter({
      folder: root,
      url: remote,
      branch: "main",
      author: { name: "organiser", email: "1+organiser@users.noreply.github.com" },
    });

    expect(git(remote, "rev-parse", "main")).toBe(sha);
    expect(git(remote, "log", "--format=%s|%an|%ae|%P", "main")).toBe(
      "Starter files|organiser|1+organiser@users.noreply.github.com|",
    );
  });

  it("pushes every file with its mode, and neither .git nor what .gitignore names", async () => {
    expect(
      git(remote, "ls-tree", "-r", "--format=%(objectmode) %(path)", "main").split("\n"),
    ).toEqual(["100644 .gitignore", "100644 README.md", "100755 run.sh", "100644 src/deep/bot.py"]);
    expect(git(remote, "show", "main:README.md")).toBe("hello");
  });

  it("writes nothing into the folder", async () => {
    expect((await readdir(root)).toSorted()).toEqual(
      [".git", ".gitignore", "README.md", "__pycache__", "run.sh", "src"].toSorted(),
    );
    expect(await readdir(join(root, ".git"))).toEqual(["HEAD"]);
  });

  it("says so when the push fails", async () => {
    await expect(
      pushStarter({
        folder: root,
        url: join(remote, "missing"),
        branch: "main",
        author: { name: "organiser", email: "o@example.com" },
      }),
    ).rejects.toThrow(/git push failed while pushing the starter/);
  });
});

describe("hasFiles", () => {
  it("is false for a folder holding only a .git", async () => {
    const folder = await mkdtemp(join(tmpdir(), "starter-empty-"));
    await mkdir(join(folder, ".git"));
    expect(await hasFiles(folder)).toBe(false);
    await writeFile(join(folder, "a.py"), "");
    expect(await hasFiles(folder)).toBe(true);
    await rm(folder, { recursive: true, force: true });
  });
});
