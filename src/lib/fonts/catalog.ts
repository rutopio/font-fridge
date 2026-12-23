import { queryOptions } from "@tanstack/react-query";
import { assetFetch } from "./asset-fetch";
import { type CatalogList, decodeCatalogList } from "./catalog-list";
import { withFacets } from "./facets";
import type { FontRecord } from "./types";

const FALLBACK_CATALOG = "/catalog.json";

export interface CatalogManifest {
  path?: string;
  /** Absent from snapshots published before the compact list existed. */
  list?: string;
}

const isAbort = (err: unknown) =>
  err instanceof DOMException && err.name === "AbortError";

export async function fetchCatalogManifest(
  signal?: AbortSignal
): Promise<CatalogManifest> {
  try {
    const r = await assetFetch("/catalog-manifest.json", signal);
    return r.ok ? ((await r.json()) as CatalogManifest) : {};
  } catch (err) {
    if (isAbort(err)) throw err;
    return {};
  }
}

async function fetchFull(
  url: string,
  signal?: AbortSignal
): Promise<FontRecord[]> {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`catalog fetch failed: ${r.status}`);
  return withFacets((await r.json()) as FontRecord[]);
}

// The full catalog that matches the loaded list, so an export never mixes
// two snapshots.
let fullCatalogUrl: string | null = null;

/** List records: everything except LIST_OMITTED_FIELDS. */
export function catalogQueryOptions(known?: CatalogManifest) {
  return queryOptions({
    queryKey: ["catalog"],
    queryFn: async ({ signal }): Promise<FontRecord[]> => {
      const manifest = known?.path ? known : await fetchCatalogManifest(signal);
      fullCatalogUrl = manifest.path ?? FALLBACK_CATALOG;
      if (manifest.list) {
        try {
          const r = await fetch(manifest.list, { signal });
          if (!r.ok) throw new Error(`catalog list failed: ${r.status}`);
          const list = (await r.json()) as CatalogList;
          const fonts = decodeCatalogList(list);
          fullCatalogUrl = list.full;
          return withFacets(fonts);
        } catch (err) {
          if (isAbort(err)) throw err;
          console.warn("Falling back to the full catalog", err);
        }
      }
      return fetchFull(fullCatalogUrl, signal);
    },
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
  });
}

/** Complete records for `fonts`, in the same order. */
export async function fetchFullRecords(
  fonts: FontRecord[]
): Promise<FontRecord[]> {
  const url =
    fullCatalogUrl ?? (await fetchCatalogManifest()).path ?? FALLBACK_CATALOG;
  const byId = new Map((await fetchFull(url)).map((f) => [f.id, f]));
  return fonts.map((font) => {
    const full = byId.get(font.id);
    if (!full) throw new Error(`full record missing: ${font.id}`);
    return full;
  });
}
