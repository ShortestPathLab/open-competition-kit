import { Skeleton } from "@/components/ui/skeleton";
import { useSingleEntity } from "@/lib/competition-fn";
import { cn } from "@/lib/utils";
import { Link, useMatchRoute } from "@tanstack/react-router";

/**
 * The site's name, and the organiser's picture when the config gives one.
 *
 * The same size as the links beside it. The weight is what sets it apart.
 */
export function Brand({
  appName,
  icon,
}: {
  /** Absent while the config loads, which draws a placeholder of about a name's width. */
  appName?: string;
  icon?: string;
}) {
  if (appName === undefined) return <Skeleton className="h-4 w-28" aria-label="Loading" />;

  return (
    <Link to="/" className="flex min-w-0 items-center gap-2 text-sm font-semibold">
      {icon ? <img src={icon} alt="" className="size-6 shrink-0 rounded-md object-cover" /> : null}
      <span className="truncate">{appName}</span>
    </Link>
  );
}

/**
 * The same destinations in both bars.
 *
 * They differ only in how a hit is drawn: the desktop row marks the current
 * page with colour alone, while the menu has room to fill the whole row.
 *
 * No Home link: `/` redirects to `/competitions`, the same page as the link
 * beside it, and the brand already links to `/`. With one competition,
 * `/competitions` redirects to that competition, so the link names it and goes
 * there directly.
 */
export function NavLinks({ variant }: { variant: "desktop" | "mobile" }) {
  const match = useMatchRoute();
  const { competition, isLoading } = useSingleEntity();

  const publicLinks = [
    competition
      ? { href: `/competitions/${competition.id}`, label: competition.name }
      : { href: "/competitions", label: "Competitions" },
    { href: "/about", label: "About" },
  ];

  const links = publicLinks.map((link) => (
    <Link
      key={link.href}
      to={link.href}
      className={cn(
        "rounded-md text-sm text-muted-foreground transition-colors",
        // A competition's name can be much longer than "Competitions".
        variant === "desktop"
          ? "max-w-56 truncate px-2 py-1 hover:text-foreground"
          : "px-3 py-2 hover:bg-muted hover:text-foreground",
        match({ to: link.href, fuzzy: true }) &&
          (variant === "desktop"
            ? "text-foreground font-medium"
            : "bg-muted text-foreground font-medium"),
      )}
    >
      {link.label}
    </Link>
  ));

  // Until the catalogue is in, the first link could be either "Competitions" or
  // the one competition's name. A placeholder holds its place so the wrong one
  // does not show first and then change.
  if (isLoading) {
    links[0] = (
      <Skeleton
        key="loading"
        aria-label="Loading"
        className={variant === "desktop" ? "mx-2 h-4 w-24" : "mx-3 my-2.5 h-4 w-32"}
      />
    );
  }

  if (variant === "desktop") return <>{links}</>;
  return <nav className="flex flex-col gap-1">{links}</nav>;
}
