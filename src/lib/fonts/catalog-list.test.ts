import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  type CatalogList,
  decodeCatalogList,
  encodeCatalogList,
  LIST_OMITTED_FIELDS,
} from "./catalog-list";
import type { FontRecord } from "./types";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const read = <T>(rel: string) =>
  JSON.parse(readFileSync(path.join(ROOT, rel), "utf8")) as T;

const without = (font: FontRecord, fields: readonly string[]) =>
  Object.fromEntries(
    Object.entries(font).filter(([field]) => !fields.includes(field))
  );

describe("catalog list codec", () => {
  it("round-trips every listed field of the sample catalog", () => {
    const fonts = read<FontRecord[]>("src/data/fonts.sample.json");
    const wire = JSON.stringify(encodeCatalogList(fonts, "/full.json"));
    expect(decodeCatalogList(JSON.parse(wire))).toEqual(
      fonts.map((f) => without(f, LIST_OMITTED_FIELDS))
    );
  });

  it("keeps absent, null and empty values distinct", () => {
    const fonts = [
      { id: "a", languages: [], tags: {}, specimen: null },
      { id: "b", languages: ["en_Latn"], tags: { "/Sans/X": 5 } },
      { id: "c", languages: null, tags: null, specimen: "" },
      { id: "d" },
    ] as unknown as FontRecord[];
    const wire = JSON.stringify(encodeCatalogList(fonts, "/full.json"));
    expect(decodeCatalogList(JSON.parse(wire))).toStrictEqual(fonts);
  });

  it("rejects an unknown format", () => {
    const list = encodeCatalogList([], "/full.json");
    expect(() =>
      decodeCatalogList({ ...list, format: 2 } as unknown as CatalogList)
    ).toThrow();
  });
});

const manifest = existsSync(path.join(ROOT, "public/catalog-manifest.json"))
  ? read<{ list?: string }>("public/catalog-manifest.json")
  : {};

describe.skipIf(!manifest.list)("generated catalog list", () => {
  it("matches the full catalog it points at", () => {
    const list = read<CatalogList>(`public${manifest.list}`);
    const full = read<FontRecord[]>(`public${list.full}`);
    expect(
      decodeCatalogList(list).map((f) => without(f, ["specimenCovered"]))
    ).toEqual(full.map((f) => without(f, LIST_OMITTED_FIELDS)));
  });
});
