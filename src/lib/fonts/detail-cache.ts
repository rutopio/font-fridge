const DATA_HEADER = "X-Cached-Data-Version";
const PAGE_HEADER = "X-Cached-Page-Version";

/** Label a page with the data it was rendered from, for `matchDetailPage`. */
export function stampDetailPage(
  page: Response,
  dataVersion: string,
  pageVersion: string | null
): Response {
  const stamped = new Response(page.body, page);
  stamped.headers.set(DATA_HEADER, dataVersion);
  if (pageVersion) stamped.headers.set(PAGE_HEADER, pageVersion);
  else stamped.headers.delete(PAGE_HEADER);
  return stamped;
}

export function unstampDetailPage(page: Response): Response {
  const response = new Response(page.body, page);
  response.headers.delete(DATA_HEADER);
  response.headers.delete(PAGE_HEADER);
  return response;
}

/**
 * The cached page if this font is unchanged, whatever else a data update
 * touched. `pageVersion` reads the large site index, so it is only asked the
 * first time a page is requested after an update; `restamped` is then the copy
 * to store so that later requests skip it.
 */
export async function matchDetailPage(
  cache: Cache,
  key: Request,
  dataVersion: string,
  pageVersion: () => Promise<string | null>
): Promise<{ page: Response; restamped: Response | null } | null> {
  const hit = await cache.match(key);
  if (!hit) return null;
  if (hit.headers.get(DATA_HEADER) === dataVersion) {
    return { page: hit, restamped: null };
  }
  const cached = hit.headers.get(PAGE_HEADER);
  if (!cached || cached !== (await pageVersion())) return null;
  return {
    page: hit,
    restamped: stampDetailPage(hit.clone(), dataVersion, cached),
  };
}
