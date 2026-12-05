import { cn } from "@/lib/utils";
import type { Subject, SurfaceContext, SurfaceItem } from "@open-competition-kit/sdk/surface";
import { authClient } from "@/lib/auth-client";
import { useSurface } from "@/lib/surface-fn";
import { ActionButton, Checklist, Code, Fact, FactList, Note } from "./surface/kinds";
import { View } from "./surface/view";

/**
 * Where an installed package gets to speak.
 *
 * A page names a region and what it is about; what appears there depends on which
 * packages the organiser installed. Nothing here knows about GitHub, and the
 * integration that does knows nothing about panels, which is the point of the
 * arrangement.
 *
 * Everything is drawn with the app's own primitives rather than handed to the
 * package to draw. A note contributed by an integration should be
 * indistinguishable from one the product wrote, and it costs no bundle to make it
 * so.
 */
function Item({
  item,
  context,
  full,
}: {
  item: SurfaceItem;
  context: SurfaceContext;
  full: boolean;
}) {
  switch (item.kind) {
    case "note":
      return <Note note={item} full={full} />;
    case "fact":
      return (
        <Fact label={item.label} value={item.value} href={item.href} external={item.external} />
      );
    case "code":
      return <Code title={item.title} language={item.language} body={item.body} />;
    case "checklist":
      return <Checklist title={item.title} steps={item.steps} />;
    // `chrome: "panel"` is what a package asks for when it only wants the inside
    // of a card. Without it every integration would draw its own, and a rail of
    // four packages would look like four different products. `View` applies it,
    // because only it knows whether there is anything to put inside.
    case "component":
      return <View item={item} context={context} />;
    // Actions are grouped by the caller so a run of them shares one row.
    case "action":
      return <ActionButton action={item} full={full} />;
  }
}

/**
 * Consecutive actions as one row, and consecutive facts as one card.
 *
 * Two packages each contributing a button should read as a row of buttons rather
 * than a column of them, and four facts should read as one aligned list. Grouping
 * is the only way to know which are adjacent once weights have been applied.
 */
type Action = Extract<SurfaceItem, { kind: "action" }>;
type FactItem = Extract<SurfaceItem, { kind: "fact" }>;
type NoteItem = Extract<SurfaceItem, { kind: "note" }>;

type Run =
  | { actions: Action[]; facts?: never; item?: never }
  | { facts: FactItem[]; actions?: never; item?: never }
  | { item: SurfaceItem; actions?: never; facts?: never };

function runsOf(items: readonly SurfaceItem[]): Run[] {
  const runs: Run[] = [];

  for (const item of items) {
    const last = runs.at(-1);
    if (item.kind === "action") {
      if (last?.actions) last.actions.push(item);
      else runs.push({ actions: [item] });
    } else if (item.kind === "fact") {
      if (last?.facts) last.facts.push(item);
      else runs.push({ facts: [item] });
    } else {
      runs.push({ item });
    }
  }

  return runs;
}

/**
 * The `fact` items a region holds, for a caller that draws them itself.
 *
 * A header draws its figures as tiles, which a slot's own layout cannot do.
 * Empty while loading and when nothing was contributed.
 */
export function useSurfaceFacts(surface: string, subject: Subject): FactItem[] {
  const { data: session } = authClient.useSession();
  const { data } = useSurface(surface, subject, session?.user?.id);
  return (data?.items ?? []).filter((item): item is FactItem => item.kind === "fact");
}

/**
 * The first `note` a region holds, for a caller that uses it as a heading
 * rather than drawing it as a card. Undefined while loading and when nothing
 * was contributed.
 */
export function useSurfaceNote(surface: string, subject: Subject): NoteItem | undefined {
  const { data: session } = authClient.useSession();
  const { data } = useSurface(surface, subject, session?.user?.id);
  return data?.items.find((item): item is NoteItem => item.kind === "note");
}

export function SurfaceSlot({
  surface,
  subject,
  /**
   * `stack` fills the width, for a rail. `inline` lets buttons size to their
   * label, for a page body where a full-width button would look like a mistake.
   */
  layout = "stack",
  omit,
  className,
}: {
  surface: string;
  subject: Subject;
  layout?: "stack" | "inline";
  /** Kinds to leave out, for a page that draws them somewhere else. */
  omit?: readonly SurfaceItem["kind"][];
  className?: string;
}) {
  const { data: session } = authClient.useSession();
  const { data } = useSurface(surface, subject, session?.user?.id);
  const items = (data?.items ?? []).filter((item) => !omit?.includes(item.kind));

  // Nothing while it loads, and nothing when there is nothing. Most regions in
  // most competitions have no contributions at all, so a skeleton here would
  // promise content to every reader and deliver it to almost none.
  if (!data || !items.length) return null;

  const full = layout === "stack";
  const context = data.context;

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {runsOf(items).map((run, index) =>
        run.actions ? (
          <div
            key={`actions-${index}`}
            className={cn("flex gap-2", full ? "flex-col" : "flex-wrap")}
          >
            {run.actions.map((action) => (
              <Item key={action.id} item={action} context={context} full={full} />
            ))}
          </div>
        ) : run.facts ? (
          <FactList key={`facts-${index}`}>
            {run.facts.map((fact) => (
              <Item key={fact.id} item={fact} context={context} full={full} />
            ))}
          </FactList>
        ) : (
          <Item key={run.item.id} item={run.item} context={context} full={full} />
        ),
      )}
    </div>
  );
}
