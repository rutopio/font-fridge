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

/** Awaited by the route loader, so SSR and tab switches render the panel at once. */
export async function preloadPanel(tab: string): Promise<void> {
  await PANELS[tab as TabSlug]?.preload?.();
}

// Hydration skips the loader: request the open tab's chunk with the entry script.
if (typeof window !== "undefined") {
  preloadPanel(window.location.pathname.split("/")[1]).catch(() => {});
}
