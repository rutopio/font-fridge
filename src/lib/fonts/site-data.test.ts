import { describe, expect, it } from "vitest";
import { siteAssetFetch, siteVersion } from "./site-data";

function fixture(withSnapshot = true) {
  const pack = new TextEncoder().encode('before{"id":"roboto"}after');
  const entry = {
    key: "site-packs/test.bin",
    offset: 6,
    length: 15,
    sha256: "test-sha",
    contentType: "application/json; charset=utf-8",
  };
  const manifest = {
    fonts: { sha256: "font-version" },
    ...(withSnapshot
      ? {
          site: {
            index: { key: "site-indexes/test.json", sha256: "index-sha" },
          },
        }
      : {}),
  };
  const index = { entries: { "/catalog/roboto.json": entry } };
  const fallback = new Response("static fallback");
  const env = {
    FONT_DATA: {
      get: async (
        key: string,
        options?: { range?: { offset: number; length: number } }
      ) => {
        if (key === "manifest/latest.json") {
          return { body: new Response(JSON.stringify(manifest)).body };
        }
        if (key === "site-indexes/test.json") {
          return { body: new Response(JSON.stringify(index)).body };
        }
        if (key === entry.key) {
          const range = options?.range;
          const bytes = range
            ? pack.slice(range.offset, range.offset + range.length)
            : pack;
          return { body: new Response(bytes).body };
        }
        return null;
      },
    },
    ASSETS: { fetch: async () => fallback.clone() },
  } as unknown as Env;
  return { env, fallback };
}

describe("site snapshot reads", () => {
  it("reads an indexed byte range and exposes its version", async () => {
    const { env } = fixture();
    const res = await siteAssetFetch(
      new Request("https://font.chingru.com/catalog/roboto.json"),
      env
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('{"id":"roboto"}');
    expect(res.headers.get("ETag")).toBe('"test-sha"');
    expect(await siteVersion(env)).toBe("index-sha");
  });

  it("returns 404 for a path absent from the current snapshot", async () => {
    const { env } = fixture();
    const res = await siteAssetFetch(
      new Request("https://font.chingru.com/catalog/removed.json"),
      env
    );
    expect(res.status).toBe(404);
  });

  it("uses deployed assets before the first snapshot is published", async () => {
    const { env } = fixture(false);
    const res = await siteAssetFetch(
      new Request("https://font.chingru.com/catalog/roboto.json"),
      env
    );
    expect(await res.text()).toBe("static fallback");
  });
});
