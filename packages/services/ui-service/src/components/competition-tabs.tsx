import { TabNav } from "@/components/tab-nav";
import { useCompetitionLeaderboards } from "@/lib/leaderboard-fn";

interface CompetitionTabsProps {
  competitionId: string;
}

export function CompetitionTabs({ competitionId }: CompetitionTabsProps) {
  const base = `/competitions/${competitionId}`;
  // The same query the overview and the leaderboards page make, so it is
  // usually cached. Plural until it answers.
  const { data: leaderboards } = useCompetitionLeaderboards(competitionId);
  return (
    <TabNav
      variant="pill"
      tabs={[
        { label: "Overview", href: base, exact: true },
        { label: "Tracks", href: `${base}/tracks` },
        { label: "Rules", href: `${base}/rules` },
        { label: "Submissions", href: `${base}/submissions` },
        {
          label: leaderboards?.length === 1 ? "Leaderboard" : "Leaderboards",
          href: `${base}/leaderboards`,
        },
      ]}
    />
  );
}
