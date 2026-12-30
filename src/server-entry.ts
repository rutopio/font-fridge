import serverEntry from "@tanstack/react-start/server-entry";
import {
  matchDetailPage,
  stampDetailPage,
  unstampDetailPage,
} from "@/lib/fonts/detail-cache";
import { sharedIndexSearch } from "@/lib/fonts/index-page";
import {
  detailPageVersion,
  siteAssetFetch,
  siteVersion,
} from "@/lib/fonts/site-data";
import { fontSitemap, STATIC_FONT_PAGES } from "@/lib/fonts/sitemap";
import { TAB_SLUGS } from "@/lib/fonts/tab-slugs";
import { mcpEndpoint } from "@/mcp/server";

const BASE_URL = "https://font.chingru.com";
const LINK_HEADER = [
  '</llms.txt>; rel="describedby"; type="text/markdown"',
  '</.well-known/api-catalog>; rel="api-catalog"',
  '</openapi.json>; rel="service-desc"; type="application/openapi+json"',
].join(", ");

const HOME_CACHE_SECONDS = 600;
const HOME_SWR_SECONDS = 3600;

// Cached HTML names hashed assets that only exist in its own deployment, so
// every page keys on BUILD_ID as well as the data version.
declare const __BUILD_ID__: string;
declare const __DATA_VERSION__: string;

