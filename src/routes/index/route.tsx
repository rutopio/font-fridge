import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { catalogQueryOptions, fetchCatalogManifest } from "@/lib/fonts/catalog";
import {
  activeFilterCount,
  type FilterSearch,
  parseFilterSearch,
  searchToFilter,
} from "@/lib/fonts/filter";
import { EARLY_PREVIEWS, fetchFirstPage } from "@/lib/fonts/first-page";
import { previewStylesheetUrl } from "@/lib/fonts/loader";
import { absoluteUrl, SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";
import { Catalog } from "./-components/catalog";
import { FirstPagePending, ListPending } from "./-components/list-pending";

// Apply the preload without making the entire page wait for Google Fonts.
// Keep the router-owned hints untouched when navigating between routes.
const activatePreviews = `if(document.readyState==="loading")for(const hint of document.querySelectorAll('link[rel="preload"][as="style"][href^="https://fonts.googleapis.com/"]')){
  const link=document.createElement("link");
  link.rel="stylesheet";
  link.dataset.earlyPreview="";
  link.href=hint.href;
  link.onerror=()=>link.remove();
  document.head.appendChild(link);
}`;

export const Route = createFileRoute("/")({
  component: App,
  validateSearch: (raw): FilterSearch => parseFilterSearch(raw),
  // Only the first-page slice (Worker per-request size limits).
  loader: async () => {
    const [firstPage, manifest] = await Promise.all([
      fetchFirstPage(),
      fetchCatalogManifest(),
    ]);
    // Three rows at the widest grid setting. The virtualizer takes over after hydration.
    return { firstPage: firstPage.slice(0, 12), manifest };
  },
  head: ({ loaderData, match }) => {
    const previews = isDefaultView(match.search)
      ? (loaderData?.firstPage ?? []).slice(0, EARLY_PREVIEWS)
      : [];
    const hints = [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "preconnect",
        href: "https://fonts.gstatic.com",
        crossOrigin: "anonymous" as const,
      },
      ...previews.map((font) => ({
        rel: "preload",
        as: "style",
        href: previewStylesheetUrl(font),
      })),
    ];
    const scripts = previews.length ? [{ children: activatePreviews }] : [];
    const canonical = absoluteUrl("/");
    if (!canonical) return { links: hints, scripts };
    const jsonLd = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE_NAME,
      description: SITE_DESCRIPTION,
      url: canonical,
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate: `${absoluteUrl("/?q=")}{search_term_string}`,
        },
        "query-input": "required name=search_term_string",
      },
    });
    return {
      meta: [{ property: "og:url", content: canonical }],
      links: [{ rel: "canonical", href: canonical }, ...hints],
      scripts: [...scripts, { type: "application/ld+json", children: jsonLd }],
    };
  },
});

function isDefaultView(search: FilterSearch): boolean {
  if (search.sort || search.fav) return false;
  if (search.q) return false; // activeFilterCount ignores q
  return activeFilterCount(searchToFilter(search)) === 0;
}

function App() {
  const search = Route.useSearch();
  const { firstPage, manifest } = Route.useLoaderData();
  const { data: fonts, isError } = useQuery(catalogQueryOptions(manifest));
  if (isError) throw new Error("Failed to load the font catalog.");
  if (!fonts) {
    return isDefaultView(search) ? (
      <FirstPagePending firstPage={firstPage} />
    ) : (
      <ListPending />
    );
  }
  return <Catalog fonts={fonts} />;
}
