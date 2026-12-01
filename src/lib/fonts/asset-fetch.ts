import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

/** Server: current R2 snapshot (with static fallback). Client: same-origin fetch. */
export const assetFetch = createIsomorphicFn()
  .server(async (path: string, signal?: AbortSignal) => {
    const { env } = await import("cloudflare:workers");
    const { siteAssetFetch } = await import("./site-data");
    const origin = new URL(getRequest().url).origin;
    return siteAssetFetch(new Request(`${origin}${path}`, { signal }), env);
  })
  .client((path: string, signal?: AbortSignal) => fetch(path, { signal }));
