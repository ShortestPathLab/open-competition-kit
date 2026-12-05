import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * The spacing steps `styles.css` adds to the theme. Told to tailwind-merge so
 * that `p-inset` and `p-2` are seen as the same property, and the later one
 * wins. Without this both were kept, and the theme's order decided instead of
 * the caller.
 */
const twMerge = extendTailwindMerge({
  extend: { theme: { spacing: ["cards", "section", "inset", "gutter"] } },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
