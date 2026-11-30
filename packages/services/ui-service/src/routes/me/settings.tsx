import { MePageHeader } from "@/components/me-page-header";
import { PageBody } from "@/components/page-header-band";
import { StatusMark } from "@/components/status-mark";
import { SectionHeader } from "@/components/section-header";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { ListSkeleton } from "@/components/skeletons";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { authClient } from "@/lib/auth-client";
import { useMayClaim } from "@/lib/use-admin";
import { Lock, LogOut, ShieldCheck, TriangleAlert } from "lucide-react";
import { useState } from "react";

export const Route = createFileRoute("/me/settings")({
  component: MeSettingsPage,
});

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-6 border-b border-border py-3 last:border-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-right text-sm font-medium text-foreground">{value}</span>
    </div>
  );
}

/**
 * Shown to an organiser whose address is listed but not yet confirmed.
 *
 * The row below reports "Not verified" for this account and, on a deployment
 * with nothing to send mail with, gives no way to change it. For an organiser
 * there is a way, and this is where somebody looking at that row would expect to
 * find it.
 */
function ClaimPrompt() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-muted/40 px-4 py-3">
      <div className="flex items-start gap-3">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
        <p className="text-sm text-muted-foreground">
          Your address is listed as an organiser. Confirm it is yours to open the dashboard.
        </p>
      </div>
      <Link to="/me/verify">
        <Button>Confirm account</Button>
      </Link>
    </div>
  );
}

function MeSettingsPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [signingOut, setSigningOut] = useState(false);
  const mayClaim = useMayClaim();
  const user = session?.user;

  const signOut = async () => {
    setSigningOut(true);
    try {
      await authClient.signOut();
      await router.navigate({ to: "/sign-in" });
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <>
      <MePageHeader
        title="Settings"
        description="Your account, as competition organisers see it."
        actions={
          user ? (
            <Button
              variant="outline"
              size="lg"
              className="h-10 px-5"
              onClick={signOut}
              disabled={signingOut}
            >
              <LogOut />
              {signingOut ? "Signing out..." : "Sign out"}
            </Button>
          ) : undefined
        }
        tabs
      />
      <PageBody>
        {isPending ? (
          <ListSkeleton aria-label="Loading your account details..." />
        ) : !user ? (
          <Empty className="rounded-2xl border border-dashed border-border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Lock />
              </EmptyMedia>
              <EmptyTitle>Sign in to view your settings</EmptyTitle>
              <EmptyDescription>
                Your account details are only visible when you're signed in.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <section className="space-y-4">
            <SectionHeader
              title="Account"
              description="How you appear to competition organisers."
            />
            {mayClaim ? <ClaimPrompt /> : null}
            <div className="rounded-2xl border border-border px-4">
              <Row label="Name" value={user.name || "-"} />
              <Row label="Email" value={user.email} />
              <Row
                label="Email verified"
                value={
                  user.emailVerified ? (
                    <StatusMark tone="success">Verified</StatusMark>
                  ) : (
                    <StatusMark tone="pending" icon={TriangleAlert}>
                      Not verified
                    </StatusMark>
                  )
                }
              />
              <Row label="User ID" value={<code className="font-mono text-xs">{user.id}</code>} />
            </div>
            {/* Not "managed by your provider": an email and password account
                has no provider, and this page cannot edit either kind. */}
            <p className="text-xs text-muted-foreground">
              Your name and email can't be changed here.
            </p>
          </section>
        )}
      </PageBody>
    </>
  );
}
