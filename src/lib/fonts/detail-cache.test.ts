import { describe, expect, it, vi } from "vitest";
import {
  matchDetailPage,
  stampDetailPage,
  unstampDetailPage,
} from "./detail-cache";

const key = new Request("https://font.chingru.com/detail/roboto");
const cacheWith = (page?: Response) =>
  ({ match: async () => page?.clone() }) as unknown as Cache;
const stored = () => stampDetailPage(new Response("page"), "data-1", "font-1");

describe("matchDetailPage", () => {
  it("serves a page from the current data without reading the index", async () => {
    const pageVersion = vi.fn();
    const hit = await matchDetailPage(
      cacheWith(stored()),
      key,
      "data-1",
      pageVersion
    );
    expect(hit?.restamped).toBeNull();
    expect(pageVersion).not.toHaveBeenCalled();
  });

  it("keeps an unchanged font's page across a data update", async () => {
    const hit = await matchDetailPage(
      cacheWith(stored()),
      key,
      "data-2",
      async () => "font-1"
    );
    expect(await hit?.page.text()).toBe("page");
    const restamped = hit?.restamped as Response;
    const later = await matchDetailPage(
      cacheWith(restamped),
      key,
      "data-2",
      async () => null
    );
    expect(await later?.page.text()).toBe("page");
  });

  it.each([
    ["changed", "font-2"],
    ["removed", null],
  ])("drops the page of a %s font", async (_, version) => {
    const hit = await matchDetailPage(
      cacheWith(stored()),
      key,
      "data-2",
      async () => version
    );
    expect(hit).toBeNull();
  });

  it("drops a page whose font version was unknown", async () => {
    const page = stampDetailPage(new Response("page"), "data-1", null);
    expect(
      await matchDetailPage(cacheWith(page), key, "data-2", async () => null)
    ).toBeNull();
  });

  it("hides the stamps from browsers", () => {
    expect([...unstampDetailPage(stored()).headers.keys()]).toEqual([
      "content-type",
    ]);
  });
});
