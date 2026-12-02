import {
  BookOpen,
  Download,
  ExternalLink,
  GitBranch,
  Github,
  Info,
  Terminal,
  Upload,
  type LucideIcon,
} from "lucide-react";

/**
 * Icon names a contribution may ask for.
 *
 * An unknown name draws nothing, so a package can name an icon a newer host has
 * without an older one rendering a broken box where the glyph goes.
 */
export const ICONS: Record<string, LucideIcon> = {
  github: Github,
  external: ExternalLink,
  book: BookOpen,
  branch: GitBranch,
  terminal: Terminal,
  upload: Upload,
  download: Download,
  info: Info,
};

// A toned note is the card fill with a little of the tone mixed in. A bare 5%
// tint has nothing beneath it and reads as unfilled on a light page.
export const NOTE_TONES = {
  info: "border-border bg-card",
  success: "border-success/30 bg-[color-mix(in_oklab,var(--success)_5%,var(--card))]",
  warning: "border-warning/30 bg-[color-mix(in_oklab,var(--warning)_5%,var(--card))]",
  danger: "border-destructive/30 bg-[color-mix(in_oklab,var(--destructive)_5%,var(--card))]",
} as const;

/** The colour of the icon beside a note's title. An `info` note has no icon. */
export const NOTE_ICON_TONES = {
  success: "text-success",
  warning: "text-warning",
  danger: "text-destructive",
} as const;

export const STEP_TONES = {
  ok: "text-success",
  pending: "text-warning",
  blocked: "text-destructive",
} as const;

export const BUTTON_VARIANTS = {
  primary: "default",
  secondary: "outline",
  link: "link",
} as const;
