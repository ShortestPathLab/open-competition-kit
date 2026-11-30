import { bradleyTerry } from "./bradley-terry";
import { elo } from "./elo";
import { glicko2 } from "./glicko2";
import { openskill } from "./openskill";
import type { System } from "./types";

export * from "./types";

export const systems = {
  elo,
  glicko2,
  openskill,
  "bradley-terry": bradleyTerry,
} as const satisfies Record<string, System>;

export type SystemName = keyof typeof systems;

/** The systems that only know how to compare two sides. */
export const TWO_SIDES_ONLY: readonly SystemName[] = ["elo", "glicko2", "bradley-terry"];

/**
 * The systems that can rate a team, and can rate one forfeiting seat while
 * leaving everybody else alone. The other two fit a model to pairs of single
 * players and have no way to say either.
 */
export const TEAM_SYSTEMS: readonly SystemName[] = ["elo", "openskill"];
