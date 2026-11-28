import { describe, expect, it } from "bun:test";
import { Effect as E } from "effect";
import { JobStatus } from "../job";
import type { Entities } from "./entities";
import { createParticipation } from "./participation";
import type { Runtime } from "./runtime";

type Row = Record<string, unknown> & { id: string };

/**
 * A table held in an array, answering the way a database package does.
 *
 * `claim` is the part worth getting right: it writes only when every guarded
 * field still holds the value the caller read, which is the one behaviour the
 * code under test leans on. Pass `atomic: false` for a backend with no
 * compare-and-set, which answers `undefined`.
 */
const table = (log: string[], name: string, atomic = true) => {
  const rows: Row[] = [];
  let next = 0;
  const matches = (row: Row, where: Record<string, unknown>) =>
    Object.entries(where).every(([key, value]) => row[key] === value);
  return {
    rows,
    get: (id: string) =>
      E.suspend(() => {
        const row = rows.find((r) => r.id === id);
        return row ? E.succeed(row) : E.fail(new Error(`${name} ${id} not found`));
      }),
    list: (where: Record<string, unknown>) => E.sync(() => rows.filter((r) => matches(r, where))),
    create: (data: Record<string, unknown>) =>
      E.sync(() => {
        const row = { ...data, id: (data.id as string) ?? `${name}-${next++}` } as Row;
        rows.push(row);
        log.push(`create ${name}`);
        return row;
      }),
    update: (data: Row) =>
      E.sync(() => {
        const row = rows.find((r) => r.id === data.id);
        if (row) Object.assign(row, data);
      }),
    delete: (id: string) =>
      E.sync(() => {
        const index = rows.findIndex((r) => r.id === id);
        if (index >= 0) rows.splice(index, 1);
      }),
    claim: (id: string, where: Record<string, unknown>, set: Record<string, unknown>) =>
      E.sync(() => {
        if (!atomic) return undefined;
        const row = rows.find((r) => r.id === id);
        if (!row || !matches(row, where)) return false;
        Object.assign(row, set);
        return true;
      }),
  };
};

const setup = ({ atomic = true } = {}) => {
  const log: string[] = [];
  const instance = {
    competitions: table(log, "competition", atomic),
    tracks: table(log, "track"),
    users: table(log, "user"),
    enrolments: table(log, "enrolment"),
    submissions: table(log, "submission"),
    jobs: table(log, "job", atomic),
    seats: table(log, "seat"),
    context: table(log, "context"),
    files: table(log, "file"),
  };
  const scheduled: string[] = [];
  const hooks = {
    do: (call: (h: unknown) => Promise<unknown>) =>
      E.promise(() =>
        call({
          runner: {
            schedule: async ({ competition }: { competition: string }) => {
              scheduled.push(competition);
            },
          },
        }),
      ),
  };
  const tracks = {
    ...instance.tracks,
    owner: (track: Row) => instance.competitions.get(track.competition as string),
  };
  const kit = createParticipation(
    { hooks, instance } as unknown as Runtime,
    { tracks, users: instance.users } as unknown as Entities,
  );

  const run = <A>(effect: E.Effect<A, unknown, never>) => E.runPromise(effect);
  const seed = async () => {
    await run(instance.competitions.create({ id: "comp", scheduledAt: "" }));
    await run(instance.tracks.create({ id: "main", competition: "comp" }));
    await run(instance.tracks.create({ id: "other", competition: "comp" }));
    await run(instance.submissions.create({ id: "a", user: "ann", track: "main", body: "{}" }));
    await run(instance.submissions.create({ id: "b", user: "bob", track: "main", body: "{}" }));
    await run(instance.submissions.create({ id: "x", user: "xan", track: "other", body: "{}" }));
    log.length = 0;
  };

  return { kit, instance, log, scheduled, run, seed };
};

describe("jobs.createMatch", () => {
  it("writes every seat before the job that makes them runnable", async () => {
    // A runner polls for pending jobs. If the job existed first, there would be
    // a moment when it could claim a match with nobody in it.
    const { kit, log, run, seed } = setup();
    await seed();
    await run(kit.jobs.createMatch({ track: "main", seats: ["a", "b"] }));
    expect(log).toEqual(["create seat", "create seat", "create job"]);
  });

  it("creates a pending job with no submission, on the seats' track", async () => {
    const { kit, instance, run, seed } = setup();
    await seed();
    const { job } = await run(
      kit.jobs.createMatch({ track: "main", seats: ["a", "b"], priority: 7 }),
    );
    expect(instance.jobs.rows).toEqual([
      {
        id: job,
        submission: "",
        track: "main",
        priority: 7,
        status: JobStatus.pending,
        claimedAt: "",
      },
    ]);
  });

  it("keeps the order the seats were given in", async () => {
    const { kit, run, seed } = setup();
    await seed();
    const { job } = await run(kit.jobs.createMatch({ track: "main", seats: ["b", "a"] }));
    const seats = await run(kit.jobs.seats(job));
    expect(seats.map((s) => [s.position, s.submission])).toEqual([
      [0, "b"],
      [1, "a"],
    ]);
  });

  it("stays out of each submission's own list of jobs", async () => {
    const { kit, run, seed } = setup();
    await seed();
    await run(kit.jobs.createMatch({ track: "main", seats: ["a", "b"] }));
    expect(await run(kit.jobs.list({ submission: "a" }))).toEqual([]);
    expect((await run(kit.seats.list({ submission: "a" }))).length).toBe(1);
  });

  it("refuses a match with fewer than two seats, and writes nothing", async () => {
    const { kit, log, run, seed } = setup();
    await seed();
    await expect(run(kit.jobs.createMatch({ track: "main", seats: ["a"] }))).rejects.toThrow(
      /at least two seats/,
    );
    expect(log).toEqual([]);
  });

  it("refuses a seat from another track, and writes nothing", async () => {
    // It would run under this track's packages and be scored as if it belonged.
    const { kit, log, run, seed } = setup();
    await seed();
    await expect(run(kit.jobs.createMatch({ track: "main", seats: ["a", "x"] }))).rejects.toThrow(
      /belongs to other/,
    );
    expect(log).toEqual([]);
  });
});

