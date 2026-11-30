import sdk, {
  context,
  files as store,
  jobs,
  JobStatus,
  machine,
  outputs,
  reference,
  source,
  unsafe,
  type FileRef,
  type Package,
} from "@open-competition-kit/sdk";
import { buildOf } from "./build";
import { config, script, type ScriptRunner } from "./config";
import {
  PROTOCOL,
  REPLY,
  REQUEST,
  ROOM,
  ROOMS,
  SEATS,
  SUBMISSION,
  WORK,
  type Phase,
  type Reply,
  type Request,
  type SeatExit,
} from "./protocol";
import { createSweepClock, expire, expiryOf, type Artifact } from "./retention";
import { nextAttempt, RETRIES, RETRY_LIMIT, RetryRequested } from "./retry";
import { ONE_UNNAMED_CASE, row, seatRows, sumOf, sumPerSeat, type Scalar } from "./row";

/**
 * Evaluating a competition with a program instead of a package.
 *
 * The organiser writes a program and a command that runs it. This package runs
 * that command three times, each as a run of its own: once to plan, once per
 * case, and once to reduce the results into the row a leaderboard reads. Each
 * run finds a JSON request at a fixed path and leaves a JSON reply at the path
 * that request names.
 *
 * Where those runs happen is the machine's business rather than this package's.
 * With `machine-docker` installed each one is a container. With no machine
 * package installed each one is a child process of the runner service, and the
 * paragraph below about blast radius describes only the first of those.
 *
 * ## Why there is no shim
 *
 * Because two files is already the smallest interface, and anything friendlier
 * has to be written once per language. A shim that loads a module and maps named
 * arguments onto parameters is worth maybe fifteen lines to the organiser, and
 * costs a per-language adapter that has to be kept in step with the protocol,
 * shipped, versioned, and matched to whatever a competition's image happens to
 * have installed. Reading a file is something every language already does.
 *
 * What that buys: this package contains no language, no interpreter name and no
 * extension. A Python script, a Go binary, a shell script and a language nobody
 * has heard of are the same thing from here.
 *
 * ## Why a run per case rather than one for the whole evaluation
 *
 * Because the alternative gives one submission the run of its own evaluation.
 * Case three exhausting its memory would take cases four through forty with it,
 * a wedged interpreter would strand the lot, and the wall-clock limit would have
 * to be generous enough for the entire suite, which makes it barely a limit.
 * Fanning out costs a start per case and buys a blast radius of one.
 *
 * The plan and reduce runs have no submission anywhere near them, which keeps
 * the scoring step out of reach of the code being scored. A program that
 * measures when it evaluates and marks when it reduces never puts its benchmarks
 * where a submission could read them.
 *
 * ## What this package does not know
 *
 * What a case is. The plan phase answers with a list and each element comes back
 * untouched, so a competition's instances, seeds or datasets are its own
 * business and can be described however the organiser likes. Files listed in
 * `include:` are copied in and never parsed, which is how a `cases.yaml` in the
 * project reaches the program without this package having heard of it.
 */

const LOGS = "open-competition-kit/tag/logs";

/** Keep the log to something a page can render and a row can hold. */
const LOG_LINES = 512;

/**
 * The settings for one competition's runner, or nothing when it configured
 * none.
 *
 * A competition with no `command:` is not this package's to run, and saying so
 * by returning nothing is what lets the hook fall through to whatever else is
 * installed. Core validated this block at boot against the same schema, so a
 * failure here means the config changed underneath a running process.
 */
const settings = async (competition: string): Promise<ScriptRunner | undefined> => {
  const c = await unsafe(sdk.competitions.get(competition));
  const read = script.safeParse(c.runner ?? {});
  if (!read.success) {
    throw new Error(
      `The runner: block on ${competition} is not one this package can read: ` +
        read.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
    );
  }
  return read.data.command ? read.data : undefined;
};

/**
 * The image to evaluate in, built when the config describes one.
 *
 * `machine.build` is idempotent and cheap once the image exists, so this is safe
 * per job as well as at startup, and it has to be both: an organiser who edits a
 * recipe should get the new image on the next submission rather than the next
 * restart, and a host whose images were pruned should recover on its own.
 *
 * Nothing is a valid answer. A runner with neither an image: nor a build: is one
 * whose command runs wherever the machine puts it, which is what the local
 * machine does and the only way to evaluate anything without a Docker socket.
 * Whether that is a mistake depends on the machine, so the machine is what says
 * so: this package cannot tell a missing image from one that was never needed.
 */
