import { cn } from "@/lib/utils";
import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Something that went wrong, said in the text colour with a red icon beside it.
 *
 * The icon carries the bad news so the sentence stays as readable as the text
 * around it.
 */
export function ErrorNote({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <p role="alert" className={cn("flex items-start gap-1.5 text-sm", className)}>
      <CircleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0 text-destructive" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}