describe("jobs.trackOf and jobs.competitionOf", () => {
  it("reads the track off a match, which has no submission to ask", async () => {
    const { kit, run, seed } = setup();
    await seed();
    const { job } = await run(kit.jobs.createMatch({ track: "main", seats: ["a", "b"] }));
    expect((await run(kit.jobs.trackOf(job))).id).toBe("main");
    expect((await run(kit.jobs.competitionOf(job))).id).toBe("comp");
  });

  it("falls back to the submission for a job written before jobs had a track", async () => {
    const { kit, instance, run, seed } = setup();
    await seed();
    await run(
      instance.jobs.create({
        id: "old",
        submission: "x",
        status: JobStatus.pending,
        claimedAt: "",
      }),
    );
    expect((await run(kit.jobs.trackOf("old"))).id).toBe("other");
  });

  it("records the track on a job created from a submission", async () => {
    const { kit, instance, run, seed } = setup();
    await seed();
    await run(kit.jobs.createFromSubmission("x"));
    expect(instance.jobs.rows[0]).toMatchObject({ submission: "x", track: "other", priority: 0 });
  });
});

describe("jobs.cancel", () => {
  it("withdraws a pending job", async () => {
    const { kit, instance, run, seed } = setup();
    await seed();
    const { job } = await run(kit.jobs.createMatch({ track: "main", seats: ["a", "b"] }));
    expect(await run(kit.jobs.cancel(job))).toBe(true);
    expect(instance.jobs.rows[0]?.status).toBe(JobStatus.cancelled);
  });

  it("loses to a runner that claimed the job first", async () => {
    const { kit, instance, run, seed } = setup();
    await seed();
    const { job } = await run(kit.jobs.createMatch({ track: "main", seats: ["a", "b"] }));
    await run(kit.jobs.claim(job, "2026-11-29T00:00:00.000Z"));
    expect(await run(kit.jobs.cancel(job))).toBe(false);
    expect(instance.jobs.rows[0]?.status).toBe(JobStatus.running);
  });

  it("does nothing on a backend that cannot guard the write", async () => {
    // Unguarded, it could overwrite `running` on a job that is running.
    const { kit, instance, run, seed } = setup({ atomic: false });
    await seed();
    const { job } = await run(kit.jobs.createMatch({ track: "main", seats: ["a", "b"] }));
    expect(await run(kit.jobs.cancel(job))).toBe(false);
    expect(instance.jobs.rows[0]?.status).toBe(JobStatus.pending);
  });
});

describe("schedule.lease", () => {
  const T0 = "2026-11-29T00:00:00.000Z";
  const T5 = "2026-11-29T00:00:05.000Z";
  const T10 = "2026-11-29T00:00:10.000Z";

  it("is granted the first time anyone asks", async () => {
    const { kit, instance, run, seed } = setup();
    await seed();
    expect(await run(kit.schedule.lease("comp", { now: T0, everyMs: 10_000 }))).toBe(true);
    expect(instance.competitions.rows[0]?.scheduledAt).toBe(T0);
  });

  it("is refused inside the interval and granted again after it", async () => {
    const { kit, run, seed } = setup();
    await seed();
    await run(kit.schedule.lease("comp", { now: T0, everyMs: 10_000 }));
    expect(await run(kit.schedule.lease("comp", { now: T5, everyMs: 10_000 }))).toBe(false);
    expect(await run(kit.schedule.lease("comp", { now: T10, everyMs: 10_000 }))).toBe(true);
  });

  it("goes to one of two callers that both read it as due", async () => {
    // Two runner services, same instant. Both see the old stamp; the second
    // write is guarded on a value the first one has already replaced.
    const { kit, instance, run, seed } = setup();
    await seed();
    const stale = instance.competitions.rows[0]!.scheduledAt;
    const first = await run(kit.schedule.lease("comp", { now: T0, everyMs: 10_000 }));
    const second = await run(
      instance.competitions.claim("comp", { scheduledAt: stale }, { scheduledAt: T0 }),
    );
    expect([first, second]).toEqual([true, false]);
  });

  it("still grants on a backend with no compare-and-set", async () => {
    const { kit, instance, run, seed } = setup({ atomic: false });
    await seed();
    expect(await run(kit.schedule.lease("comp", { now: T0, everyMs: 10_000 }))).toBe(true);
    expect(instance.competitions.rows[0]?.scheduledAt).toBe(T0);
    expect(await run(kit.schedule.lease("comp", { now: T5, everyMs: 10_000 }))).toBe(false);
  });
});

describe("schedule.run", () => {
  it("calls the installed schedulers for that competition", async () => {
    const { kit, scheduled, run, seed } = setup();
    await seed();
    await run(kit.schedule.run("comp"));
    expect(scheduled).toEqual(["comp"]);
  });
});