const image = async (runner: ScriptRunner): Promise<string | undefined> => {
  if (runner.build) {
    const built = await unsafe(machine.build(buildOf(runner.build)));
    return built.image;
  }
  return runner.image;
};

/** Everything the command needs on disk, at the paths the request names. */
const payload = (runner: ScriptRunner, request: Request) => {
  const files: Record<string, Uint8Array | string> = {
    [REQUEST]: JSON.stringify(request),
  };
  for (const [path, body] of Object.entries(runner.include ?? {})) {
    files[`${WORK}/${path.replace(/^\/+/, "")}`] = body;
  }
  return files;
};

/** What goes into an `evaluate` run besides the program: who is in it, and their files. */
type Entrants = {
  /** How the request describes them: `submission` for one, `seats` for a match. */
  described: Pick<Request, "submission" | "seats">;
  /** Their files, keyed by the absolute path each lands at. */
  files: Record<string, Uint8Array>;
  /** With `seats:` configured, a container per entry, in position order. */
  apart?: {
    position: number;
    files: Record<string, Uint8Array | string>;
  }[];
};

const under = (root: string, path: string) => `${root}/${path.replace(/^\/+/, "")}`;

/** One submission, laid out where an ordinary evaluation expects it. */
const solo = (files: Readonly<Record<string, Uint8Array>>): Entrants => ({
  // The paths go into the request as well as onto the disk, so a program is
  // handed a list rather than a directory to go walking. A walk would find
  // whatever else happened to be under that path, and would have to be written
  // again in every language anybody evaluates in.
  described: { submission: { root: SUBMISSION, files: Object.keys(files) } },
  files: Object.fromEntries(
    Object.entries(files).map(([path, body]) => [under(SUBMISSION, path), body]),
  ),
});

/** Every seat of a match, each in a directory of its own. */
const seated = (
  seats: readonly { position: number; files: Readonly<Record<string, Uint8Array>> }[],
): Entrants => ({
  described: {
    seats: seats.map(({ position, files }) => ({
      position,
      root: `${SEATS}/${position}`,
      files: Object.keys(files),
    })),
  },
  files: Object.fromEntries(
    seats.flatMap(({ position, files }) =>
      Object.entries(files).map(([path, body]) => [under(`${SEATS}/${position}`, path), body]),
    ),
  ),
});

/**
 * Every entry in a container of its own, and none of them in the program's.
 *
 * The request names a folder per entry where it would have named a directory
 * of files. The files still exist, in the entry's own container, laid out the
 * way an ordinary submission is, so one launcher serves a match and a check
 * alike.
 */
const apart = (
  runner: ScriptRunner,
  seats: readonly { position: number; files: Readonly<Record<string, Uint8Array>> }[],
  match: boolean,
): Entrants => {
  const described = seats.map(({ position, files }) => ({
    position,
    room: `${ROOMS}/${position}`,
    files: Object.keys(files),
  }));
  const extra = Object.fromEntries(
    Object.entries(runner.seats?.include ?? {}).map(([path, body]) => [under(WORK, path), body]),
  );
  return {
    described: match
      ? { seats: described }
      : { submission: { room: described[0]!.room, files: described[0]!.files } },
    files: {},
    apart: seats.map(({ position, files }) => ({
      position,
      files: {
        ...extra,
        ...Object.fromEntries(
          Object.entries(files).map(([path, body]) => [under(SUBMISSION, path), body]),
        ),
      },
    })),
  };
};

/**
 * Run one phase and read the reply back out.
 *
 * Both streams are the log and the answer arrives as a file, so a program is
 * free to print whatever its harness printed without any of it being mistaken
 * for a result. No reply file means the program never got to write one, which is
 * the case worth naming: a wall-clock kill, an OOM kill and a machine whose
 * interpreter is not there all look like this from here.
 */
