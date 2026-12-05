import { kit, surface, surfaces, unsafe } from "@open-competition-kit/sdk";
import type { SurfaceItem } from "@open-competition-kit/sdk/surface";
import { GITHUB_REF_SELECT_KIND, GITHUB_WEB } from "./constants";
import {
  branchesFor,
  githubOrg,
  hasPushAccess,
  repositoryExists,
  repositoryFor,
  username,
} from "./github";
import { refOfSubmission } from "./refs";

/**
 * Whether this competitor has entered anything in this competition. The
 * repository is created on enrolment, so a link offered before then hands
 * somebody a 404 with our name on it.
 */
async function hasEnrolment(user: string, competition: string) {
  const rows = await unsafe(kit.enrolments.list({ user, competition }));
  return rows.length > 0;
}

/**
 * Whether a track's form asks for a ref at all.
 *
 * One competition can mix tracks: an uploaded archive here, a branch there.
 * Explaining branches on a track that takes a zip would be a lie, and this is the
 * same field the form loader rewrites, so the two cannot drift apart.
 */
type ChecklistStep = Extract<SurfaceItem, { kind: "checklist" }>["steps"][number];

async function usesGithubRef(track: string) {
  const form = await unsafe(kit.forms.get(track));
  return form.shape.some((field: { kind?: string }) => field.kind === GITHUB_REF_SELECT_KIND);
}

/**
 * The competitor's repository as a checklist: made, open to them, and pushed to.
 *
 * The same checklist for the competition rail and for an enrolment, so the two
 * never disagree about where somebody stands. Nothing until the repository
 * exists.
 */
async function readiness(user: string): Promise<SurfaceItem[]> {
  const { owner, repo, url } = await repositoryFor(user);
  if (!(await repositoryExists(owner, repo))) return [];

  const canPush = await hasPushAccess(owner, repo, await username(user));
  // A rate limit or an outage costs the branch step, not the checklist.
  const branches = canPush ? await branchesFor(owner, repo).catch(() => undefined) : undefined;

  const steps: ChecklistStep[] = [
    {
      label: "Submission repository created",
      state: "ok",
      detail: `${owner}/${repo}`,
      action: { label: "Open on GitHub", href: url, external: true, icon: "github" },
    },
    canPush
      ? { label: "Push access active", state: "ok" }
      : {
          label: "Push access pending",
          state: "pending",
          detail:
            "GitHub emailed you an invitation to this repository. " +
            "Until you accept it you cannot push, and the submission " +
            "form will list no branches.",
          action: {
            label: "Accept the invitation",
            href: `${GITHUB_WEB}/${owner}/${repo}/invitations`,
            external: true,
            icon: "github",
          },
        },
  ];

  if (branches?.length === 0) {
    steps.push({
      label: "Nothing pushed yet",
      state: "pending",
      detail: "Commit your work to a branch, then choose that branch when you submit.",
    });
  } else if (branches) {
    steps.push({
      label: branches.length === 1 ? "1 branch to submit" : `${branches.length} branches to submit`,
      state: "ok",
      detail: branches.map((branch) => `${branch.name} at ${branch.sha.slice(0, 7)}`).join(", "),
    });
  }

  return [{ kind: "checklist", id: "github/readiness", title: "GitHub readiness", steps }];
}

/**
 * What this integration has to say for itself.
 *
 * Enrolment creates a repository and grants push access, and without this it told
 * nobody. The pages that should mention it cannot be expected to know what a
 * repository is, so the knowledge arrives from here as content the host draws in
 * its own design.
 */
export const content = surfaces({
  [surface.std.competitionYou]: async ({ user, subject }) => {
    if (!user) return [];
    // One repository serves every track, so it shows under any track the
    // competitor has entered, and under the competition when no track is named.
    const entered = subject.track
      ? await unsafe(kit.enrolments.isEnrolled(user, subject.track))
      : await hasEnrolment(user, subject.competition);
    return entered ? readiness(user) : [];
  },

  // Enrolment is what creates the repository, and the readiness card above this
  // already says they have not enrolled, so `readiness` says nothing until the
  // repository exists.
  [surface.std.trackDetail]: async ({ user }) => (user ? readiness(user) : []),

  [surface.std.enrolmentDone]: async ({ user }) => {
    if (!user) return [];
    const { owner, repo, url } = await repositoryFor(user);

    return [
      {
        kind: "note",
        id: "github/repository-ready",
        tone: "success",
        title: "We have set up your submission repository",
        body:
          `You have push access to \`${owner}/${repo}\`. Commit your work ` +
          `to a branch, then choose that branch when you submit.`,
        actions: [{ label: "Open repository", href: url, external: true, icon: "github" }],
      },
      {
        kind: "code",
        id: "github/clone",
        weight: 1,
        title: "Start from a clone",
        language: "bash",
        body: `git clone git@github.com:${owner}/${repo}.git`,
      },
    ];
  },

  [surface.std.submissionNew]: async ({ user, subject }) => {
    if (!user || !(await usesGithubRef(subject.track))) return [];
    const { owner, repo, url } = await repositoryFor(user);

    return [
      {
        kind: "note",
        id: "github/how-to-submit",
        tone: "info",
        title: "Submitting from GitHub",
        body:
          `This track takes a branch of \`${owner}/${repo}\`. Push your work ` +
          `first: the form lists the branches that exist when it loads, and ` +
          `the runner takes an archive of whichever one you pick.`,
        actions: [{ label: "Open repository", href: url, external: true, icon: "github" }],
      },
    ];
  },

  [surface.std.submissionDetail]: async ({ subject }) => {
    const ref = await refOfSubmission(subject.submission);
    if (!ref) return [];

    return [
      {
        kind: "fact",
        id: "github/ref",
        label: "Source",
        // The commit as well as the branch once one is pinned, since the branch
        // has usually moved on by the time anybody reads this.
        value: ref.sha
          ? `${ref.repo} @ ${ref.ref} (${ref.sha.slice(0, 7)})`
          : `${ref.repo} @ ${ref.ref}`,
        href: ref.url,
        external: true,
      },
    ];
  },

  [surface.std.dashboardOverview]: async () => {
    const owner = await githubOrg();

    return [
      {
        kind: "fact",
        id: "github/organisation",
        label: "GitHub organisation",
        value: owner,
        href: `${GITHUB_WEB}/${owner}`,
        external: true,
      },
    ];
  },
});
