import { useSingleEntity } from "@/lib/competition-fn";
import { cn } from "@/lib/utils";
import { Link, useMatchRoute } from "@tanstack/react-router";
import Avatar from "boring-avatars";

export function Brand({ appName }: { appName: string }) {
  return (
    <Link to="/" className="flex min-w-0 items-center gap-2 font-semibold text-lg">
      <div className="h-6 w-6 shrink-0 rounded-full bg-muted">
        <Avatar name={appName} width="100%" height="100%" />
      </div>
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
  const { competition } = useSingleEntity();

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

  if (variant === "desktop") return <>{links}</>;
  return <nav className="flex flex-col gap-1">{links}</nav>;
}
