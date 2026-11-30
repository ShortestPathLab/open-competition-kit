/**
 * What crosses between the host and an evaluation program.
 *
 * Deliberately the smallest thing every language already has: read a JSON file,
 * write a JSON file. No arguments to parse, no stream to keep clean, no framing to
 * agree on. That is why this package knows no language: a Go binary, a shell
 * script and a Python file all open two files.
 *
 * Gathered here because a disagreement over these constants shows up as an
 * evaluation failing with a missing file rather than as anything that names the
 * real cause.
 */

/**
 * The protocol version, sent with every request. The shape below is the only
 * contract there is, so a program that checks this finds out at the right moment
 * when the shape changes.
 */
export const PROTOCOL = 1;

/**
 * Where the organiser's files land, and where the command runs. Everything under
 * `include:` goes here keyed by its relative path, so `command: ["python3",
 * "evaluate.py"]` finds the file called `evaluate.py`.
 */
export const WORK = "/ock/work";

/**
 * Where a submission's permitted files land. Beside the program rather than over a
 * harness, so a program decides for itself where they belong: a competition whose
 * image holds a harness copies them onto it, one whose submission is the whole
 * answer reads them where they are.
 */
export const SUBMISSION = "/ock/submission";

/**
 * Where the seats of a match land, one directory each, named by position:
 * `/ock/seats/0`, `/ock/seats/1`. A match has no single submission, so
 * `/ock/submission` is absent and these stand in for it.
 *
 * Side by side in one container, which means every seat can read every other
 * seat's files and the program's as well. Nothing here prevents that. A
 * competition where it matters needs a machine that gives each seat a sandbox
 * of its own, and this package does not have one to ask.
 */
export const SEATS = "/ock/seats";

/**
 * Where the main program finds the folder it shares with each seat, when seats
 * run apart from it: `/ock/rooms/0`, `/ock/rooms/1`. One folder per seat, and a
 * seat sees only its own.
 */
export const ROOMS = "/ock/rooms";

/** Where a seat running apart finds the folder it shares with the main program. */
export const ROOM = "/ock/room";

/**
 * The request, beside everything else the kit puts in. Under `/ock` rather than
 * `/tmp` so the kit injects into exactly one directory, which it creates. Injected
 * files carry the ownership of whoever runs the runner service, and a shared
 * directory is one whose permissions somebody has to reason about.
 */
export const REQUEST = "/ock/request.json";

/**
 * The reply, in the one place any image will let any user write.
 *
 * Not beside the request: `/ock` belongs to the host's user, and an image with a
 * `USER` of its own cannot write there. /tmp is world-writable in every image worth
 * evaluating in, and nothing is injected into it, so it keeps the mode the image
 * gave it.
 *
 * A file rather than standard output because a program's own output belongs to the
 * program. An evaluation prints whatever its harness printed, and an answer parsed
 * out of that stream would be at the mercy of it. Both streams are the job's log.
 *
 * The request carries this path too. Read it from there rather than hardcoding it,
 * and a protocol that moves the file later moves it without touching your program.
 */
export const REPLY = "/tmp/ock-reply.json";

export type Phase = "plan" | "evaluate" | "reduce";

export type Request = {
  protocol: number;
  phase: Phase;
  job: string;
  /** Where to write the reply. */
  reply: string;
  /** Whatever `params:` said, untouched. */
  params: Record<string, unknown>;
  /** The case being evaluated, as `plan` described it. Only on `evaluate`. */
  case?: unknown;
  /** Where the submission's permitted files are. Only on `evaluate`, and never in a match. */
  submission?: { root?: string; room?: string; files: readonly string[] };
  /**
   * Every seat, in position order. Only in a match, and then on every phase, so
   * `plan` and `reduce` know how many seats there are.
   *
   * `root` and `files` are there on `evaluate` alone, which is the only phase
   * with anything on disk. No seat is named beyond its position: who is sitting
   * in it is kept from the program, so that a referee cannot treat a known
   * opponent differently even by accident.
   */
  seats?: readonly {
    position: number;
    root?: string;
    /**
     * With `seats:` configured, the folder shared with this seat's own
     * container, in place of `root`. The seat's files are in that container
     * and not in this one.
     */
    room?: string;
    files?: readonly string[];
  }[];
  /** What every case returned, and the cases themselves. Only on `reduce`. */
  results?: readonly unknown[];
  cases?: readonly unknown[];
  /**
   * With `seats:` configured, how each seat's container ended in each case, in
   * the order of `results`. Only on `reduce`, which is the first phase to run
   * after those containers have gone. `null` for a case that failed outright.
   */
  exits?: readonly (readonly SeatExit[] | null)[];
};

/** How one seat's container ended. */
export type SeatExit = {
  position: number;
  code: number;
  /** True when it was killed for going over its memory limit. */
  outOfMemory: boolean;
};

/**
 * What the program writes back.
 *
 * `value: null` means "I do not implement this phase", and the host fills in what
 * it would have done: one unnamed case for `plan`, and the numbers added up for
 * `reduce`. That is what lets a program scoring one thing handle one phase and
 * ignore the other two.
 */
export type Reply =
  | { ok: true; value: unknown }
  /**
   * `retry` says the failure was not the submission's doing and the job
   * should be run again. See `retry.ts` for how often that is honoured.
   */
  | { ok: false; error: string; retry?: boolean };

/**
 * In a match, `evaluate` and `reduce` answer with a list holding one flat row
 * per seat, in position order, where an ordinary evaluation answers with one
 * row. A `reduce` of `null` adds each seat's rows up across the cases.
 *
 * The program is the referee. A seat that crashes, stalls or breaks a rule has
 * to be scored as the loser by the program, inside its own time limits, because
 * nothing outside it can tell which seat was at fault: when the phase is killed
 * for running out of time, it is killed for every seat at once, and the case is
 * recorded as an empty row for all of them.
 */
