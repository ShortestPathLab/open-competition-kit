import { Panel } from "@/components/panel";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { TrackSummary } from "@/lib/competition-data";
import { cn } from "@/lib/utils";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

function Prose({ markdown }: { markdown: string }) {
  return (
    <div className="prose prose-sm max-w-none dark:prose-invert">
      <Markdown remarkPlugins={[remarkGfm]}>{markdown}</Markdown>
    </div>
  );
}

/**
 * A track's overview and rules, folded away until asked for.
 *
 * For a page whose job is something else, such as enrolling or submitting.
 * The reading is one click away without being a page of text above the form.
 * With both an overview and rules it has a tab for each. With one it shows
 * that one. With neither it draws nothing.
 */
export function TrackBrief({
  track,
  bare = false,
  className,
}: {
  track: Pick<TrackSummary, "id" | "name" | "overview" | "rules"> | undefined;
  /** Without a card of its own, for a caller that puts it inside one. */
  bare?: boolean;
  className?: string;
}) {
  const sections = [
    { id: "overview", label: "Overview", markdown: track?.overview?.trim() ?? "" },
    { id: "rules", label: "Rules", markdown: track?.rules?.trim() ?? "" },
  ].filter((section) => section.markdown);
  if (!track || sections.length === 0) return null;

  const label = sections.map((section) => section.label).join(" and ");

  const body = (
    // Keyed by the track, so choosing another one folds it shut again.
    <Accordion key={track.id}>
      <AccordionItem value="brief">
        <AccordionTrigger className="items-center px-inset py-3.5 hover:no-underline">
          <span>
            {label.charAt(0) + label.slice(1).toLowerCase()}
            <span className="ml-2 font-normal text-muted-foreground">{track.name}</span>
          </span>
        </AccordionTrigger>
        <AccordionContent className="border-t border-border p-inset">
          {sections.length === 1 ? (
            <Prose markdown={sections[0]!.markdown} />
          ) : (
            <Tabs defaultValue={sections[0]!.id}>
              <TabsList variant="line" className="w-full">
                {sections.map((section) => (
                  <TabsTrigger key={section.id} value={section.id}>
                    {section.label}
                  </TabsTrigger>
                ))}
              </TabsList>
              {sections.map((section) => (
                <TabsContent key={section.id} value={section.id}>
                  <Prose markdown={section.markdown} />
                </TabsContent>
              ))}
            </Tabs>
          )}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );

  return bare ? (
    <div className={className}>{body}</div>
  ) : (
    <Panel className={cn(className)}>{body}</Panel>
  );
}
