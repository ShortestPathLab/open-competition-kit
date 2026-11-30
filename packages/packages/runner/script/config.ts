/**
 * The `runner:` block, as this package reads it.
 *
 * Everything a competition needs to be evaluated by a program instead of by a
 * package: the recipe for the image, the program itself, which files a
 * submission may supply, and whatever the program wants to be told.
 *
 * Core declares nothing on a runner node except `with:`, so every key below
 * belongs to this package. Another runner package installed alongside this one
 * declares its own keys, and both sets validate. Which package actually runs a
 * job is decided by `with:` order, not by which keys a config sets.
 */
import type { ConfigExtensions } from "@open-competition-kit/sdk";
import { z } from "zod";

/**
 * The config with `with:` taken back out of it.
 *
 * `propagateExtendable` stamps the installed package list onto every object it
 * walks on its way down, so by the time a runner block is read back at runtime
 * there is a `with` inside `include`, inside `params`, inside `limits` and
 * inside `build.args`. Harmless where a package ignores it and not harmless
 * here: it would be a file called `with` copied into every container, a
 * parameter no program asked for, and a `--build-arg` that changes the image's
 * name.
 *
 * Boot-time validation never sees this, since it runs before the walk. Only the
 * runtime read does, which is exactly the kind of difference that gets found in
 * production. Stripping unconditionally means one code path rather than two.
 *
 * Copies rather than deletes: the config object is shared and cached, and a
 * package that edits it edits it for everybody.
 */
const prune = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(prune);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== "with")
      .map(([key, entry]) => [key, prune(entry)]),
  );
};

/**
 * A recipe for the evaluation image.
 *
 * The Dockerfile is inlined rather than named by path, so that the competition
 * config carries everything needed to build it and nothing has to be mounted
 * into the runner. `${{ text("./evaluate.dockerfile") }}` is how it gets there.
 *
 * `context` is the exception, and is a path on the machine running the build: a
 * recipe that copies a dataset in needs the dataset to exist somewhere, and no
 * amount of inlining changes that.
 */
