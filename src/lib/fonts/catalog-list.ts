// Compact catalog for the list page. scripts/gen-catalog.mjs encodes it and the
// browser decodes it, so this file must stay free of `@/` imports.
import type { FontRecord } from "./types";

/** Read only by the detail page and the CSV export, which load full records. */
export const LIST_OMITTED_FIELDS = [
  "charCount",
  "createdMs",
  "firstCommitDate",
  "isBrandFont",
  "isOpenSource",
  "lastModifiedApi",
  "modifiedMs",
  "panose",
  "primaryScript",
  "primaryTtf",
  "specimenTiers",
  "upstreamAnyDate",
  "upstreamNewestTag",
  "upstreamPushedAt",
  "upstreamRepoKey",
  "version",
  "versionString",
] as const;

type Row = Record<string, unknown>;

/** Distinct values plus, per font, an index into them (-1 = field absent). */
interface Column {
  values: unknown[];
  index: number[];
}

export interface CatalogList {
  format: 1;
  /** Path of the full catalog generated from the same dataset. */
  full: string;
  count: number;
  /** `languages` values are positions in this table; `tags` keys likewise. */
  languages: string[];
  tags: string[];
  columns: Record<string, Column>;
}

function toColumn(cells: unknown[]): Column {
  const positions = new Map<string, number>();
  const values: unknown[] = [];
  const index = cells.map((cell) => {
    if (cell === undefined) return -1;
    const key = JSON.stringify(cell);
    let at = positions.get(key);
    if (at === undefined) {
      at = values.length;
      positions.set(key, at);
      values.push(cell);
    }
    return at;
  });
  return { values, index };
}

function tableOf(names: string[]) {
  const table = [...new Set(names)].sort();
  const position = new Map(table.map((name, i) => [name, i]));
  return { table, at: (name: string) => position.get(name) as number };
}

function mapValues<T>(column: Column | undefined, map: (value: T) => unknown) {
  if (!column) return;
  column.values = column.values.map((v) => (v === null ? null : map(v as T)));
}

export function encodeCatalogList(
  fonts: FontRecord[],
  full: string
): CatalogList {
  const omitted = new Set<string>(LIST_OMITTED_FIELDS);
  const rows = fonts as unknown as Row[];
  const fields = [...new Set(rows.flatMap(Object.keys))].filter(
    (field) => !omitted.has(field)
  );
  const languages = tableOf(fonts.flatMap((f) => f.languages ?? []));
  const tags = tableOf(fonts.flatMap((f) => Object.keys(f.tags ?? {})));
  const columns = Object.fromEntries(
    fields.map((field) => [field, toColumn(rows.map((row) => row[field]))])
  );
  mapValues<string[]>(columns.languages, (names) => names.map(languages.at));
  mapValues<Record<string, number>>(columns.tags, (scores) =>
    Object.entries(scores).flatMap(([tag, score]) => [tags.at(tag), score])
  );
  return {
    format: 1,
    full,
    count: fonts.length,
    languages: languages.table,
    tags: tags.table,
    columns,
  };
}

/** Equal field values are shared between records; treat them as read-only. */
export function decodeCatalogList(list: CatalogList): FontRecord[] {
  if (list.format !== 1) throw new Error("unsupported catalog list format");
  const rows: Row[] = Array.from({ length: list.count }, () => ({}));
  for (const [field, { values, index }] of Object.entries(list.columns)) {
    const column = { values, index };
    if (field === "languages") {
      mapValues<number[]>(column, (ids) => ids.map((id) => list.languages[id]));
    } else if (field === "tags") {
      mapValues<number[]>(column, (pairs) => {
        const scores: Record<string, number> = {};
        for (let i = 0; i < pairs.length; i += 2) {
          scores[list.tags[pairs[i]]] = pairs[i + 1];
        }
        return scores;
      });
    }
    for (let i = 0; i < rows.length; i++) {
      if (index[i] >= 0) rows[i][field] = column.values[index[i]];
    }
  }
  return rows as unknown as FontRecord[];
}
