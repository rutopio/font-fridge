import { createHash } from "node:crypto";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import path from "node:path";
import { detailPageVersion } from "../src/lib/fonts/page-version.ts";
import { ROOT, r2Get, r2Put, sha256File } from "./lib/r2.mjs";

const PUBLIC = path.join(ROOT, "public");
const SCRATCH = path.join(ROOT, ".r2-tmp");

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(file) : [file];
  });
}

function generatedFiles() {
  const names = [
    "catalog.json",
    "catalog-manifest.json",
    "catalog-first.json",
    "catalog-slim.json",
    "designer-index.json",
    "glyph-index.json",
    "llms.txt",
  ];
  return [
    ...names.map((name) => path.join(PUBLIC, name)),
    ...walk(path.join(PUBLIC, "catalog")),
    ...walk(path.join(PUBLIC, "catalog-v")),
  ];
}

function readIds(file) {
  if (!file) return [];
  if (!existsSync(file)) throw new Error(`snapshot ids file missing: ${file}`);
  return readFileSync(file, "utf8").split(/\s+/).filter(Boolean);
}

function contentType(name) {
  if (name.endsWith(".png")) return "image/png";
  if (name.endsWith(".txt")) return "text/plain; charset=utf-8";
  return "application/json; charset=utf-8";
}

function readPreviousIndex(site) {
  if (!site?.index) return {};
  const file = path.join(SCRATCH, "site-index-previous.json");
  r2Get(site.index.key, file);
  if (sha256File(file) !== site.index.sha256) {
    throw new Error("previous site index checksum mismatch");
  }
  const index = JSON.parse(readFileSync(file, "utf8"));
  return index.entries ?? {};
}

/** Publish a random-access data pack; the caller switches latest.json last. */
export async function publishSiteSnapshot(previousSite, { full, idsFile }) {
  process.env.VITE_SITE_URL ??= "https://font.chingru.com";
  const { genCatalog } = await import("./gen-catalog.mjs");
  const { genFacets } = await import("./gen-facets.mjs");
  const { genGlyphIndex } = await import("./gen-glyph-index.mjs");
  const { genSitemap } = await import("./gen-sitemap.mjs");
  await genCatalog();
  await genFacets();
  await genGlyphIndex();
  await genSitemap();

  mkdirSync(SCRATCH, { recursive: true });
  const reseed = full || !previousSite;
  const previous = readPreviousIndex(previousSite);
  const files = generatedFiles();
  if (reseed) {
    files.push(...walk(path.join(PUBLIC, "og")));
    files.push(...walk(path.join(PUBLIC, "glyphs")));
  } else {
    const defaultOg = path.join(PUBLIC, "og", "_default.png");
    if (existsSync(defaultOg)) files.push(defaultOg);
    for (const id of readIds(idsFile)) {
      for (const [dir, ext] of [
        ["og", "png"],
        ["glyphs", "json"],
      ]) {
        const file = path.join(PUBLIC, dir, `${id}.${ext}`);
        if (existsSync(file)) files.push(file);
      }
    }
  }

  const byPath = new Map();
  for (const file of files) {
    if (!existsSync(file)) throw new Error(`snapshot file missing: ${file}`);
    const name = `/${path.relative(PUBLIC, file).split(path.sep).join("/")}`;
    byPath.set(name, file);
  }

  const packFile = path.join(SCRATCH, "site-pack.bin");
  const fd = openSync(packFile, "w");
  // Keep historical hashed catalog URLs valid for browsers holding an older
  // catalog-manifest.json across a snapshot switch.
  const next = reseed
    ? Object.fromEntries(
        Object.entries(previous).filter(([name]) =>
          name.startsWith("/catalog-v/")
        )
      )
    : { ...previous };
  for (const name of Object.keys(next)) {
    if (name.startsWith("/catalog/") && !byPath.has(name)) delete next[name];
  }
  const changed = [];
  let offset = 0;
  try {
    for (const [name, file] of [...byPath].sort(([a], [b]) =>
      a.localeCompare(b)
    )) {
      const bytes = readFileSync(file);
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      if (!reseed && previous[name]?.sha256 === sha256) continue;
      let written = 0;
      while (written < bytes.length) {
        written += writeSync(
          fd,
          bytes,
          written,
          bytes.length - written,
          offset + written
        );
      }
      changed.push({
        name,
        offset,
        length: bytes.length,
        sha256,
        contentType: contentType(name),
        ...(name.startsWith("/catalog/")
          ? { page: detailPageVersion(bytes.toString("utf8")) }
          : {}),
      });
      offset += bytes.length;
    }
  } finally {
    closeSync(fd);
  }

  if (!changed.length && previousSite) {
    console.log("[snapshot] generated site assets unchanged");
    return previousSite;
  }
  if (!changed.length) throw new Error("site snapshot contains no files");

  const packSha = sha256File(packFile);
  const packKey = `site-packs/${packSha.slice(0, 16)}.bin`;
  r2Put(packKey, packFile);
  for (const entry of changed) next[entry.name] = { ...entry, key: packKey };
  const indexBytes = Buffer.from(JSON.stringify({ version: 1, entries: next }));
  const indexFile = path.join(SCRATCH, "site-index.json");
  writeFileSync(indexFile, indexBytes);
  const indexSha = createHash("sha256").update(indexBytes).digest("hex");
  const indexKey = `site-indexes/${indexSha.slice(0, 16)}.json`;
  r2Put(indexKey, indexFile);
  console.log(
    `[snapshot] ${changed.length} changed files, ${statSync(packFile).size} bytes`
  );
  return {
    index: { key: indexKey, sha256: indexSha, bytes: indexBytes.length },
  };
}