const invoke = async (
  runner: ScriptRunner,
  built: string | undefined,
  // Without `reply`, which is filled in below: a caller should not have to
  // repeat a path the protocol already fixes.
  request: Omit<Request, "reply">,
  entrants?: Entrants,
): Promise<{
  value: unknown;
  log: string;
  kept: Record<string, Uint8Array>;
  exits?: SeatExit[];
}> => {
  const described: Request = { ...request, reply: REPLY, ...entrants?.described };

  const files = { ...payload(runner, described), ...entrants?.files };

  // Artifacts are asked for only when there are entrants, which is to say on
  // `evaluate`. The other two phases run nothing that could have made one.
  const wanted = entrants ? (runner.artifacts?.paths ?? []) : [];

  const result = await unsafe(
    machine.run({
      image: built,
      command: runner.command ?? [],
      files,
      cwd: WORK,
      collect: [REPLY, ...wanted],
      timeoutMs: runner.timeoutMs,
      limits: runner.limits,
      ...(entrants?.apart
        ? {
            companions: entrants.apart.map(({ position, files: own }) => ({
              command: runner.seats!.command,
              files: own,
              cwd: WORK,
              env: { OCK_SEAT: String(position), OCK_ROOM: ROOM },
              limits: runner.seats!.limits,
              shared: { main: `${ROOMS}/${position}`, companion: ROOM },
            })),
          }
        : {}),
    }),
  );

  const exits = entrants?.apart?.map(({ position }, index) => ({
    position,
    code: result.companions?.[index]?.code ?? -1,
    outOfMemory: result.companions?.[index]?.outOfMemory ?? false,
  }));

  // An entry's own output, after the program's and marked with its seat. In a
  // match this is every seat's, which is why a match's log is the organiser's.
  const seatLogs = (result.companions ?? []).flatMap((companion, index) => {
    const position = entrants?.apart?.[index]?.position ?? index;
    const text = [companion.stdout, companion.stderr].filter(Boolean).join("\n").trim();
    const lines = text ? text.split("\n").map((line) => `[seat ${position}] ${line}`) : [];
    if (companion.outOfMemory)
      lines.push(`[seat ${position}] stopped for going over its memory limit`);
    return lines;
  });

  const log = [result.stdout, result.stderr, ...seatLogs].filter(Boolean).join("\n").trim();
  const where = `${request.phase}${request.case === undefined ? "" : " of a case"}`;

  const kept: Record<string, Uint8Array> = {};
  for (const path of wanted) {
    const body = result.files[path];
    if (body?.length) kept[path] = body;
  }

  const written = result.files[REPLY];
  if (!written?.length) {
    // The common failure now that no shim catches anything: a program that threw
    // never reached its own write. Its output is in the log, and the log is the
    // traceback, so the message points there rather than trying to guess.
    throw new Error(
      result.timedOut
        ? `The ${where} phase ran out of time after ${runner.timeoutMs ?? "the default"}ms.`
        : `The ${where} phase exited with ${result.code} and left no reply at ` +
            `${REPLY}. A program that fails before it writes one looks like this, ` +
            `and so does a machine with no ${runner.command?.[0] ?? "command"} on ` +
            `it. Its output was:\n${log}`,
    );
  }

  let reply: Reply;
  try {
    reply = JSON.parse(new TextDecoder().decode(written)) as Reply;
  } catch {
    throw new Error(
      `The ${where} phase did not write JSON to ${REPLY}. It wrote:\n` +
        new TextDecoder().decode(written.slice(0, 2000)),
    );
  }

  if (!reply.ok) {
    const message = `The ${where} phase raised:\n${reply.error}`;
    throw reply.retry ? new RetryRequested(message) : new Error(message);
  }

  return { value: reply.value, log, kept, exits };
};

/** Append to the job's log, keeping the tail. */
const record = async (job: string, lines: readonly string[]) => {
  const wanted = lines.filter(Boolean);
  if (!wanted.length) return;
  const previous = await unsafe(outputs.get({ reference: LOGS, owner: job }));
  const next = (Array.isArray(previous) ? [...previous, ...wanted] : wanted).slice(-LOG_LINES);
  await unsafe(outputs.set({ reference: LOGS, owner: job, value: next }));
};

/**
 * The competition a job belongs to.
 *
 * Asked of the kit, which reads it off the job. Walking from the job to its
 * submission to the track is how this used to be done, and a match has no
 * submission to walk through.
 */
const competitionOf = async (job: string) => (await unsafe(jobs.competitionOf(job))).id;

/**
 * Store what a case left behind, as files belonging to the job.
 *
 * Named after the case as well as the path, since forty cases each writing
 * `/tmp/replay` would otherwise be forty files nobody can tell apart.
 */
const keep = async (
  job: string,
  index: number,
  kept: Readonly<Record<string, Uint8Array>>,
  keepDays: number | undefined,
): Promise<Artifact[]> => {
  const expires = expiryOf(Date.now(), keepDays);
  const stored: Artifact[] = [];
  for (const [path, body] of Object.entries(kept)) {
    const name = path.split("/").pop() || "artifact";
    const file = await unsafe(
      store.write({
        owner: job,
        namespace: "open-competition-kit/namespace/job",
        body,
        name: `case-${index + 1}-${name}`,
      }),
    );
    stored.push({ case: index, path, file, ...(expires ? { expires } : {}) });
  }
  return stored;
};

