import type { CSSProperties, RefObject } from "react";
import { useCallback, useMemo } from "react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import type { FontRecord } from "@/lib/fonts/types";
import { BMP_BLOCKS } from "@/lib/fonts/unicode-blocks";
import { cn } from "@/lib/utils";
import {
  BlockGrid,
  COLS_DESKTOP,
  COLS_MOBILE,
  hex,
  type Range,
} from "./glyph-block-grid";

function useActiveBlock(blockName: string) {
  return useMemo(
    () => BMP_BLOCKS.find((b) => b.name === blockName) ?? BMP_BLOCKS[0],
    [blockName]
  );
}

export function GlyphsBlockHeading({ blockName }: { blockName: string }) {
  const active = useActiveBlock(blockName);
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="font-semibold text-2xl">{active.name}</h2>
      <span className="font-mono text-muted-foreground text-xs">
        U+{hex(active.start)}–U+{hex(active.end)}
      </span>
    </div>
  );
}

export function GlyphsPanel({
  font,
  fontLoaded,
  blockName,
  ranges,
  loading,
  scrollRef,
  highlightCp,
}: {
  font: FontRecord;
  fontLoaded: boolean;
  blockName: string;
  ranges: Range[];
  loading: boolean;
  scrollRef: RefObject<HTMLDivElement | null>;
  highlightCp: number | null;
}) {
  const active = useActiveBlock(blockName);

  const onCopy = useCallback(async (cp: number) => {
    try {
      await navigator.clipboard.writeText(String.fromCodePoint(cp));
      toast.success(`Copied U+${hex(cp)}`, {
        description: String.fromCodePoint(cp),
      });
    } catch {
      toast.error("Copy failed");
    }
  }, []);

  const glyphStyle: CSSProperties = {
    fontFamily: `"${font.name}", "Adobe Blank"`,
    letterSpacing: "normal",
  };
  void fontLoaded;

  return (
    <div className="w-full min-w-0 pb-48 md:pb-0">
      {loading ? (
        <GlyphGridSkeleton />
      ) : (
        <BlockGrid
          key={active.name}
          block={active}
          ranges={ranges}
          style={glyphStyle}
          scrollRef={scrollRef}
          highlightCp={highlightCp}
          onCopy={onCopy}
        />
      )}
    </div>
  );
}

const SKELETON_ROWS = 8;
const SKELETON_COLS = Array.from({ length: COLS_DESKTOP }, (_, c) => c);
// Static class names, so the server's first paint already matches the viewport.
// Mirrors COLS_MOBILE, COLS_DESKTOP, LABEL_W and the useGlyphCompact breakpoint.
const SKELETON_GRID =
  "grid grid-cols-5 gap-px lg:grid-cols-[44px_repeat(16,minmax(0,1fr))]";

function GlyphGridSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading glyphs">
      <div className={cn(SKELETON_GRID, "pb-1 max-lg:hidden")}>
        <div />
        {SKELETON_COLS.map((c) => (
          <Skeleton key={c} className="mx-auto h-2.5 w-2.5 rounded-sm" />
        ))}
      </div>
      {Array.from({ length: SKELETON_ROWS }, (_, r) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed-length static placeholder grid, no reordering.
          key={`skeleton-row:${r}`}
          className={SKELETON_GRID}
        >
          <div className="max-lg:hidden" />
          {SKELETON_COLS.map((c) => (
            <Skeleton
              key={c}
              className={cn(
                "aspect-square rounded-sm",
                c >= COLS_MOBILE && "max-lg:hidden"
              )}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