const artifactPath = z
  .string()
  .regex(/^\//, "an artifact path has to be absolute, e.g. /tmp/replay");

export const build = z.object({
  dockerfile: z.string().min(1),
  context: z.string().optional(),
  args: z.record(z.string(), z.string()).optional(),
});

export const limits = z.object({
  memoryMb: z.number().positive().optional(),
  cpus: z.number().positive().optional(),
  pids: z.int().positive().optional(),
  /**
   * Whether the program may reach the network.
   *
   * Off by default and worth leaving off. A program that can fetch is a program
   * a submission can use to fetch, since the two share a container while a case
   * is being evaluated.
   */
  network: z.boolean().optional(),
});

const shape = z
  .object({
    /**
     * The image every phase runs in.
     *
     * Either a tag the host already has, or the one `build` produces. When both
     * are given, `build` wins and this is ignored: an organiser who wrote a
     * recipe meant the recipe.
     *
     * Optional, and the machine decides what its absence means. `machine-docker`
     * has nothing to start without one and refuses; the local machine in
     * `standard` has nowhere to put one and runs the command on the host. So a
     * runner with no image: is the smallest evaluation that works, and gets a
     * container the day a machine that starts containers is installed.
     */
    image: z.string().min(1).optional(),
    build: build.optional(),
    /**
     * What to run, once per phase.
     *
     * The whole of how a program is started, and the reason this package knows
     * no language: it runs a command and the command reads a file. A Python
     * script, a Go binary and a shell script are the same thing from here.
     *
     * Run from the work directory, so `["python3", "evaluate.py"]` finds the
     * file `include:` placed under that name.
     */
    command: z.array(z.string().min(1)).min(1).optional(),
    /**
     * The files the command needs, keyed by the relative path they land at.
     *
     * Where the evaluation program itself goes, along with anything it reads.
     * There is no separate key for the program because there is nothing special
     * about it any more: nothing loads it, nothing imports it, and only the
     * command decides which of these files is the one that runs.
     *
     * Opaque. This package copies bytes and never looks inside them, which is
     * the point: a competition's list of instances, its reference solutions and
     * its scoring tables are the program's business, and a `cases:` key here
     * would be this package inventing a vocabulary for something it does not
     * understand.
     *
     * Readable by a submission during `evaluate`, since that phase shares a
     * container with it. Anything that must stay secret does not belong here.
     */
    include: z.record(z.string(), z.string()).optional(),
    /**
     * Whatever the program wants to be told, passed to every phase untouched.
     *
     * Where `FIT5047_QUESTIONS` and its kind belong. An environment variable set
     * in a compose file is a competition rule living outside the competition
     * config, where it is not versioned with the thing it governs and not
     * visible to anybody reading it.
     */
    params: z.record(z.string(), z.unknown()).optional(),
    /**
     * Paths a submission may supply, as literals or globs.
     *
     * Absent means the whole archive, which is right when the submission *is*
     * the answer and wrong when it overlays a harness. In the second case this
     * is the only thing standing between a competitor and an edited marking
     * script, so write it.
     */
    submission: z.object({ allow: z.array(z.string()).optional() }).optional(),
    /**
     * Files to keep from each `evaluate` run, as absolute paths inside it.
     *
     * A replay, most often. A run is thrown away when it ends, so anything the
     * program wrote is gone unless it is named here. Each path that exists
     * afterwards is stored as a file belonging to the job. One that does not
     * exist is skipped without complaint, since a case that crashed has no
     * replay and has already been reported.
     *
     * Write them somewhere any user may write, `/tmp` for one. The work
     * directory belongs to whoever runs the runner service, and an image with a
     * user of its own cannot write there.
     */
    artifacts: z
      .union([
        z.array(artifactPath),
        z.object({
          paths: z.array(artifactPath),
          /**
           * Days to keep each file before its bytes are deleted. Absent means
           * for good. The record that the file existed stays either way.
           */
          keepDays: z.number().positive().optional(),
        }),
      ])
      // One shape inside the package, whichever the organiser wrote. The long
      // form is also accepted on the way back in, which it has to be: core
      // parses this block again each time it reads it.
      .transform((value) => (Array.isArray(value) ? { paths: value } : value))
      .optional(),
    /**
     * Run each entry in a container of its own, apart from the program.
     *
     * Without this, an entry's files are put in the program's container and
     * the program runs them, so entries in a match can read each other and the
     * program. With it, the program's container holds no entry at all. Each
     * entry gets a container that runs `command`, with that entry's files at
     * `/ock/submission` and nothing of anybody else's. The two talk through a
     * folder they share: `/ock/room` to the entry, and the `room` the request
     * names to the program.
     *
     * An ordinary evaluation gets one such container, and a match one per
     * seat.
     */
    seats: z
      .object({
        /** What each entry's container runs, from the work directory. */
        command: z.array(z.string().min(1)).min(1),
        /** Files each entry's container needs, such as a launcher. Not the program's own. */
        include: z.record(z.string(), z.string()).optional(),
        /** Limits for each entry's container. The runner's own `limits` are the program's. */
        limits: limits.optional(),
      })
      .optional(),
    /** Wall-clock limit for one phase, not for the whole evaluation. */
    timeoutMs: z.number().positive().optional(),
    limits: limits.optional(),
  })
  // An image with no command has nothing to run, which is a half-written runner
  // and worth finding out about at boot rather than when the first submission
  // arrives.
  //
  // The other way round is not an error any more. A command with no image runs
  // wherever the installed machine puts it, which for the local machine in
  // `standard` is a child process of the runner service. That is the whole of
  // what an organiser needs for a first evaluation, and refusing it here would
  // mean the smallest working config was one that needed a Docker socket.
  .refine((c) => !(c.image || c.build) || c.command, {
    message: "an image with no command: has nothing to run",
    path: ["command"],
  })
  // The command runs from the work directory, and `include:` is the only thing
  // that puts anything there. A command with nothing to run is nearly always a
  // program somebody meant to include and did not.
  .refine((c) => !c.command || Object.keys(c.include ?? {}).length > 0, {
    message:
      "there is nothing for this command to run. The evaluation program goes in " +
      'include:, e.g. `include: { evaluate.py: ${{ text("./evaluate.py") }} }`',
    path: ["include"],
  });

export const script = z.preprocess(prune, shape);

export type ScriptRunner = z.infer<typeof shape>;

export const config = {
  runner: {
    // The pruning wrapper, not the bare shape. Boot-time validation does not
    // need it, since it runs before the propagation walk, but a package that
    // declares two schemas for the same fields is a package with two ideas about
    // what is valid, and one of them will drift.
    schema: script,
    group: { id: "script", label: "Evaluation program" },
    shape: [
      {
        id: "command",
        label: "Command",
        kind: "object",
        description:
          "What to run, once per phase, from the work directory. It reads the request file the kit writes and writes the reply file the kit reads back. Any language: the protocol is two JSON files.",
      },
      {
        id: "image",
        label: "Image",
        kind: "text",
        description:
          "The image every phase runs in. Ignored when a build recipe is given. Leave it out and the command runs wherever the installed machine puts it, which without a machine package is a child process of the runner service.",
      },
      {
        id: "build",
        label: "Image recipe",
        kind: "object",
        description:
          "A Dockerfile to build the evaluation image from, with optional build arguments. Built when the runner service starts, and named after its contents so an edited recipe rebuilds.",
      },
      {
        id: "include",
        label: "Files",
        kind: "object",
        description:
          "The evaluation program and anything it reads, keyed by the relative path each lands at. Copied without being read. Visible to a submission while a case is being evaluated.",
      },
      {
        id: "params",
        label: "Parameters",
        kind: "object",
        description:
          "Passed to every phase of the program untouched. Where competition settings belong, rather than in environment variables outside the config.",
      },
      {
        id: "submission",
        label: "Permitted files",
        kind: "object",
        description:
          "Paths a submission may supply, as literals or globs. Everything else in the archive is discarded. Absent means take all of it.",
      },
      {
        id: "artifacts",
        label: "Files to keep",
        kind: "object",
        description:
          "Absolute paths to take out of each evaluation run and keep with the job, such as a replay. A path that does not exist afterwards is skipped. Write `{ paths, keepDays }` to have the files deleted after that many days.",
      },
      {
        id: "seats",
        label: "Entries apart",
        kind: "object",
        description:
          "Run each entry in a container of its own. `command` is what that container runs, `include` holds any files it needs, and `limits` caps each one. The program's container then holds no entry.",
      },
      {
        id: "timeoutMs",
        label: "Phase limit",
        kind: "number",
        description:
          "Wall-clock limit for one phase. A hundred cases each get this much, so it bounds a single case rather than the evaluation.",
      },
      {
        id: "limits",
        label: "Resource limits",
        kind: "object",
        description:
          "Memory, CPU and process caps for one phase, plus whether it may reach the network. Held to the machine ceiling on top of this, and applied only as far as the installed machine can apply them.",
      },
    ],
  },
} satisfies ConfigExtensions;
