/**
 * House bots: entries the organiser supplies.
 *
 * A track with one competitor has nobody for them to play, and a track with
 * none has no scale: the first ratings would be fixed by whoever happened to
 * arrive first. A house bot is a known quantity that is always in the pool.
 *
 * Each is a real submission by a user of its own, with its files stored as the
 * submission's archive. Nothing downstream then needs a second case. A runner
 * reads it the way it reads anybody's, it is rated by the same arithmetic, and
 * it sits on the ladder in the row its rating earns.
 */
import { files, submissions, reference, unsafe, users, isFile } from "@open-competition-kit/sdk";
import JSZip from "jszip";
import type { ArenaTrack } from "./config";

type Bot = ArenaTrack["house"][number];

const SUBMISSION = "open-competition-kit/namespace/submission" as const;

/** The user a house bot submits as. Stable across versions of its files. */
export const houseUser = (track: string, bot: Bot) => `arena-house-${track}-${bot.id}`;

export const isHouseUser = (user: string) => user.startsWith("arena-house-");

/**
 * A short fingerprint of a bot's files.
 *
 * Part of its submission's id, so editing a file makes a new submission. The
 * old one keeps its games and its rating, as any replaced entry does, and the
 * new one starts from where the old one stood. Paths are sorted first, since
 * the order somebody listed files in is not a change to the bot.
 */
export const fingerprint = (bot: Bot) => {
  const hasher = new Bun.CryptoHasher("sha256");
  for (const path of Object.keys(bot.files).toSorted()) {
    hasher.update(path);
    hasher.update("\0");
    hasher.update(bot.files[path]!);
    hasher.update("\0");
  }
  return hasher.digest("hex").slice(0, 12);
};

/** The submission that is this bot as the config describes it now. */
export const houseSubmission = (track: string, bot: Bot) =>
  `${houseUser(track, bot)}-${fingerprint(bot)}`;

/** Every house submission the config describes now, for one track. */
export const currentHouse = (track: string, arena: Pick<ArenaTrack, "house">) =>
  new Set(arena.house.map((bot) => houseSubmission(track, bot)));

/**
 * Whether a row is there, asked as a list of one.
 *
 * `get` on a row that does not exist is an error, and the kit prints every
 * error it sees. A missing row is the ordinary case the first time a track
 * starts, and should not put a stack trace in the log.
 */
const exists = async (rows: Promise<readonly unknown[]>) => (await rows).length > 0;

/**
 * Make sure a track's house bots exist: the user, the submission, its archive.
 *
 * Safe to run on every start and from every runner service at once. Each step
 * looks before it writes, and the ids are worked out from the config, so two
 * services arriving together write the same rows or find them already there.
 */
export async function ensureHouse(track: string, arena: Pick<ArenaTrack, "house">) {
  for (const bot of arena.house) {
    const user = houseUser(track, bot);
    const submission = houseSubmission(track, bot);

    if (!(await exists(unsafe(users.list({ id: user }))))) {
      await unsafe(users.create({ id: user, name: bot.name ?? bot.id }));
    }

    if (!(await exists(unsafe(submissions.list({ id: submission }))))) {
      await unsafe(submissions.create({ id: submission, user, track, body: "{}" }));
    }

    const stored = await unsafe(
      submissions.context.get({ owner: submission, reference: reference.std.submissionSource }),
    );
    if (isFile(stored)) continue;

    const zip = new JSZip();
    for (const [path, body] of Object.entries(bot.files)) zip.file(path, body);

    const ref = await unsafe(
      files.write({
        owner: submission,
        namespace: SUBMISSION,
        body: await zip.generateAsync({ type: "uint8array" }),
        name: `${bot.id}.zip`,
        contentType: "application/zip",
      }),
    );
    await unsafe(
      submissions.context.set({
        owner: submission,
        reference: reference.std.submissionSource,
        value: ref,
      }),
    );
  }
}
