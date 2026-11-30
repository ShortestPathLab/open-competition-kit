import { kit, lazyComponent, unsafe, views, type Package } from "@open-competition-kit/sdk";
import { GITHUB_REF_SELECT_KIND, REPOSITORY_CARD } from "./constants";
import { ensureParticipantRepository } from "./github";
import { listLatestRefsForUser, pinBody } from "./refs";
import { ensureSource } from "./source";
import repositoryCard from "./repository-card";
import { content } from "./surfaces";
import { config } from "./starter";

export default {
  name: "@open-competition-kit/integration-github-classic",
  description:
    "Integrates Open Competition Kit with GitHub repositories for enrolment, branch selection, and source archive preparation.",
  version: "0.0.6",
  config,
  enrolments: {
    /**
     * Make the competitor's repository, then enrol them.
     *
     * In that order, so an enrolment only exists once its repository does. A
     * repository that could not be made or filled fails the enrolment, and
     * trying again picks up where it stopped. The other way round, a failure
     * left somebody enrolled with a repository they could not reach and no
     * way to ask for it again.
     */
    enrol: async (args, next) => {
      if (!next) throw new Error("GitHub integration requires an enrolment hook.");

      await ensureParticipantRepository(args.user);

      const enrolmentId = await next(args);
      if (!enrolmentId) {
        throw new Error("GitHub integration requires an enrolment hook.");
      }
      return enrolmentId;
    },
  },
  surface: {
    content,
    view: views({ [REPOSITORY_CARD]: lazyComponent(repositoryCard) }),
  },
  form: {
    loader: async ({ def, user }, next) => {
      const options = await listLatestRefsForUser(user).catch((c) => {
        console.error(c);
        return [];
      });
      const nextDef = {
        ...def,
        shape: def.shape.map((shapeItem) =>
          shapeItem.kind === GITHUB_REF_SELECT_KIND
            ? { ...shapeItem, kind: "select", options }
            : shapeItem,
        ),
      };

      return (await next?.({ def: nextDef, user })) ?? { def: nextDef, user };
    },
  },
  submissions: {
    /**
     * Pin the chosen branch to a commit before the submission is stored.
     *
     * Rewrites the body and passes it inward, so whatever creates the
     * submission stores the pinned one and never sees the other.
     */
    submit: async (args, next) => {
      const body = await pinBody(args.user, args.body);
      const created = await next?.({ ...args, body });
      if (!created) {
        throw new Error("GitHub integration requires a submission hook.");
      }
      return created;
    },
  },
  runner: {
    /**
     * Make sure every submission this job evaluates has its archive stored.
     *
     * One submission for an ordinary job, and every seat for a match. The
     * archive belongs to the submission, so it is downloaded once however many
     * jobs go on to read it, and there is nothing of this package's to clean up
     * when a job ends.
     */
    setup: async ({ job }, next) => {
      const jobRecord = await unsafe(kit.jobs.get(job));
      const seats = await unsafe(kit.jobs.seats(job));
      const wanted = seats.length ? seats.map((seat) => seat.submission) : [jobRecord.submission];

      for (const submission of wanted) await ensureSource(submission);

      // Reaching the fallback means no runner is lined up behind us.
      return (await next?.({ job })) ?? { status: "prepared" };
    },
  },
} satisfies Package;