async function generateSitemap(env: Env): Promise<Response> {
  const response = await siteAssetFetch(
    new Request(new URL("/designer-index.json", BASE_URL)),
    env
  );
  if (!response.ok)
    return new Response("Font index unavailable", { status: 503 });
  const fonts: { id: string }[] = await response.json();
  return new Response(fontSitemap(BASE_URL, fonts), {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
}

function cacheKey(request: Request, version: string): Request {
  const url = new URL(request.url);
  url.searchParams.set("__b", version);
  return new Request(url, request);
}

/** The edge copy is keyed per deployment; a browser's copy cannot be. */
function forBrowser(page: Response): Response {
  const response = new Response(page.body, page);
  response.headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  return response;
}

// Detail pages are checked against the current data on every hit, so they can
// outlive the daily update.
const DETAIL_CACHE_SECONDS = 30 * 86400;
const DETAIL_TAB_SLUGS = new Set<string>(TAB_SLUGS);

const TRAILING_SLASHES_RE = /\/+$/;
const FONT_DETAIL_RE = /^\/([a-z]+)\/([a-z0-9_-]+)$/;

async function isPublishedPage(path: string, env: Env): Promise<boolean> {
  if (STATIC_FONT_PAGES.includes(path)) return true;
  const match = FONT_DETAIL_RE.exec(path);
  if (!match || !DETAIL_TAB_SLUGS.has(match[1])) return false;
  const asset = await siteAssetFetch(
    new Request(`${BASE_URL}/catalog/${match[2]}.json`, { method: "HEAD" }),
    env
  );
  return asset.ok && (asset.headers.get("content-type") ?? "").includes("json");
}

function isCacheableDetail(url: URL): boolean {
  if (url.search !== "") return false;
  const parts = url.pathname.split("/");
  return (
    parts.length === 3 && DETAIL_TAB_SLUGS.has(parts[1]) && parts[2] !== ""
  );
}

const DATA_FILES = new Set([
  "/catalog.json",
  "/catalog-manifest.json",
  "/catalog-first.json",
  "/catalog-slim.json",
  "/designer-index.json",
  "/glyph-index.json",
  "/llms.txt",
]);

function isDataAsset(pathname: string): boolean {
  return (
    DATA_FILES.has(pathname) ||
    pathname.startsWith("/catalog/") ||
    pathname.startsWith("/catalog-v/") ||
    (pathname.startsWith("/glyphs/") && pathname.endsWith(".json")) ||
    pathname.startsWith("/og/")
  );
}

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  // Keep in sync with public/_headers (static assets); this covers SSR HTML.
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com https://www.googletagmanager.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://lh3.googleusercontent.com https://www.google-analytics.com; connect-src 'self' https://fonts.googleapis.com https://cloudflareinsights.com https://www.google-analytics.com https://*.google-analytics.com https://www.googletagmanager.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
};

export default {
  async fetch(
    ...args: Parameters<typeof serverEntry.fetch>
  ): Promise<Response> {
    const request = args[0] as Request;
    const env = args[1] as Env;
    const url = new URL(request.url);
    // Existing build files are served before the Worker runs, so this one is
    // missing: usually a crawler asking for a previous deployment's file.
    if (url.pathname.startsWith("/assets/")) {
      return new Response("Not Found", {
        status: 404,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    if (request.method === "GET" || request.method === "HEAD") {
      const path =
        url.pathname.toLowerCase().replace(TRAILING_SLASHES_RE, "") || "/";
      if (path !== url.pathname && (await isPublishedPage(path, env))) {
        url.pathname = path;
        return Response.redirect(url.href, 301);
      }
    }
    if (isDataAsset(url.pathname)) return siteAssetFetch(request, env);

    const mcp = await mcpEndpoint(request, {
      fetch: (assetRequest) => siteAssetFetch(assetRequest, env),
    });
    if (mcp) return mcp;

    const isSitemap = url.pathname === "/sitemap.xml";
    const accept = request.headers?.get?.("accept") ?? "";
    if (
      !isSitemap &&
      accept.includes("text/markdown") &&
      !accept.includes("text/html")
    ) {
      const url = new URL(request.url);
      const llms = await siteAssetFetch(
        new Request(new URL("/llms.txt", url)),
        env
      );
      const body = llms?.ok
        ? await llms.text()
        : "# FontFridge\n\nSee /llms.txt";
      return new Response(body, {
        status: 200,
        headers: {
          "Content-Type": "text/markdown; charset=utf-8",
          Link: LINK_HEADER,
          "X-Content-Type-Options": "nosniff",
          // Every URL can answer as HTML or as markdown depending on Accept.
          // Without this a CDN caches whichever variant it saw first and then
          // serves it to the other kind of client (acceptmarkdown.com).
          Vary: "Accept, Accept-Encoding",
        },
      });
    }

    const isGet = request.method === "GET";
    const isHome = isGet && url.pathname === "/";
    // What the server renders; the browser still filters by its own address.
    const page =
      isHome && url.search !== ""
        ? new Request(
            new URL(`/${sharedIndexSearch(url.search)}`, url),
            request
          )
        : request;
    const isCacheableIndex =
      isHome ||
      (isGet &&
        (url.pathname === "/families" || isSitemap) &&
        url.search === "");
    const isDetail = isGet && isCacheableDetail(url);
    const isCacheablePage =
      import.meta.env.PROD && (isCacheableIndex || isDetail);
    const cache = (caches as unknown as { default: Cache }).default;
    const currentDataVersion = isCacheablePage
      ? ((await siteVersion(env)) ?? __DATA_VERSION__)
      : __DATA_VERSION__;
    const key = isCacheablePage
      ? cacheKey(
          page,
          isDetail ? __BUILD_ID__ : `${__BUILD_ID__}-${currentDataVersion}`
        )
      : request;
    const ctx = (args as unknown[])[2] as ExecutionContext | undefined;
    const fontVersion = () =>
      detailPageVersion(env, url.pathname.split("/")[2]);
    if (isCacheablePage && isDetail) {
      const hit = await matchDetailPage(
        cache,
        key,
        currentDataVersion,
        fontVersion
      );
      if (hit) {
        if (hit.restamped) ctx?.waitUntil(cache.put(key, hit.restamped));
        return forBrowser(unstampDetailPage(hit.page));
      }
    } else if (isCacheablePage) {
      const hit = await cache.match(key);
      if (hit) return forBrowser(hit);
    }

    const res = isSitemap
      ? await generateSitemap(env)
      : await serverEntry.fetch(
          ...([page, ...args.slice(1)] as unknown as typeof args)
        );

    const contentType = res.headers.get("content-type") ?? "";
    if (!isSitemap && !contentType.includes("text/html")) return res;

    const next = new Response(res.body, res);
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      next.headers.set(name, value);
    }
    next.headers.set("Link", LINK_HEADER);
    // Pairs with the markdown branch above: these URLs vary on Accept, so the
    // HTML variant must say so too or a cache can hand it to an agent that
    // asked for markdown.
    next.headers.set("Vary", "Accept, Accept-Encoding");

    if (isCacheablePage && next.status === 200) {
      next.headers.set(
        "Cache-Control",
        isCacheableIndex
          ? `public, max-age=${HOME_CACHE_SECONDS}, stale-while-revalidate=${HOME_SWR_SECONDS}`
          : `public, max-age=${DETAIL_CACHE_SECONDS}`
      );
      const copy = next.clone();
      const write = cache.put(
        key,
        isDetail
          ? stampDetailPage(copy, currentDataVersion, await fontVersion())
          : copy
      );
      if (ctx?.waitUntil) ctx.waitUntil(write);
      return forBrowser(next);
    }
    return next;
  },
};
