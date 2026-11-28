import { describe, expect, it } from "bun:test";
import { concurrencyFrom, createDispatcher, pickNext, settleStatus } from "./queue";

const RUNNING = "running";
const SKIPPED = "skipped";

/** A task whose completion the test controls, so "in flight" is observable. */
const deferred = () => {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release: () => release() };
};

describe("concurrencyFrom", () => {
  it("defaults when the variable is unset or blank", () => {
    expect(concurrencyFrom(undefined)).toBe(4);
    expect(concurrencyFrom("   ")).toBe(4);
  });

  it("takes a whole number of at least one", () => {
    expect(concurrencyFrom("1")).toBe(1);
    expect(concurrencyFrom("16")).toBe(16);
  });

  it("falls back rather than trusting nonsense", () => {
    // Zero would stop the service processing anything at all, and a fraction
    // would round somewhere nobody asked for. Both are worth ignoring loudly.
    expect(concurrencyFrom("0")).toBe(4);
    expect(concurrencyFrom("-2")).toBe(4);
    expect(concurrencyFrom("2.5")).toBe(4);
    expect(concurrencyFrom("lots")).toBe(4);
  });
});

describe("settleStatus", () => {
  it("leaves a job the runner already finished alone", () => {
    // The ordinary path. Overwriting here would replace a real result with a
    // guess made by the service that only drove the chain.
    expect(settleStatus("done", { status: "done" }, RUNNING, SKIPPED)).toBeUndefined();
    expect(settleStatus("error", { status: "error" }, RUNNING, SKIPPED)).toBeUndefined();
  });

  it("skips a job still running once every runner has passed on it", () => {
    expect(settleStatus(RUNNING, { status: SKIPPED }, RUNNING, SKIPPED)).toBe(SKIPPED);
  });

  it("skips a job when the chain answered with nothing at all", () => {
    expect(settleStatus(RUNNING, undefined, RUNNING, SKIPPED)).toBe(SKIPPED);
    expect(settleStatus(RUNNING, {}, RUNNING, SKIPPED)).toBe(SKIPPED);
  });

  it("does not leave a job claiming to still be running", () => {
    // A runner reporting `running` as its outcome has said nothing terminal, and
    // taking it at its word would strand the row under this service's claim.
    expect(settleStatus(RUNNING, { status: RUNNING }, RUNNING, SKIPPED)).toBe(SKIPPED);
  });

  it("writes back a terminal status a runner reported without recording it", () => {
    expect(settleStatus(RUNNING, { status: "done" }, RUNNING, SKIPPED)).toBe("done");
  });
});

const job = (id: string, priority: number | undefined, createdAt: string) => ({
  id,
  priority,
  createdAt: new Date(createdAt),
});

describe("pickNext", () => {
  it("takes the highest priority first", () => {
    const pending = [
      job("low", 0, "2026-11-29T00:00:00Z"),
      job("high", 10, "2026-11-29T00:05:00Z"),
    ];
    expect(pickNext(pending, 1).map((j) => j.id)).toEqual(["high"]);
  });

  it("takes the oldest first within a priority", () => {
    // What lets two kinds of work share a queue: put them at the same number
    // and they run in the order they arrived.
    const pending = [
      job("match", 0, "2026-11-29T00:02:00Z"),
      job("solo", 0, "2026-11-29T00:01:00Z"),
      job("older-match", 0, "2026-11-29T00:00:00Z"),
    ];
    expect(pickNext(pending, 3).map((j) => j.id)).toEqual(["older-match", "solo", "match"]);
  });

  it("orders ties by id, so two runner services agree on what is next", () => {
    const pending = [job("b", 0, "2026-11-29T00:00:00Z"), job("a", 0, "2026-11-29T00:00:00Z")];
    expect(pickNext(pending, 2).map((j) => j.id)).toEqual(["a", "b"]);
  });

  it("counts a missing priority as 0", () => {
    const pending = [
      job("below", -10, "2026-11-29T00:00:00Z"),
      job("unset", undefined, "2026-11-29T00:01:00Z"),
      job("above", 10, "2026-11-29T00:02:00Z"),
    ];
    expect(pickNext(pending, 3).map((j) => j.id)).toEqual(["above", "unset", "below"]);
  });

  it("takes no more than there are free slots, and nothing when there are none", () => {
    const pending = [job("a", 0, "2026-11-29T00:00:00Z"), job("b", 0, "2026-11-29T00:01:00Z")];
    expect(pickNext(pending, 1).length).toBe(1);
    expect(pickNext(pending, 0)).toEqual([]);
    expect(pickNext(pending, -1)).toEqual([]);
  });

  it("leaves the list it was given in the order it was given", () => {
    const pending = [job("b", 0, "2026-11-29T00:01:00Z"), job("a", 0, "2026-11-29T00:00:00Z")];
    pickNext(pending, 2);
    expect(pending.map((j) => j.id)).toEqual(["b", "a"]);
  });
});

