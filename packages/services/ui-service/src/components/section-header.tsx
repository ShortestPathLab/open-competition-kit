import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

interface SectionHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  /** Links to go further, such as "All tracks". Set on the title's baseline. */
  actions?: ReactNode;
  /** For a section that is linked to, or labelled by its heading. */
  id?: string;
}

/**
 * The heading of a section of a page: a title, a line under it, and on the
 * right whatever leads on from it.
 *
 * The one heading every page uses for its sections, so a section on a
 * competitor's page and one on an organiser's are told apart by what they say,
 * not by how they are set.
 */
export function SectionHeader({ title, description, actions, id }: SectionHeaderProps) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <div className="min-w-0">
        <h2 id={id} className="text-lg font-semibold tracking-tight">
          {title}
        </h2>
        {description ? (
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-3">{actions}</div> : null}
    </div>
  );
}

/**
 * A headed section: the heading, then what it heads, one card's gap apart.
 * Sections follow one another at `gap-section`, which the page sets.
 */
export function PageSection({
  title,
  description,
  actions,
  headingId,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"section">, "title"> & {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  headingId?: string;
}) {
  return (
    <section
      aria-labelledby={headingId}
      className={cn("flex flex-col gap-cards", className)}
      {...props}
    >
      <SectionHeader title={title} description={description} actions={actions} id={headingId} />
      {children}
    </section>
  );
}
