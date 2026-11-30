/**
 * Limits who may enter and submit, by email.
 *
 * An organiser lists domains, addresses, or both, on a competition or on one
 * of its tracks. A track's own list replaces the competition's.
 *
 * The address checked is the one on the competitor's account. This package
 * cannot tell whether anybody confirmed it: with GitHub or another provider
 * that confirms addresses it is as good as that provider, and with plain email
 * and password sign-up anybody can register any address. Use it with the
 * former.
 */
import {
  config as kitConfig,
  unsafe,
  type ConfigExtensions,
  type GateReport,
  type Package,
  type Refusal,
} from "@open-competition-kit/sdk";
import { z } from "zod";
import { admits, describe, eligibility, restricts, type Eligibility } from "./rule";

export * from "./rule";

const block = z.object({ eligibility: eligibility.optional() });

const field = {
  id: "eligibility",
  label: "Who may enter",
  kind: "object",
  description:
    "`domains` lists email domains whose holders may enter, and `emails` lists single addresses. Leave both out and anybody may.",
} as const;

export const config = {
  competition: {
    schema: block,
    group: { id: "eligibility", label: "Eligibility" },
    shape: [field],
  },
  track: {
    schema: block,
    group: { id: "eligibility", label: "Eligibility" },
    shape: [
      {
        ...field,
        description: `${field.description} Replaces the competition's list for this track.`,
      },
    ],
  },
} satisfies ConfigExtensions;

/** The rule for a track: its own if it has one, and its competition's if not. */
export const ruleFor = async (track: string): Promise<Eligibility | undefined> => {
  const c = await unsafe(kitConfig.get());
  for (const competition of c.competitions) {
    const found = competition.tracks.find((entry) => entry.id === track);
    if (!found) continue;
    const own = block.safeParse(found);
    if (own.success && own.data.eligibility) return own.data.eligibility;
    const shared = block.safeParse(competition);
    return shared.success ? shared.data.eligibility : undefined;
  }
  return undefined;
};

const refusal = (rule: Eligibility): Refusal => ({
  gate: "eligibility",
  reason: `${describe(rule)} Your account's address is not one of them.`,
});

export default {
  name: "@open-competition-kit/gates-eligibility",
  description:
    "Limits who may enter and submit to the email domains and addresses an organiser lists.",
  version: "0.0.1",
  config,
  enrolments: {
    /**
     * Refused before anything inward runs, so a package that makes something
     * for a new competitor, a repository say, makes nothing for somebody who
     * was never going to be let in.
     */
    enrol: async (args, next) => {
      const rule = await ruleFor(args.track);
      if (restricts(rule) && !admits(rule, args.user)) throw new Error(refusal(rule).reason);
      return (await next?.(args)) as string;
    },
  },
  submissions: {
    gate: async ({ user, track, refusals }, next) => {
      const rule = await ruleFor(track);
      const all = restricts(rule) && !admits(rule, user) ? [...refusals, refusal(rule)] : refusals;
      return (await next?.({ user, track, refusals: all })) ?? all;
    },
    status: async ({ track, user, reports }, next) => {
      const rule = await ruleFor(track);
      const mine: GateReport[] = [];
      if (restricts(rule)) {
        // To somebody signed out this is a rule of the track. To somebody
        // signed in it is an answer about them.
        const out = user !== undefined && !admits(rule, user);
        mine.push({
          gate: "eligibility",
          state: out ? "blocked" : "ok",
          label: out ? "Not eligible" : user === undefined ? "Restricted entry" : "Eligible",
          detail: describe(rule),
        });
      }
      const all = [...reports, ...mine];
      return (await next?.({ track, user, reports: all })) ?? all;
    },
  },
} satisfies Package;
