import { Panel, PanelBody, PanelFooter, PanelHeader, PanelTitle } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Check,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  Copy,
  ExternalLink,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { SurfaceAction, SurfaceItem, SurfaceNote } from "@open-competition-kit/sdk/surface";
import { BUTTON_VARIANTS, ICONS, NOTE_ICON_TONES, NOTE_TONES, STEP_TONES } from "./tokens";

const NOTE_ICONS = { success: CircleCheck, warning: TriangleAlert, danger: CircleAlert } as const;

function NoteIcon({ tone }: { tone: keyof typeof NOTE_ICONS }) {
  const Icon = NOTE_ICONS[tone];
  return <Icon aria-hidden className={cn("size-3.5 shrink-0", NOTE_ICON_TONES[tone])} />;
}

/**
 * A contributed link. A plain anchor either way: an internal href is rare, and
 * the router's `Link` wants a route it can prove exists, which a string from a
 * package is not.
 */
export function ActionButton({ action, full }: { action: SurfaceAction; full?: boolean }) {
  const Icon = action.icon ? ICONS[action.icon] : undefined;

  return (
    <Button
      variant={BUTTON_VARIANTS[action.style ?? "secondary"]}
      className={cn(full && "w-full")}
      render={
        <a
          href={action.href}
          {...(action.external ? { target: "_blank", rel: "noreferrer noopener" } : {})}
        />
      }
    >
      {Icon ? <Icon /> : null}
      {action.label}
      {action.external && !Icon ? <ExternalLink /> : null}
    </Button>
  );
}

/**
 * Takes the note's content without its identity: the same renderer draws a
 * contributed note and the fallback a `component` item carries, and a fallback has
 * no id of its own to be keyed or suppressed by.
 */
export function Note({
  note,
  full,
}: {
  note: Omit<SurfaceNote, "kind" | "id" | "weight">;
  full?: boolean;
}) {
  const tone = note.tone ?? "info";

  const body = note.body ? (
    <div
      className={cn(
        "prose prose-sm max-w-none text-muted-foreground dark:prose-invert",
        "[&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:before:content-none [&_code]:after:content-none",
        // A table wider than the rail scrolls inside the note, where it
        // would otherwise push through the side of the page.
        "[&_table]:block [&_table]:max-w-full [&_table]:text-sm [&_table]:overflow-x-auto [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap",
      )}
    >
      <Markdown remarkPlugins={[remarkGfm]}>{note.body}</Markdown>
    </div>
  ) : null;

  const actions = note.actions?.length ? (
    <div className={cn("flex flex-wrap gap-2", full && "flex-col")}>
      {note.actions.map((action, index) => (
        <ActionButton key={`${action.href}-${index}`} action={action} full={full} />
      ))}
    </div>
  ) : null;

  // A titled note is a panel like the ones around it: the title in a header
  // strip, the rest beneath. A tone other than `info` tints it and adds an icon.
  if (note.title) {
    return (
      <Panel className={tone === "info" ? undefined : NOTE_TONES[tone]}>
        <PanelHeader className="justify-start gap-1.5">
          {tone === "info" ? null : <NoteIcon tone={tone} />}
          <PanelTitle>{note.title}</PanelTitle>
        </PanelHeader>
        {body ? <PanelBody>{body}</PanelBody> : null}
        {/* In the footer, where every card keeps its actions. */}
        {note.actions?.length ? (
          <PanelFooter>
            {note.actions.map((action, index) => (
              <ActionButton key={`${action.href}-${index}`} action={action} />
            ))}
          </PanelFooter>
        ) : null}
      </Panel>
    );
  }

  return (
    <div className={cn("space-y-3 rounded-xl border p-inset", NOTE_TONES[tone])}>
      {body}
      {actions}
    </div>
  );
}

/**
 * A run of facts, as the rows of one card, so their labels share a left edge
 * and their values a right one.
 */
export function FactList({ children }: { children: React.ReactNode }) {
  return (
    <dl className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
      {children}
    </dl>
  );
}

/** A label and a value, as one row of a `FactList`. */
export function Fact({
  label,
  value,
  href,
  external,
}: {
  label: string;
  value: string;
  href?: string;
  external?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-inset py-3">
      <dt className="shrink-0 text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right text-sm font-medium tabular-nums">
        {href ? (
          <a
            className="underline-offset-4 hover:underline"
            href={href}
            {...(external ? { target: "_blank", rel: "noreferrer noopener" } : {})}
          >
            {value}
          </a>
        ) : (
          value
        )}
      </dd>
    </div>
  );
}

/**
 * A command, with a way to take it. The copy button is why this is its own kind
 * rather than a fenced block inside a note: nobody retypes a clone URL, and
 * selecting one out of prose on a phone is a small misery.
 */
export function Code({
  title,
  language,
  body,
}: {
  title?: string;
  language?: string;
  body: string;
}) {
  const [copied, setCopied] = useState(false);

  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <div className="flex items-center justify-between gap-3 border-b border-border bg-muted/40 px-3 py-1.5">
        <span className="text-xs font-medium text-muted-foreground">
          {title ?? language ?? "Command"}
        </span>
        <Button
          size="sm"
          variant="ghost"
          className="h-6 gap-1.5 px-2 text-xs"
          onClick={() => {
            navigator.clipboard?.writeText(body).then(
              () => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              },
              // A denied clipboard is the browser's call, not an error worth
              // showing. The text is on screen either way.
              () => undefined,
            );
          }}
        >
          {copied ? (
            <>
              <Check /> Copied
            </>
          ) : (
            <>
              <Copy /> Copy
            </>
          )}
        </Button>
      </div>
      <pre className="overflow-x-auto bg-terminal px-3 py-2.5 text-xs text-terminal-foreground">
        <code>{body}</code>
      </pre>
    </div>
  );
}

const STEP_ICONS = { ok: CircleCheck, pending: CircleDashed, blocked: CircleX } as const;

function StepIcon({ state }: { state: keyof typeof STEP_ICONS }) {
  const Icon = STEP_ICONS[state];
  return <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", STEP_TONES[state])} />;
}

export function Checklist({
  title,
  steps,
}: {
  title?: string;
  steps: Extract<SurfaceItem, { kind: "checklist" }>["steps"];
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-inset">
      {title ? <p className="mb-2.5 text-sm font-semibold">{title}</p> : null}
      <ul className="flex flex-col gap-2.5">
        {steps.map((step) => (
          <li key={step.label} className="flex items-start gap-2.5">
            <StepIcon state={step.state} />
            <span className="min-w-0">
              <span className="block text-sm font-medium">{step.label}</span>
              {step.detail ? (
                <span className="block text-xs text-muted-foreground">{step.detail}</span>
              ) : null}
              {step.action ? (
                <span className="mt-1.5 block">
                  <ActionButton action={{ style: "link", ...step.action }} />
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