/**
 * Plan, evaluate each case, reduce.
 *
 * The same three phases whether the job holds one submission or a match. What
 * differs is who is placed in the `evaluate` runs and the shape that comes
 * back: one row for a submission, and a list of rows, one per seat, for a
 * match. Everything else here is shared, so a case that crashes, a log that
 * moves as cases finish and a `reduce` with no opinion all behave the same way
 * for both.
 */
const evaluate = async (job: string, runner: ScriptRunner) => {
  const built = await image(runner);

  const seats = await source.seats(job, { allow: runner.submission?.allow });
  const match = seats.length > 0;

  const base = {
    protocol: PROTOCOL,
    job,
    params: (runner.params ?? {}) as Record<string, unknown>,
    // Positions only, on the phases with no files. See `Request.seats`.
    ...(match ? { seats: seats.map(({ position }) => ({ position })) } : {}),
  };

  const plan = await invoke(runner, built, { ...base, phase: "plan" as Phase });
  if (plan.value != null && !Array.isArray(plan.value)) {
    throw new Error(
      `The plan phase answered with ${typeof plan.value}. It has to answer with ` +
        `a list of cases, or with null to say there is one unnamed case.`,
    );
  }
  const cases = plan.value ?? ONE_UNNAMED_CASE;
  await record(job, [plan.log, `Planned ${cases.length} case${cases.length === 1 ? "" : "s"}.`]);

  const own = match ? undefined : await source.files(job, { allow: runner.submission?.allow });
  const entrants = runner.seats
    ? apart(runner, match ? seats : [{ position: 0, files: own! }], match)
    : match
      ? seated(seats)
      : solo(own!);

  /** What one case came to: a row, or in a match a row for every seat. */
  const shape = (value: unknown, where: string) =>
    match ? seatRows(value, seats.length, where) : row(value, where);

  const results: (Record<string, Scalar> | Record<string, Scalar>[])[] = [];
  const artifacts: Artifact[] = [];
  const exits: (SeatExit[] | null)[] = [];

  for (const [index, item] of cases.entries()) {
    const label = `case ${index + 1}/${cases.length}`;
    try {
      const outcome = await invoke(
        runner,
        built,
        { ...base, phase: "evaluate", case: item },
        entrants,
      );
      const shaped = shape(outcome.value, `evaluate() on ${label}`);
      results.push(shaped);
      exits.push(outcome.exits ?? null);
      artifacts.push(...(await keep(job, index, outcome.kept, runner.artifacts?.keepDays)));
      // Written as each case finishes rather than at the end, so a competitor
      // watching a long evaluation sees it move. It is also the only progress
      // there is: a run reports nothing until it exits, and this is the
      // boundary between two of them.
      await record(job, [outcome.log, `${label}: ${JSON.stringify(shaped)}`]);
    } catch (e) {
      // Asked for, so it is the whole job's to answer and not this case's.
      if (e instanceof RetryRequested) throw e;
      // One case failing is one case scoring nothing. A suite that abandoned
      // forty cases because the third one crashed would report a total that
      // says far more about the crash than about the submission.
      //
      // In a match that is nothing for every seat. Whoever was at fault, the
      // run that would have said so is gone, and an empty row is the only
      // result that does not pick a side.
      const message = e instanceof Error ? e.message : String(e);
      results.push(shape(null, label));
      exits.push(null);
      await record(job, [`${label} failed: ${message}`]);
    }
  }

  if (artifacts.length) {
    await unsafe(outputs.set({ reference: reference.std.artifacts, owner: job, value: artifacts }));
  }

  const reduced = await invoke(runner, built, {
    ...base,
    phase: "reduce",
    results,
    cases,
    ...(runner.seats ? { exits } : {}),
  });
  await record(job, [reduced.log]);

  // `null` means the program has no opinion about how its cases add up, so the
  // host applies its own. A competition that only scores one thing therefore
  // never writes a reduce it does not have an opinion about.
  if (reduced.value == null) {
    return match
      ? sumPerSeat(results as Record<string, Scalar>[][], seats.length)
      : sumOf(results as Record<string, Scalar>[]);
  }

  return shape(reduced.value, "reduce()");
};

const OUTPUTS = "open-competition-kit/namespace/job/output" as const;

const sweepDue = createSweepClock();

