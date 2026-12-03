import { HeaderStats, PageBody, PageHeaderBand } from "@/components/page-header-band";
import { Skeleton } from "@/components/ui/skeleton";
import { useHasBanner } from "@/lib/banner";
import { cn } from "@/lib/utils";

/**
 * A whole page that is still loading: the header band, then the body.
 *
 * Built from the same band and body the real pages use, so the placeholder has
 * their width and padding and nothing moves sideways when the content arrives.
 * Inside a competition that has a banner, the band is painted over it the way
 * the loaded page's will be.
 */
export function PageSkeleton({
  rail = false,
  className,
}: {
  /** For a page that puts a narrower column beside its main one. */
  rail?: boolean;
  className?: string;
}) {
  const banner = useHasBanner();

  return (
    <div role="status" aria-label="Loading" className={className}>
      <PageHeaderBand
        banner={banner}
        breadcrumb={<Skeleton className="h-5 w-48 max-w-full" />}
        title={<Skeleton className="h-8 w-64 max-w-full sm:h-9" />}
        description={<Skeleton className="h-4 w-80 max-w-full" />}
        meta={
          <HeaderStats>
            {Array.from({ length: 3 }).map((_, index) => (
              <Skeleton key={index} className="h-[82px] rounded-md" />
            ))}
          </HeaderStats>
        }
      />
      <PageBody>
        <div
          className={cn(
            "grid grid-cols-1 gap-cards",
            rail && "lg:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]",
          )}
        >
          <div className="space-y-cards">
            <Skeleton className="h-40 w-full rounded-xl" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
          {rail ? (
            <div className="space-y-cards">
              <Skeleton className="h-44 w-full rounded-xl" />
              <Skeleton className="h-44 w-full rounded-xl" />
            </div>
          ) : null}
        </div>
      </PageBody>
    </div>
  );
}

/**
 * A vertical list of item-shaped rows, matching the `ItemGroup` lists the
 * browsers render once their data loads.
 */
export function ListSkeleton({
  rows = 3,
  className,
  ...props
}: React.ComponentProps<"div"> & { rows?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className={cn("flex flex-col gap-3", className)}
      {...props}
    >
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-4"
        >
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="h-8 w-24 rounded-md" />
        </div>
      ))}
    </div>
  );
}

/**
 * Label + control rows for a form that is still loading its definition.
 */
export function FormSkeleton({
  fields = 3,
  className,
  ...props
}: React.ComponentProps<"div"> & { fields?: number }) {
  return (
    <div role="status" aria-label="Loading" className={cn("space-y-4", className)} {...props}>
      {Array.from({ length: fields }).map((_, index) => (
        <div key={index} className="space-y-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-10 w-full rounded-md" />
        </div>
      ))}
      <Skeleton className="h-10 w-32 rounded-md" />
    </div>
  );
}

/**
 * A single media-over-text card placeholder, matching the cards rendered in
 * the competitions/tracks grids. Drop several inside the caller's grid or
 * flex wrapper while the list loads.
 */
export function CardSkeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className={cn("overflow-hidden rounded-xl border border-border bg-card", className)}
      {...props}
    >
      <Skeleton className="aspect-4/3 w-full rounded-none" />
      <div className="space-y-2 p-4">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-3 w-1/2" />
      </div>
    </div>
  );
}
