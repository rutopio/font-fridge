import { TAB_SLUGS } from "./tab-slugs.ts";

export const STATIC_FONT_PAGES = [
  "/",
  "/families",
  "/about",
  "/contact",
  "/privacy",
];

export function fontSitemap(origin: string, fonts: { id: string }[]): string {
  const paths = [...STATIC_FONT_PAGES];
  for (const { id } of fonts) {
    for (const tab of TAB_SLUGS)
      paths.push(`/${tab}/${encodeURIComponent(id)}`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((path) => `  <url><loc>${origin}${path}</loc></url>`).join("\n")}
</urlset>\n`;
}
