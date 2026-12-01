interface SiteEntry {
  key: string;
  offset: number;
  length: number;
  sha256: string;
  contentType: string;
}

interface SiteManifest {
  site?: { index: { key: string; sha256: string } };
}

interface SiteIndex {
  entries: Record<string, SiteEntry>;
}

const MANIFEST_KEY = "manifest/latest.json";
const CACHE_ORIGIN = "https://font.chingru.com";
const MAX_CACHED_ASSET_BYTES = 32 * 1024 * 1024;

function edgeCache(): Cache | null {
  return typeof caches === "undefined"
    ? null
    : (caches as unknown as { default: Cache }).default;
}

async function cachedJson<T>(
  bucket: R2Bucket,
  key: string,
  maxAge: number
): Promise<T | null> {
  const cacheKey = new Request(
    `${CACHE_ORIGIN}/__site-cache/json/${encodeURIComponent(key)}`
  );
  const cache = edgeCache();
  try {
    const hit = await cache?.match(cacheKey);
    if (hit) return (await hit.json()) as T;
  } catch {
    // Cache API is unavailable in some local test environments.
  }

  const object = await bucket.get(key);
  if (!object) return null;
  const response = new Response(object.body, {
    headers: { "Cache-Control": `public, max-age=${maxAge}` },
  });
  try {
    await cache?.put(cacheKey, response.clone());
  } catch {
    // The R2 response remains usable if the edge cache cannot store it.
  }
  return (await response.json()) as T;
}

export async function siteManifest(env: Env): Promise<SiteManifest | null> {
  return cachedJson<SiteManifest>(env.FONT_DATA, MANIFEST_KEY, 30);
}

export async function siteVersion(env: Env): Promise<string | null> {
  try {
    const manifest = await siteManifest(env);
    return manifest?.site?.index.sha256 ?? null;
  } catch (error) {
    console.error("site version read failed", error);
    return null;
  }
}

export async function siteAssetFetch(
  request: Request,
  env: Env
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: { Allow: "GET, HEAD" },
    });
  }

  try {
    const manifest = await siteManifest(env);
    const indexPointer = manifest?.site?.index;
    if (indexPointer) {
      const index = await cachedJson<SiteIndex>(
        env.FONT_DATA,
        indexPointer.key,
        86400
      );
      const pathname = new URL(request.url).pathname;
      const entry = index?.entries[pathname];
      if (index && !entry) return new Response("Not Found", { status: 404 });
      if (entry) {
        const headers = new Headers({
          "Content-Type": entry.contentType,
          "Cache-Control": pathname.startsWith("/catalog-v/")
            ? "public, max-age=31536000, immutable"
            : "public, max-age=60, s-maxage=86400",
          ETag: `"${entry.sha256}"`,
        });
        if (request.headers.get("If-None-Match") === headers.get("ETag")) {
          return new Response(null, { status: 304, headers });
        }
        if (request.method === "HEAD") return new Response(null, { headers });

        const cache =
          entry.length <= MAX_CACHED_ASSET_BYTES ? edgeCache() : null;
        const cacheKey = new Request(
          `${CACHE_ORIGIN}/__site-cache/asset/${indexPointer.sha256}${pathname}`
        );
        if (cache) {
          try {
            const hit = await cache.match(cacheKey);
            if (hit) return hit;
          } catch {
            // A cache miss or local Cache API failure still reads R2.
          }
        }
        const object = await env.FONT_DATA.get(entry.key, {
          range: { offset: entry.offset, length: entry.length },
        });
        if (object?.body) {
          const response = new Response(object.body, { headers });
          if (cache) {
            try {
              const { waitUntil } = await import("cloudflare:workers");
              waitUntil(
                cache.put(cacheKey, response.clone()).catch((error) => {
                  console.error("site asset cache write failed", error);
                })
              );
            } catch {
              // The R2 response remains usable if edge caching is unavailable.
            }
          }
          return response;
        }
        return new Response("Site data unavailable", { status: 503 });
      }
    }
  } catch (error) {
    console.error("site data read failed", error);
  }

  // Safe during rollout and on a transient R2 failure. Code builds still carry
  // the last generated static files until the snapshot path is established.
  return env.ASSETS.fetch(request);
}
