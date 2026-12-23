import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { catalogQueryOptions, fetchCatalogManifest } from "@/lib/fonts/catalog";
import {
  activeFilterCount,
  type FilterSearch,
  parseFilterSearch,
  searchToFilter,
} from "@/lib/fonts/filter";
import { fetchFirstPage } from "@/lib/fonts/first-page";
import { previewStylesheetUrl } from "@/lib/fonts/loader";
import { absoluteUrl, SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";
import { Catalog } from "./-components/catalog";
import { FirstPagePending, ListPending } from "./-components/list-pending";

// Cards visible on a phone; their font CSS is requested before the scripts run.
const EARLY_PREVIEWS = 3;

export const Route = createFileRoute("/")({
  component: App,
  validateSearch: (raw): FilterSearch => parseFilterSearch(raw),
  // Only the first-page slice (Worker per-request size limits).
  loader: async () => {
    const [firstPage, manifest] = await Promise.all([
      fetchFirstPage(),
      fetchCatalogManifest(),
    ]);
    return { firstPage, manifest };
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
    const canonical = absoluteUrl("/");
    if (!canonical) return { links: hints };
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
      scripts: [{ type: "application/ld+json", children: jsonLd }],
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
