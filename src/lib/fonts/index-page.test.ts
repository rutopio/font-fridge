import { describe, expect, it } from "vitest";
import { sharedIndexSearch } from "./index-page";

describe("sharedIndexSearch", () => {
  it("treats unknown parameters as the default list", () => {
    expect(sharedIndexSearch("")).toBe("");
    expect(sharedIndexSearch("?utm_source=news&fbclid=abc")).toBe("");
    expect(sharedIndexSearch("?q=")).toBe("");
  });

  it("maps every filtered list to one page", () => {
    for (const search of [
      "?q=noto",
      "?designer=Google&category=Serif",
      "?weight=400",
      "?sort=name",
      "?q=%E0%A4%A",
    ]) {
      expect(sharedIndexSearch(search)).toBe("?sort=popularity");
    }
  });

  it("keeps the favorites view separate", () => {
    const favorites = "?fav=%221%22";
    expect(sharedIndexSearch(favorites)).toBe(favorites);
    expect(sharedIndexSearch("?q=noto&fav=%221%22")).toBe(favorites);
  });
});
