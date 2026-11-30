import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isUntouched, pushStarter, readStarter, starterPath, type Requester } from "./starter";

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

describe("readStarter", () => {
  let root: string;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "starter-"));
    await mkdir(join(root, "src", "deep"), { recursive: true });
    await mkdir(join(root, ".git"), { recursive: true });
    await mkdir(join(root, "src", ".git"), { recursive: true });
    await writeFile(join(root, "README.md"), "hello\n");
    await writeFile(join(root, "src", "deep", "bot.py"), "pass\n");
    await writeFile(join(root, "run.sh"), "#!/bin/sh\n");
    await chmod(join(root, "run.sh"), 0o755);
    await writeFile(join(root, ".git", "HEAD"), "ref: refs/heads/main\n");
    await writeFile(join(root, "src", ".git", "config"), "");
    await writeFile(join(root, ".gitignore"), "__pycache__/\n");
    await symlink("/etc/hostname", join(root, "link"));
  });

  afterAll(() => rm(root, { recursive: true, force: true }));

  it("lists every file by its path from the root, and nothing under .git", async () => {
    const files = await readStarter(root);
    expect(files.map((file) => file.path)).toEqual([
      ".gitignore",
      "README.md",
      "run.sh",
      "src/deep/bot.py",
    ]);
  });

  it("carries the bytes and whether a file is executable", async () => {
    const files = await readStarter(root);
    const named = (path: string) => files.find((file) => file.path === path)!;
    expect(Buffer.from(named("README.md").content, "base64").toString()).toBe("hello\n");
    expect(named("README.md").mode).toBe("100644");
    expect(named("run.sh").mode).toBe("100755");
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
  it("uploads each file, then makes one parentless commit and forces the branch onto it", async () => {
    const calls: { route: string; parameters: Record<string, unknown> }[] = [];
    const client: Requester = {
      request: async (route, parameters) => {
        calls.push({ route, parameters });
        return { data: { sha: `sha-${calls.length}` } };
      },
    };
    const files = [
      { path: "a.py", content: "YQ==", mode: "100644" as const },
      { path: "run.sh", content: "Yg==", mode: "100755" as const },
    ];

    const sha = await pushStarter(client, { owner: "org", repo: "r", branch: "main" }, files);

    expect(
      calls.map((call) => call.route.split(" ")[0] + " " + call.route.split("/").at(-1)),
    ).toEqual(["POST blobs", "POST blobs", "POST trees", "POST commits", "PATCH {ref}"]);
    expect(calls[2]!.parameters.tree).toEqual([
      { path: "a.py", mode: "100644", type: "blob", sha: "sha-1" },
      { path: "run.sh", mode: "100755", type: "blob", sha: "sha-2" },
    ]);
    expect(calls[3]!.parameters).toMatchObject({ parents: [], tree: "sha-3" });
    expect(calls[4]!.parameters).toMatchObject({ ref: "heads/main", sha: "sha-4", force: true });
    expect(sha).toBe("sha-4");
  });
});
