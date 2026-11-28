import { jobs, unsafe, type Package } from "@open-competition-kit/sdk";
import { config } from "./config";
import { ensureHouse } from "./house";
import { loader } from "./leaderboard";
import { arenaOf, arenaTracksOf } from "./state";
import { content } from "./surfaces";
import { tick } from "./tick";

export * from "./config";
export { entrantOf } from "./entrant";
export { ladderRows, STANDINGS, type LadderRow, type Standing, type Standings } from "./standings";

/**
 * Head-to-head competitions.
 *
 * Entries on a track play each other without anybody asking, each is rated on
 * its results, and a ladder ranks them. This package decides who plays whom and
 * what a result is worth. It runs nothing: a match is a job like any other, and
 * whichever runner is installed plays it.
 */
export default {
  name: "@open-competition-kit/arena",
  description:
    "Head-to-head competitions: plays entries against each other, rates them, and ranks them on a ladder.",
  version: "0.0.1",
  config,
  submissions: {
    /**
     * Put a new entry's own job where the track says qualification belongs in
     * the queue.
     *
     * The job is made by whatever is further in, at the priority every job gets.
     * It is one short run that a competitor is watching for, and the entry
     * cannot be matched until it passes, so it is moved ahead afterwards. A
     * runner that takes it in the moment between is no loss: it ran sooner.
     */
    submit: async (args, next) => {
      const created = await next?.(args);
      if (!created) {
        throw new Error("The arena needs a submission hook beneath it, such as standard's.");
      }

      const arena = await arenaOf(args.track);
      if (arena && arena.priority.qualification !== 0) {
        for (const job of created.jobs) {
          await unsafe(jobs.update({ id: job, priority: arena.priority.qualification }));
        }
      }
      return created;
    },
  },
  runner: {
    /** Make sure every track's house bots exist before anything can be matched against them. */
    prepare: async ({ competition }, next) => {
      await next?.({ competition });
      for (const { track, arena } of await arenaTracksOf(competition)) {
        await ensureHouse(track, arena);
      }
    },
    /**
     * Work out the standings and make the next matches, for each of the
     * competition's arena tracks.
     *
     * One track failing does not stop the others. The usual cause is one
     * track's data, and a ladder that stops moving on every track because of it
     * is a worse outcome than one track's stopping.
     */
    schedule: async ({ competition }, next) => {
      await next?.({ competition });
      for (const { track, arena } of await arenaTracksOf(competition)) {
        try {
          await tick(track, arena);
        } catch (error) {
          console.error(`[arena] could not schedule ${track}`, error);
        }
      }
    },
  },
  leaderboard: { loader },
  surface: { content },
} satisfies Package;
