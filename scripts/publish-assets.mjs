import { appendFileSync, existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import {
  ROOT,
  r2GetManifest,
  r2Put,
  r2PutManifest,
  sha256File,
} from "./lib/r2.mjs";
import { makeTar } from "./lib/tar.mjs";
import { publishSiteSnapshot } from "./publish-site-snapshot.mjs";

const FONTS_JSON = path.join(ROOT, "src/data/fonts.json");
const GLYPHS_DIR = path.join(ROOT, "public/glyphs");
const OG_DIR = path.join(ROOT, "public/og");
const SCRATCH = path.join(ROOT, ".r2-tmp");

function today() {
  return new Date().toISOString().slice(0, 10).replace(/-/g, "");
}

function putFontsVersion(previous) {
  const sha256 = sha256File(FONTS_JSON);
  if (previous?.sha256 === sha256) return previous;
  const key = `fonts/${sha256.slice(0, 16)}.json`;
  r2Put(key, FONTS_JSON);
  const entry = {
    key,
    date: today(),
    sha256,
    bytes: statSync(FONTS_JSON).size,
  };
  console.log(`[publish] uploaded ${key} (${entry.bytes} bytes)`);
  return entry;
}

function putBaseTarball(dir, prefix, previous) {
  const tarPath = path.join(SCRATCH, `${prefix}.tar.gz`);
  const count = makeTar(dir, tarPath);
  const sha256 = sha256File(tarPath);
  if (previous?.sha256 === sha256) return previous;
  const key = `${prefix}/${sha256.slice(0, 16)}.tar.gz`;
  r2Put(key, tarPath);
  console.log(`[publish] uploaded ${key} (${count} files)`);
  return { key, sha256, count };
}

function readIds(file) {
  if (!file) return [];
  if (!existsSync(file)) throw new Error(`ids file missing: ${file}`);
  return [...new Set(readFileSync(file, "utf8").split(/\s+/).filter(Boolean))];
}

function deltaId(entry) {
  if (typeof entry === "string")
    return path.basename(entry).replace(/\.[^.]+$/, "");
  return entry.id;
}

function putDeltas(previous, ids, dir, prefix, extension) {
  const byId = new Map(
    (previous ?? []).map((entry) => [deltaId(entry), entry])
  );
  for (const id of ids) {
    if (!/^[a-z0-9_-]+$/.test(id))
      throw new Error(`invalid ${prefix} id: ${id}`);
    const file = path.join(dir, `${id}.${extension}`);
    if (!existsSync(file))
      throw new Error(`missing generated ${prefix} file: ${file}`);
    const sha256 = sha256File(file);
    const old = byId.get(id);
    if (typeof old !== "string" && old?.sha256 === sha256) continue;
    const key = `${prefix}-delta/${id}/${sha256.slice(0, 16)}.${extension}`;
    r2Put(key, file);
    byId.set(id, { id, key, sha256 });
    console.log(`[publish] uploaded ${key}`);
  }
  return [...byId.values()].sort((a, b) =>
    deltaId(a).localeCompare(deltaId(b))
  );
}

function assertFullAssets() {
  const published = [...publishedIds()];
  for (const [dir, extension] of [
    [OG_DIR, "png"],
    [GLYPHS_DIR, "json"],
  ]) {
    const missing = published.filter(
      (id) => !existsSync(path.join(dir, `${id}.${extension}`))
    );
    if (missing.length) {
      throw new Error(
        `full harvest is missing ${missing.length} ${extension} assets: ${missing.slice(0, 10).join(", ")}`
      );
    }
  }
}

function publishedIds() {
  const records = JSON.parse(readFileSync(FONTS_JSON, "utf8"));
  return new Set(records.filter((r) => r.isPublished).map((r) => r.id));
}

function publishResult(previous, next) {
  const changed = JSON.stringify(previous) !== JSON.stringify(next);
  if (changed) r2PutManifest(next);
  else console.log("[publish] no asset changes; manifest unchanged");
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed}\n`);
  }
}

async function seed() {
  assertFullAssets();
  const fonts = putFontsVersion();
  const glyphs = putBaseTarball(GLYPHS_DIR, "glyphs");
  const ogBase = putBaseTarball(OG_DIR, "og");
  const site = await publishSiteSnapshot(null, { full: true });
  publishResult(null, {
    version: 2,
    fonts,
    glyphs: { ...glyphs, deltas: [] },
    og: { base: ogBase, deltas: [] },
    site,
  });
}

async function daily(ogIdsFile, glyphIdsFile) {
  const previous = r2GetManifest();
  if (!previous.site) assertFullAssets();
  const fonts = putFontsVersion(previous.fonts);
  const published = publishedIds();
  const activeIds = (file) => readIds(file).filter((id) => published.has(id));
  const ogDeltas = putDeltas(
    previous.og.deltas,
    activeIds(ogIdsFile),
    OG_DIR,
    "og",
    "png"
  );
  const glyphDeltas = putDeltas(
    previous.glyphs.deltas,
    activeIds(glyphIdsFile),
    GLYPHS_DIR,
    "glyphs",
    "json"
  );
  const site = await publishSiteSnapshot(previous.site, {
    full: false,
    idsFile: ogIdsFile,
  });
  publishResult(previous, {
    ...previous,
    version: 2,
    fonts,
    glyphs: { ...previous.glyphs, deltas: glyphDeltas },
    og: { ...previous.og, deltas: ogDeltas },
    site,
  });
}

async function full() {
  const previous = r2GetManifest();
  assertFullAssets();
  const fonts = putFontsVersion(previous.fonts);
  const glyphs = putBaseTarball(GLYPHS_DIR, "glyphs", previous.glyphs);
  const ogBase = putBaseTarball(OG_DIR, "og", previous.og.base);
  const site = await publishSiteSnapshot(previous.site, { full: true });
  publishResult(previous, {
    ...previous,
    version: 2,
    fonts,
    glyphs: { ...glyphs, deltas: [] },
    og: { base: ogBase, deltas: [] },
    site,
  });
}

const args = process.argv.slice(2);
const value = (name) =>
  args.find((a) => a.startsWith(`${name}=`))?.slice(name.length + 1);

if (args.includes("--seed")) await seed();
else if (args.includes("--daily"))
  await daily(value("--og-ids"), value("--glyph-ids"));
else if (args.includes("--full")) await full();
else {
  console.error(
    "usage: publish-assets.mjs --seed | --daily [--og-ids=<file>] [--glyph-ids=<file>] | --full"
  );
  process.exit(2);
}
