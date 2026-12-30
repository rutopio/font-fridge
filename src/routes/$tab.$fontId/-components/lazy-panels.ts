import { lazyRouteComponent } from "@tanstack/react-router";
import type { TabSlug } from "@/lib/fonts/tab-slugs";

// These two tabs carry an editor (Lexical) and an HTML sanitizer that no other
// tab needs, so each loads as its own chunk.
export const Tester = lazyRouteComponent(() => import("./tester"), "Tester");
export const DesignerPanel = lazyRouteComponent(
  () => import("./designer-panel"),
  "DesignerPanel"
);

const PANELS: Partial<Record<TabSlug, { preload?: () => Promise<unknown> }>> = {
  paragraph: Tester,
  designer: DesignerPanel,
};

/** Awaited by the route loader and by client.tsx, so the panel always renders at once. */
export async function preloadPanel(tab: string): Promise<void> {
  await PANELS[tab as TabSlug]?.preload?.();
}
