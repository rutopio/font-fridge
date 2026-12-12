export const TAB_SLUGS = [
  "instances",
  "paragraph",
  "glyphs",
  "detail",
  "designer",
  "use",
  "license",
] as const;

export type TabSlug = (typeof TAB_SLUGS)[number];
