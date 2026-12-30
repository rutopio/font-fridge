import { useLayoutEffect, useRef } from "react";
import { useFaceReady } from "@/hooks/use-face-ready";
import { previewStyle } from "@/lib/fonts/preview-style";
import type { FontInstance } from "@/lib/fonts/types";
import { cn } from "@/lib/utils";

// Average advance per character. The width must not depend on any font, or the
// chips rewrap and push the editor when the font arrives.
const EM_PER_CHAR = 0.55;
// How far a wide label may run into the chip's own padding before it shrinks.
const BLEED_PX = 12;

export function InstanceChip({
  instance,
  fontName,
  fontLoaded,
  active,
  onSelect,
}: {
  instance: FontInstance;
  fontName: string;
  fontLoaded: boolean;
  active: boolean;
  onSelect: () => void;
}) {
  const { coords, italic } = instance;
  const name = instance.name ?? "";
  const labelRef = useRef<HTMLSpanElement>(null);
  // Upright and italic are separate files, so each chip waits for its own face
  // and stays readable in the interface font until then.
  const faceReady = useFaceReady({
    family: fontName,
    text: name,
    weight: Math.round(coords.wght ?? 400),
    italic,
  });
  const ready = fontLoaded && faceReady;

  // Scaling does not affect layout, so an extra-wide font cannot move anything.
  useLayoutEffect(() => {
    const label = labelRef.current;
    const box = label?.parentElement;
    if (!(label && box)) return;
    const fit = ready ? (box.clientWidth + BLEED_PX) / label.offsetWidth : 1;
    label.style.scale = fit < 1 ? fit.toFixed(3) : "";
  }, [ready]);

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={cn(
        "rounded-md border px-3 py-1.5 text-xs transition-[color,background-color,border-color,transform] duration-fast ease-snap active:scale-[0.97]",
        active
          ? "border-primary bg-muted text-foreground"
          : "hover:border-foreground"
      )}
    >
      <span
        className="flex h-4 justify-center whitespace-nowrap"
        style={{ width: `${(name.length * EM_PER_CHAR).toFixed(2)}em` }}
      >
        <span
          ref={labelRef}
          className="shrink-0"
          style={
            ready
              ? {
                  ...previewStyle({ name: fontName, coords, italic }),
                  // Interface font, not blank, for glyphs the font lacks.
                  fontFamily: `"${fontName}", var(--font-sans)`,
                }
              : undefined
          }
        >
          {name}
        </span>
      </span>
    </button>
  );
}
