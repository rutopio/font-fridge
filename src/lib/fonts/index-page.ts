import {
  defaultParseSearch,
  defaultStringifySearch,
} from "@tanstack/react-router";
import {
  activeFilterCount,
  type FilterSearch,
  parseFilterSearch,
  searchToFilter,
} from "./filter";
import { DEFAULT_SORT } from "./sort";

/** True when the list page can show the ready-made first page of the catalog. */
export function isDefaultView(search: FilterSearch): boolean {
  if (search.sort || search.fav) return false;
  if (search.q) return false; // activeFilterCount ignores q
  return activeFilterCount(searchToFilter(search)) === 0;
}

/**
 * The query string to render `/` with on the server. Filtering happens in the
 * browser, so the server HTML is only ever the first page, a loading skeleton,
 * or that skeleton with the favorites link on. Rendering the thousands of
 * filter URLs as one of these three lets them share a cached page.
 *
 * The skeleton's query must be harmless: the favorites link repeats it until
 * the page hydrates.
 */
export function sharedIndexSearch(search: string): string {
  let parsed: FilterSearch;
  try {
    parsed = parseFilterSearch(defaultParseSearch(search));
  } catch {
    return search;
  }
  if (isDefaultView(parsed)) return "";
  // The router quotes "1" in URLs to tell it from the number.
  return defaultStringifySearch(
    parsed.fav === "1" ? { fav: "1" } : { sort: DEFAULT_SORT }
  );
}
