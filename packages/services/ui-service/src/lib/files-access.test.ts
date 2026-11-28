import { describe, expect, it } from "bun:test";
import { mayReadFile, type FileReader } from "./files.server";

const USER = "open-competition-kit/namespace/user";
const SUBMISSION = "open-competition-kit/namespace/submission";
const JOB = "open-competition-kit/namespace/job";

/**
 * Ann and Bob each have one submission. One solo job is Ann's; one match seats
 * both. A submission is recorded under the competitor's address, and an upload
 * under the account's own id, as the app does.
 */
const read: FileReader = {
  submission: async (id) =>
    ({ "s-ann": { user: "ann@example.com" }, "s-bob": { user: "bob@example.com" } })[id],
  job: async (id) => ({ solo: { submission: "s-ann" }, match: { submission: "" } })[id],
  seats: async (job) => (job === "match" ? [{ submission: "s-ann" }, { submission: "s-bob" }] : []),
};

const may = (owner: string, namespace: string, user: string) =>
  mayReadFile({ owner, namespace }, { account: user, competitor: `${user}@example.com` }, read);

describe("mayReadFile", () => {
  it("lets a competitor read their own upload and nobody else's", async () => {
    expect(await may("ann", USER, "ann")).toBe(true);
    expect(await may("ann", USER, "bob")).toBe(false);
  });

  it("lets a competitor read their own submission's source", async () => {
    expect(await may("s-ann", SUBMISSION, "ann")).toBe(true);
  });

  it("does not let an opponent read it, though they shared a match", async () => {
    // The rule that matters most here. A seat opens the match's files only.
    expect(await may("s-ann", SUBMISSION, "bob")).toBe(false);
  });

  it("lets a competitor read the files of a job that evaluated their submission", async () => {
    expect(await may("solo", JOB, "ann")).toBe(true);
    expect(await may("solo", JOB, "bob")).toBe(false);
  });

  it("lets everybody seated in a match read its files, and nobody else", async () => {
    expect(await may("match", JOB, "ann")).toBe(true);
    expect(await may("match", JOB, "bob")).toBe(true);
    expect(await may("match", JOB, "cat")).toBe(false);
  });

  it("tells the account's id from the competitor's, and uses each where it belongs", async () => {
    // The bug this was written for: a submission is never owned by the account
    // id, so comparing against it refused everybody their own replays.
    const swapped = { account: "ann@example.com", competitor: "ann" };
    expect(await mayReadFile({ owner: "match", namespace: JOB }, swapped, read)).toBe(false);
    expect(await mayReadFile({ owner: "ann", namespace: USER }, swapped, read)).toBe(false);
  });

  it("refuses a file whose owner cannot be found", async () => {
    expect(await may("gone", JOB, "ann")).toBe(false);
    expect(await may("gone", SUBMISSION, "ann")).toBe(false);
  });

  it("refuses a namespace it has not been told about", async () => {
    expect(await may("main", "open-competition-kit/namespace/track", "ann")).toBe(false);
  });
});
