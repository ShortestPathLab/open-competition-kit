import { Panel, PanelBody, PanelFooter, PanelHeader, PanelTitle } from "@/components/panel";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import type { ReactNode } from "react";

/**
 * A panel showing the first few of something, with a way to the rest.
 *
 * A heading, either a handful of rows or a reason there are none, and a
 * footer with the way to the full list.
 */
export function PreviewPanel({
  title,
  seeAll,
  children,
}: {
  title: string;
  seeAll: ReactNode;
  children: ReactNode;
}) {
  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>{title}</PanelTitle>
      </PanelHeader>
      <PanelBody>{children}</PanelBody>
      <PanelFooter>{seeAll}</PanelFooter>
    </Panel>
  );
}

export function PanelEmpty({
  icon,
  title,
  description,
}: {
  icon: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <Empty className="rounded-xl border border-dashed border-border">
      <EmptyHeader>
        <EmptyMedia variant="icon">{icon}</EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
