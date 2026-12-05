/**
 * Asking every installed package what it has to say about one region.
 *
 * The one place the chain is run for content, so the ordering rules, the reader
 * it is run for, and the config node it is resolved against are decided once.
 * A page only names the region and what it is about.
 */
import { useQuery } from "@tanstack/react-query";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import {
  audienceOf,
  type Subject,
  type SurfaceContext,
  type SurfaceItem,
} from "@open-competition-kit/sdk/surface";
import { z } from "zod";
import { adminStatus, ensureAdmin } from "./admin";
import { getAuthSession } from "./auth-server";
import { resolveId } from "./configure-user";
import { regionContent } from "./surface.server";

const subjectInput = z
  .object({
    competition: z.string().optional(),
    track: z.string().optional(),
    enrolment: z.string().optional(),
    submission: z.string().optional(),
    job: z.string().optional(),
  })
  .default({});

const surfaceInput = z.object({
  surface: z.string(),
  subject: subjectInput,
});

/** What a package puts in place of a submission's score in a list. */
export type SubmissionFigure = { label: string; value: string };

/**
 * The items, and the context they were built for.
 *
 * The context goes back to the browser because a `component` item's renderer is
 * given the same values `content` saw, and half of them were derived here: the
 * page knew a submission id, and the contributor was told the track and
 * competition above it.
 */
export type SurfaceContent = {
  context: SurfaceContext;
  items: SurfaceItem[];
};

const getSurfaceContent = createServerFn({ method: "GET" })
  .inputValidator(surfaceInput)
  .handler(async ({ data }): Promise<SurfaceContent> => {
    // An organiser region is enforced here rather than left to the page that
    // happens to ask for one, for the same reason the subject is checked.
    if (audienceOf(data.surface) === "organiser") await ensureAdmin();

    const [session, admin] = await Promise.all([getAuthSession(), adminStatus()]);
    const user = session?.user ? resolveId(session.user) : undefined;
    return regionContent(data.surface, data.subject, user, admin.isAdmin);
  });

/**
 * One region's content for the reader looking at it.
 *
 * `sessionUserId` never reaches the server, which reads the session itself. It
 * separates one signed-in reader's cached content from the next's, so signing
 * out does not leave the previous reader's repository on screen.
 */
export function useSurface(surface: string, subject: Subject, sessionUserId?: string) {
  const getSurfaceContentFn = useServerFn(getSurfaceContent);
  return useQuery({
    queryKey: ["surface", surface, subject, sessionUserId],
    queryFn: () => getSurfaceContentFn({ data: { surface, subject } }),
    // Contributions are derived rather than stored, and some of them cost a call
    // to somebody else's API. A minute is long enough that moving between pages
    // does not re-ask, and short enough that a repository created a moment ago
    // shows up without a reload.
    staleTime: 60_000,
  });
}
