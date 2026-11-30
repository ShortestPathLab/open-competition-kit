import { dirname, resolve } from "node:path";

/**
 * The recipe as the machine should be handed it.
 *
 * `context` is the one part of a runner that is a path and not text. Written
 * relative, it means a folder beside the config file, the same as every other
 * path in a config, and not one beside wherever the runner service was started.
 */
export const buildOf = <T extends { context?: string }>(
  build: T,
  configFile: string | undefined = process.env.CONFIG,
): T =>
  build.context
    ? { ...build, context: resolve(configFile ? dirname(configFile) : ".", build.context) }
    : build;
