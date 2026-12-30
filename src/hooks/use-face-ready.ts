import { useLayoutEffect, useState } from "react";

function hasLoadedFace(family: string, italic: boolean): boolean {
  const style = italic ? "italic" : "normal";
  for (const face of document.fonts) {
    if (
      face.status === "loaded" &&
      face.style === style &&
      face.family.replace(/"/g, "") === family
    )
      return true;
  }
  return false;
}

/**
 * True once the web font can draw `text`. Until then, draw it in the interface
 * font: naming a family that is still downloading leaves the text blank.
 */
export function useFaceReady({
  family,
  text,
  weight = 400,
  italic = false,
}: {
  family: string;
  text: string;
  weight?: number;
  italic?: boolean;
}): boolean {
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    if (!document.fonts) return;
    let live = true;
    const face = `${italic ? "italic " : ""}${weight} 12px "${family}"`;
    const attempt = () => {
      document.fonts.load(face, text).then(
        (faces) => {
          if (live && faces.length > 0) setReady(true);
        },
        () => {}
      );
    };
    // Fires for every resource; only a stylesheet can declare the family.
    const onResource = (e: Event) => {
      if (e.target instanceof HTMLLinkElement) attempt();
    };
    // check() alone also passes for a copy installed on the device, and the text
    // would blank once the web font is declared.
    if (hasLoadedFace(family, italic) && document.fonts.check(face, text)) {
      setReady(true);
    } else {
      attempt();
      document.addEventListener("load", onResource, true);
      document.fonts.addEventListener("loading", attempt);
    }
    return () => {
      live = false;
      document.removeEventListener("load", onResource, true);
      document.fonts.removeEventListener("loading", attempt);
      setReady(false);
    };
  }, [family, text, weight, italic]);

  return ready;
}
