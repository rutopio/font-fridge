import { appendFileSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { ROOT, r2Get, r2GetManifest, sha256File } from "./lib/r2.mjs";
import { extractTar } from "./lib/tar.mjs";

function verify(file, expected, label) {
  const got = sha256File(file);
  if (got !== expected) {
    throw new Error(
      `${label} sha256 mismatch: manifest ${expected} got ${got}`
    );
  }
}

const FONTS_JSON = path.join(ROOT, "src/data/fonts.json");
const GLYPHS_DIR = path.join(ROOT, "public/glyphs");
const OG_DIR = path.join(ROOT, "public/og");
const SCRATCH = path.join(ROOT, ".r2-tmp");
// Hundreds of deltas means the base tarball is stale. The monthly full harvest
// folds them back into the base before builds hit this limit.
const MAX_DELTAS = 300;
// A full harvest can fold an over-full delta list into fresh base tarballs.
const ALLOW_MANY_DELTAS = process.argv.includes("--allow-many-deltas");
// A daily harvest needs the previous dataset and glyph coverage index input.
// Existing site snapshots avoid restoring the full OG bundle each day.
const FONTS_ONLY = process.argv.includes("--fonts-only");
const FOR_HARVEST = process.argv.includes("--for-harvest");

const manifest = r2GetManifest();
if (FOR_HARVEST && process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, `bootstrap=${!manifest.site}\n`);
}
mkdirSync(SCRATCH, { recursive: true });

r2Get(manifest.fonts.key, FONTS_JSON);
verify(FONTS_JSON, manifest.fonts.sha256, "fonts.json");
console.log(`[sync] fonts.json <- ${manifest.fonts.key} (verified)`);

if (!FONTS_ONLY) {
  {
    const tar = path.join(SCRATCH, "glyphs.tar.gz");
    r2Get(manifest.glyphs.key, tar);
    verify(tar, manifest.glyphs.sha256, "glyphs.tar.gz");
    rmSync(GLYPHS_DIR, { recursive: true, force: true });
    extractTar(tar, GLYPHS_DIR);
    const glyphDeltas = manifest.glyphs.deltas ?? [];
    if (!ALLOW_MANY_DELTAS && glyphDeltas.length > MAX_DELTAS) {
      throw new Error(
        `manifest carries ${glyphDeltas.length} glyph deltas; run a full harvest`
      );
    }
    for (const entry of glyphDeltas) {
      const id = entry.id;
      if (!/^[a-z0-9_-]+$/.test(id)) {
        throw new Error(`invalid glyph delta id: ${id}`);
      }
      const file = path.join(GLYPHS_DIR, `${id}.json`);
      r2Get(entry.key, file);
      verify(file, entry.sha256, `glyph delta ${id}`);
    }
    console.log(
      `[sync] public/glyphs <- ${manifest.glyphs.key} + ${glyphDeltas.length} deltas (verified)`
    );
  }

  if (!FOR_HARVEST || !manifest.site) {
    const tar = path.join(SCRATCH, "og.tar.gz");
    r2Get(manifest.og.base.key, tar);
    verify(tar, manifest.og.base.sha256, "og.tar.gz");
    rmSync(OG_DIR, { recursive: true, force: true });
    extractTar(tar, OG_DIR);
    console.log(`[sync] public/og <- ${manifest.og.base.key} (verified)`);
    const deltas = manifest.og.deltas ?? [];
    if (!ALLOW_MANY_DELTAS && deltas.length > MAX_DELTAS) {
      throw new Error(
        `manifest carries ${deltas.length} OG deltas (limit ${MAX_DELTAS}). ` +
          "The delta channel is for the handful of cards a daily run adds; this " +
          "many means the base tarball is stale. Run the full harvest to reseed it."
      );
    }
    deltas.forEach((entry, i) => {
      // v1 manifests store mutable keys as strings; v2 stores immutable keys and
      // checksums. Keep the old form readable until the next monthly reseed.
      const key = typeof entry === "string" ? entry : entry.key;
      const id =
        typeof entry === "string" ? path.basename(entry, ".png") : entry.id;
      if (!/^[a-z0-9_-]+$/.test(id)) {
        throw new Error(`invalid OG delta id: ${id}`);
      }
      const file = path.join(OG_DIR, `${id}.png`);
      r2Get(key, file);
      if (typeof entry !== "string") {
        verify(file, entry.sha256, `OG delta ${id}`);
      }
      if ((i + 1) % 25 === 0) {
        console.log(`[sync] OG deltas ${i + 1}/${deltas.length}`);
      }
    });
    if (deltas.length) console.log(`[sync] applied ${deltas.length} OG deltas`);
  }
}

console.log("[sync] done");
