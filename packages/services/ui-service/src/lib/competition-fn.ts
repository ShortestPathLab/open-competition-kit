import { keepPreviousData, skipToken, useQuery } from "@tanstack/react-query";
import { useHydrated } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { authClient } from "./auth-client";
import {
  countCompetitionEnrolments,
  countCompetitionSubmissions,
  getCompetitionSummary,
  listCompetitionSummaries,
} from "./competition-data";
import { z } from "zod";

/** What the reader can see across the deployment, counted rather than listed in full. */
export type Catalogue = {
  competitions: { id: string; name: string }[];
  /** Tracks across every competition in `competitions`. */
  tracks: number;
};

/**
 * Read from the same visibility-checked list as the index, so the index
 * redirect and every label that depends on it count the same competitions. An
 * organiser can see drafts, so they may get a different answer from a
 * competitor on the same deployment.
 */
export const getCatalogue = createServerFn({ method: "GET" }).handler(
  async (): Promise<Catalogue> => {
    const summaries = await listCompetitionSummaries();
    return {
      competitions: summaries.map(({ id, name }) => ({ id, name })),
      tracks: summaries.reduce((total, competition) => total + competition.tracks.length, 0),
    };
  },
);

/**
 * Whether the reader can see only one competition, or only one track.
 *
 * Both are false until the count arrives. Assuming a single entity while
 * loading would show a label or link that might turn out wrong, so pages show
 * their usual multi-entity layout until the count is in.
 *
 * Keyed by user, because signing in as an organiser can reveal drafts.
 * `keepPreviousData` keeps the last answer on screen while the new one loads.
 *
 * Also false until hydration is done. Route components load lazily, so they
 * hydrate after the navbar, whose own call may have filled the cache by then.
 * Reading it during hydration would render something the server never sent.
 */
export function useSingleEntity() {
  const hydrated = useHydrated();
  const { data: session, isPending } = authClient.useSession();
  const fetchCatalogue = useServerFn(getCatalogue);
  const { data: fetched } = useQuery({
    queryKey: ["catalogue", session?.user?.id],
    queryFn: isPending ? skipToken : () => fetchCatalogue(),
    placeholderData: keepPreviousData,
  });
  const data = hydrated ? fetched : undefined;

  return {
    /** Whether the catalogue is still on its way, so neither answer below is in yet. */
    isLoading: data === undefined,
    /** The only competition the reader can see, if there is exactly one. */
    competition: data?.competitions.length === 1 ? data.competitions[0] : undefined,
    /**
     * Exactly one track across the whole deployment. A reader then holds at
     * most one enrolment, since enrolling twice in a track is a no-op.
     */
    oneTrack: data?.tracks === 1,
  };
}

const getCompetition = createServerFn({ method: "GET" })
  .inputValidator(z.string())
  .handler(async ({ data: id }) => {
    return await getCompetitionSummary(id);
  });

const getCompetitionSubmissionCount = createServerFn({ method: "GET" })
  .inputValidator(z.string())
  .handler(async ({ data: id }) => {
    return await countCompetitionSubmissions(id);
  });

const getCompetitionEnrolmentCount = createServerFn({ method: "GET" })
  .inputValidator(z.string())
  .handler(async ({ data: id }) => {
    return await countCompetitionEnrolments(id);
  });

export function useCompetition(id?: string) {
  const getCompetitionFn = useServerFn(getCompetition);
  return useQuery({
    queryKey: ["competition", id],
    queryFn: id ? () => getCompetitionFn({ data: id }) : skipToken,
  });
}

/**
 * The competition's total submission count, not the caller's own.
 *
 * Kept separate from `useCompetition` rather than folded into the summary: the
 * count moves every time somebody submits, while the rest of the summary comes
 * from config and barely changes, so sharing a cache entry would mean either a
 * stale number or refetching the whole competition to update one integer.
 */
export function useCompetitionSubmissionCount(id?: string) {
  const getCount = useServerFn(getCompetitionSubmissionCount);
  return useQuery({
    queryKey: ["competition-submission-count", id],
    queryFn: id ? () => getCount({ data: id }) : skipToken,
  });
}

/** How many entries the competition has taken, for the same reasons as above. */
export function useCompetitionEnrolmentCount(id?: string) {
  const getCount = useServerFn(getCompetitionEnrolmentCount);
  return useQuery({
    queryKey: ["competition-enrolment-count", id],
    queryFn: id ? () => getCount({ data: id }) : skipToken,
  });
}
