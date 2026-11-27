import { Button } from "@/components/ui/button";
import { useSingleEntity } from "@/lib/competition-fn";
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

/**
 * The call to action for finding something to enter.
 *
 * With one competition the index redirects straight to it, so "Browse
 * competitions" would promise a list and deliver a single competition. In that
 * case the button names the competition and links to it.
 */
export function BrowseCompetitionsButton() {
  const { competition } = useSingleEntity();

  if (competition) {
    return (
      <Button
        size="lg"
        className="h-10 max-w-full px-5"
        render={<Link to="/competitions/$id" params={{ id: competition.id }} />}
      >
        <span className="truncate">Go to {competition.name}</span>
        <ArrowRight />
      </Button>
    );
  }

  return (
    <Button size="lg" className="h-10 px-5" render={<Link to="/competitions" />}>
      Browse competitions
      <ArrowRight />
    </Button>
  );
}
