import { useQuery } from "@tanstack/react-query";
import { useHydrated } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { authClient } from "./auth-client";
import { authFetchOptions } from "./auth-request";
import { getAuthConfig } from "./get-auth";

/** Providers whose names are not just the id with a capital letter. */
const PROVIDER_NAMES: Record<string, string> = {
  github: "GitHub",
  gitlab: "GitLab",
  linkedin: "LinkedIn",
  tiktok: "TikTok",
};

export const providerLabel = (provider: string) =>
  PROVIDER_NAMES[provider] ?? provider.charAt(0).toUpperCase() + provider.slice(1);

/**
 * Which sign-in methods this deployment offers. Shares its cache entry with the
 * navbar, so it reads nothing until hydration is done, for the reason given on
 * `useSingleEntity`.
 */
export function useAuthMethods() {
  const hydrated = useHydrated();
  const fetchAuthConfig = useServerFn(getAuthConfig);
  const { data: fetched } = useQuery({
    queryKey: ["authConfig"],
    queryFn: () => fetchAuthConfig(),
  });
  const data = hydrated ? fetched : undefined;

  return {
    emailEnabled: data?.emailEnabled ?? false,
    socialProviders: data?.socialProviders ?? [],
    /**
     * The provider, when it is the only way to sign in: no password form and a
     * single OAuth provider. The sign-in page then holds one button, so a
     * sign-in button elsewhere can start that provider's flow itself.
     */
    soleProvider:
      data && !data.emailEnabled && data.socialProviders.length === 1
        ? data.socialProviders[0]
        : undefined,
  };
}

/**
 * Hands the browser to the provider. On success the page unloads, so only the
 * error is worth returning.
 */
export async function startSocialSignIn(provider: string) {
  const { error } = await authClient.signIn.social(
    {
      provider: provider as "github",
      callbackURL: `/sign-in/complete/${provider}`,
    },
    authFetchOptions,
  );
  return error ?? undefined;
}