/**
 * Delete every kept file that is past its date, on the whole deployment.
 *
 * Not per competition: a file carries its own date from when it was kept, so
 * there is nothing about a competition to look up. One file failing to delete
 * is left for the next sweep, since its record is only marked once it has gone.
 */
const sweepExpired = async (now: number) => {
  const kept = await unsafe(
    context.list({ namespace: OUTPUTS, reference: reference.std.artifacts }),
  );
  let removed = 0;
  for (const output of kept) {
    const { due, next } = expire(output.value, now);
    if (!due.length) continue;
    try {
      for (const key of due) await unsafe(store.delete(key));
      await unsafe(
        outputs.set({ reference: reference.std.artifacts, owner: output.owner, value: next }),
      );
      removed += due.length;
    } catch (error) {
      console.error(`[runner-script] could not delete expired files of job ${output.owner}`, error);
    }
  }
  if (removed) console.log(`[runner-script] deleted ${removed} kept file(s) past their date`);
};

export default {
  name: "@open-competition-kit/runner-script",
  description:
    "Evaluates submissions with a program the organiser inlines into the config, one case per run.",
  version: "0.0.10",
  config,
  runner: {
    /**
     * Build every competition's evaluation image before the first job arrives.
     *
     * Otherwise the first submission of the day waits out an `apt-get`, and a
     * recipe with a typo in it is discovered as somebody's failed evaluation
     * rather than as a service that would not start.
     *
     * Scoped to one competition, since that is how the runner service asks.
     */
    prepare: async ({ competition }, next) => {
      await next?.({ competition });

      const runner = await settings(competition);
      if (!runner?.build) return;

      console.log(`[runner-script] ${competition}: preparing the evaluation image`);
      const { image: tag, built } = await unsafe(machine.build(buildOf(runner.build)));
      console.log(`[runner-script] ${competition}: ${tag} ${built ? "built" : "already present"}`);
    },
    /**
     * The scheduler's tick is the one thing here that runs without a job to
     * prompt it, which makes it the place to tidy up. Asked for every
     * competition every few seconds, and does its work once an hour.
     */
    schedule: async ({ competition }, next) => {
      await next?.({ competition });
      const now = Date.now();
      if (sweepDue(now)) await sweepExpired(now);
    },
    run: async ({ job }, next) => {
      const competition = await competitionOf(job);
      const runner = await settings(competition);

      // Not ours. Hand it to whatever else is installed rather than failing the
      // job, so a deployment can run a program for one competition and a package
      // for another.
      if (!runner) {
        return (await next?.({ job })) ?? { status: JobStatus.skipped };
      }

      // Already `running` when the runner service claimed it, and set again
      // here because a caller that drove this hook directly did not claim
      // anything. Writing the same value twice costs one statement; assuming a
      // claim that never happened leaves the job looking pending while it runs.
      await unsafe(jobs.update({ id: job, status: JobStatus.running }));

      try {
        const value = await evaluate(job, runner);
        await unsafe(outputs.set({ reference: reference.std.output, owner: job, value }));
        // The claim goes with the status. A terminal job is nobody's to finish,
        // so leaving a stamp on it would only give the stale sweep something to
        // think about.
        await unsafe(jobs.update({ id: job, status: JobStatus.done, claimedAt: "" }));
        return { status: JobStatus.done };
      } catch (e) {
        // The job's failure, not the runner's. Letting it escape would stop
        // every job queued behind this one.
        const message = e instanceof Error ? e.message : String(e);

        if (e instanceof RetryRequested) {
          const stored = await unsafe(outputs.get({ reference: RETRIES, owner: job })).catch(
            () => undefined,
          );
          const attempt = nextAttempt(stored);
          if (attempt.retry) {
            await unsafe(outputs.set({ reference: RETRIES, owner: job, value: attempt.used }));
            await record(job, [
              message,
              `Queued to run again (retry ${attempt.used} of ${RETRY_LIMIT}).`,
            ]).catch(() => undefined);
            // Back to pending with the claim cleared, which is what puts it
            // in front of the runner service again.
            await unsafe(jobs.update({ id: job, status: JobStatus.pending, claimedAt: "" }));
            return { status: JobStatus.pending };
          }
        }

        console.error(`[runner-script] job ${job} failed:`, e);
        await record(job, [message]).catch(() => undefined);
        await unsafe(jobs.update({ id: job, status: JobStatus.error, claimedAt: "" }));
        return { status: JobStatus.error };
      }
    },
  },
} satisfies Package;
