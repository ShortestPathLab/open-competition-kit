import { TabNav } from "@/components/tab-nav";
import { useSingleEntity } from "@/lib/competition-fn";

export function MeTabs() {
  // With one track in the deployment, the overview already shows the reader's
  // only possible enrolment, and `/me/enrolments` redirects there.
  const { oneTrack } = useSingleEntity();

  return (
    <TabNav
      variant="pill"
      tabs={[
        { label: "Overview", href: "/me", exact: true },
        ...(oneTrack ? [] : [{ label: "Enrolments", href: "/me/enrolments" }]),
        { label: "Submissions", href: "/me/submissions" },
        { label: "Settings", href: "/me/settings" },
      ]}
    />
  );
}