describe("createDispatcher", () => {
  /** A queue the test edits, and jobs that finish when the test says. */
  const harness = (concurrency: number) => {
    const queue: ReturnType<typeof job>[] = [];
    const gates = new Map<string, ReturnType<typeof deferred>>();
    const started: string[] = [];
    const dispatcher = createDispatcher({
      concurrency,
      list: async () => [...queue],
      run: async (entry) => {
        started.push(entry.id);
        const gate = deferred();
        gates.set(entry.id, gate);
        await gate.promise;
        // A finished job is no longer pending.
        queue.splice(queue.indexOf(entry), 1);
      },
    });
    const finish = async (id: string) => {
      gates.get(id)!.release();
      for (let i = 0; i < 4; i++) await Promise.resolve();
    };
    return { queue, started, dispatcher, finish };
  };

  it("starts no more jobs than it has slots", async () => {
    const { queue, started, dispatcher } = harness(2);
    queue.push(
      job("a", 0, "2026-11-29T00:00:00Z"),
      job("b", 0, "2026-11-29T00:01:00Z"),
      job("c", 0, "2026-11-29T00:02:00Z"),
    );
    await dispatcher.poll();
    expect(started).toEqual(["a", "b"]);
    expect(dispatcher.inFlight()).toBe(2);
  });

  it("returns from a poll without waiting for the jobs it started", async () => {
    // The point of it. A poll that waited would be the old batch again.
    const { queue, dispatcher } = harness(1);
    queue.push(job("slow", 0, "2026-11-29T00:00:00Z"));
    await dispatcher.poll();
    expect(dispatcher.busy()).toBe(true);
  });

  it("does not start a job twice while it is still listed as pending", async () => {
    const { queue, started, dispatcher } = harness(2);
    queue.push(job("a", 0, "2026-11-29T00:00:00Z"));
    await dispatcher.poll();
    await dispatcher.poll();
    expect(started).toEqual(["a"]);
  });

  it("gives a freed slot to an urgent job that arrived after the batch was queued", async () => {
    const { queue, started, dispatcher, finish } = harness(1);
    queue.push(job("first", 0, "2026-11-29T00:00:00Z"), job("second", 0, "2026-11-29T00:01:00Z"));
    await dispatcher.poll();

    queue.push(job("urgent", 10, "2026-11-29T00:05:00Z"));
    await dispatcher.poll();
    expect(started).toEqual(["first"]);

    await finish("first");
    await dispatcher.poll();
    expect(started).toEqual(["first", "urgent"]);
  });

  it("frees the slot of a job that threw, and reports it", async () => {
    const errors: unknown[] = [];
    const dispatcher = createDispatcher({
      concurrency: 1,
      list: async () => [job("bad", 0, "2026-11-29T00:00:00Z")],
      run: async () => {
        throw new Error("boom");
      },
      onError: (error) => errors.push(error),
    });
    await dispatcher.poll();
    await dispatcher.idle();
    expect(dispatcher.busy()).toBe(false);
    expect(errors.length).toBe(1);
  });

  it("is idle once everything it started has finished", async () => {
    const { queue, dispatcher, finish } = harness(2);
    queue.push(job("a", 0, "2026-11-29T00:00:00Z"));
    await dispatcher.poll();
    await finish("a");
    await dispatcher.idle();
    expect(dispatcher.busy()).toBe(false);
  });
});
