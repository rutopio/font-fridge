import { describe, expect, it } from "vitest";
import { detailPageVersion } from "./page-version";

const version = (over: object) =>
  detailPageVersion(
    JSON.stringify({
      id: "roboto",
      about: "x",
      popularityRank: 1,
      trendingRank: 9,
      ...over,
    })
  );

describe("detailPageVersion", () => {
  it("ignores the daily ranks", () => {
    expect(version({ popularityRank: 2, trendingRank: null })).toBe(
      version({})
    );
  });

  it("changes with anything a detail page shows", () => {
    expect(version({ about: "y" })).not.toBe(version({}));
    expect(version({ siblingsByDesigner: { A: [] } })).not.toBe(version({}));
  });
});
