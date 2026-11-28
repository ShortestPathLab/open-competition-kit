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

/** The systems that only know how to compare two seats. */
export const TWO_SEATS_ONLY: readonly SystemName[] = ["elo", "glicko2", "bradley-terry"];
