import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import opentype from "opentype.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = resolve(ROOT, "public/og");
const FONTS_JSON = resolve(ROOT, "src/data/fonts.json");
const TTF_CACHE = resolve(ROOT, "scripts/harvester/ttf_cache");
const CACHE_LICENSES = ["ofl", "apache", "ufl"];

const W = 1200;
const H = 630;

const BG = "#ffffff";
const FG = "#202020";
// LogoIcon mark colors as sRGB; resvg can't resolve CSS var().
const MARK_BG = "#1c1917";
const MARK_FG = "#fafaf9";
const WORDMARK_FG = "#0a0a0a";

const PAD_X = 80;
const TITLE_TOP = 206;
const TITLE_BASELINE = 268;
const TITLE_MAX_SIZE = 120;
const TITLE_LINE_GAP = 0.18;
const TITLE_MAX_LINES = 3;

// Old UA to get .ttf instead of .woff2 (opentype.js can't decompress woff2).
const UA = "Mozilla/4.0";

const WORDMARK = "FontFridge";

// Keep in sync with src/components/logo-icon.tsx.
const ICON_PATHS = [
  "M5 10V2.6C5 2.26863 5.26863 2 5.6 2H18.4C18.7314 2 19 2.26863 19 2.6V10M5 10V21.4C5 21.7314 5.26863 22 5.6 22H18.4C18.7314 22 19 21.7314 19 21.4V10M5 10H19",
  "M10 6L9 6",
  "M10 14L9 14",
];

// Filled square mark matching LogoIcon; strokeWidth tunable because fill reads heavier.
function markSquare(x, y, size, strokeWidth) {
  const s = size / 24;
  return (
    `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${s.toFixed(4)})">` +
    `<rect width="24" height="24" rx="5.25" fill="${MARK_BG}"/>` +
    `<g transform="translate(4 4) scale(0.667)" fill="none" stroke="${MARK_FG}" ` +
    `stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">` +
    ICON_PATHS.map((d) => `<path d="${d}"/>`).join("") +
    `</g></g>`
  );
}

const PAPER_MONO_B64 = readFileSync(
  resolve(ROOT, "public/fonts/paper-mono.woff2")
).toString("base64");
const HOST_GROTESK_B64 = readFileSync(
  resolve(ROOT, "public/fonts/host-grotesk.woff2")
).toString("base64");
const FONT_FACE =
  `@font-face{font-family:'Paper Mono';` +
  `src:url(data:font/woff2;base64,${PAPER_MONO_B64}) format('woff2');}` +
  `@font-face{font-family:'Host Grotesk';` +
  `src:url(data:font/woff2;base64,${HOST_GROTESK_B64}) format('woff2');}`;

async function fontUrl(family, text) {
  const fam = family.trim().replace(/\s+/g, "+");
  const q = text ? `&text=${encodeURIComponent(text)}` : "";
  const css = await fetch(
    `https://fonts.googleapis.com/css2?family=${fam}&display=block${q}`,
    { headers: { "User-Agent": UA } }
  ).then((r) => r.text());
  const m =
    css.match(
      /url\((https:[^)]+)\)\s*format\(['"](?:truetype|opentype)['"]\)/
    ) || css.match(/url\((https:[^)]+\.(?:ttf|otf))\)/);
  if (!m) throw new Error(`no ttf url for ${family}\n${css.slice(0, 200)}`);
  return m[1];
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Prefer TTF from ttf_cache/ to avoid network round trips.
function cachedFont(family) {
  const slug = family.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const lic of CACHE_LICENSES) {
    const dir = resolve(TTF_CACHE, lic, slug);
    if (!existsSync(dir)) continue;
    const files = readdirSync(dir).filter((f) => f.endsWith(".ttf"));
    if (files.length === 0) continue;
    // Prefer variable file > -Regular > shortest name.
    const upright = files.filter((f) => !/italic/i.test(f));
    const pool = upright.length > 0 ? upright : files;
    const rank = (f) =>
      f.includes("[") ? 0 : /-Regular\.ttf$/i.test(f) ? 1 : 2;
    pool.sort((a, b) => rank(a) - rank(b) || a.length - b.length);
    const buf = readFileSync(resolve(dir, pool[0]));
    return opentype.parse(
      buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
    );
  }
  return null;
}

async function loadFont(family, text, tries = 3) {
  try {
    const hit = cachedFont(family);
    if (hit) return hit;
  } catch {}

  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const url = await fontUrl(family, text);
      const buf = Buffer.from(
        await fetch(url, { headers: { "User-Agent": UA } }).then((r) =>
          r.arrayBuffer()
        )
      );
      return opentype.parse(
        buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
      );
    } catch (err) {
      last = err;
      if (i < tries - 1) await sleep(500 * (i + 1));
    }
  }
  throw last;
}

function escapeXml(value) {
  return value.replace(/[<>&'"]/g, (character) => {
    const entities = {
      "<": "&lt;",
      ">": "&gt;",
      "&": "&amp;",
      "'": "&apos;",
      '"': "&quot;",
    };
    return entities[character];
  });
}

function wrapTitle(text, measure, maxWidth) {
  const lines = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (measure(candidate) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const character of word) {
      if (line && measure(line + character) > maxWidth) {
        lines.push(line);
        line = "";
      }
      line += character;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function titleLayout(text, measureAtSize, heightAtSize) {
  let size = TITLE_MAX_SIZE;
  let lines;
  do {
    lines = wrapTitle(text, (line) => measureAtSize(line, size), W - PAD_X * 2);
    if (
      lines.length <= TITLE_MAX_LINES &&
      heightAtSize(lines, size) <= H - TITLE_TOP - 36
    )
      break;
    size -= 4;
  } while (size >= 64);
  return { lines, size };
}

function headlineText(font, text) {
  const { lines, size } = titleLayout(
    text,
    (line, fontSize) => font.getAdvanceWidth(line, fontSize),
    (candidate, fontSize) =>
      candidate.reduce(
        (height, line) => {
          const bounds = font.getPath(line, 0, 0, fontSize).getBoundingBox();
          return height + bounds.y2 - bounds.y1;
        },
        (candidate.length - 1) * fontSize * TITLE_LINE_GAP
      )
  );
  let top = TITLE_TOP;
  return lines
    .map((line) => {
      const path = font.getPath(line, 0, 0, size);
      const bounds = path.getBoundingBox();
      const tx = PAD_X - bounds.x1;
      const ty = top - bounds.y1;
      top += bounds.y2 - bounds.y1 + size * TITLE_LINE_GAP;
      return `<path transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)})" d="${path.toPathData(2)}" fill="${FG}"/>`;
    })
    .join("");
}

function headlineFallback(text) {
  const { lines, size } = titleLayout(
    text,
    (line, fontSize) =>
      [...line].reduce(
        (sum, character) =>
          sum + ((character.codePointAt(0) ?? 0) > 255 ? 1 : 0.65),
        0
      ) * fontSize,
    (candidate, fontSize) =>
      candidate.length * fontSize +
      (candidate.length - 1) * fontSize * TITLE_LINE_GAP
  );
  return lines
    .map(
      (line, index) =>
        `<text x="${PAD_X}" y="${TITLE_BASELINE + index * size * (1 + TITLE_LINE_GAP)}" font-family="Host Grotesk" font-size="${size}" font-weight="600" fill="${FG}">${escapeXml(line)}</text>`
    )
    .join("");
}

function brandHeader() {
  const icon = markSquare(PAD_X, 78, 44, 1.75);
  const word =
    `<text x="146" y="118" font-family="Paper Mono" font-size="40" ` +
    `fill="${WORDMARK_FG}">${WORDMARK}</text>`;
  return icon + word;
}

function card(inner) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<defs><style>${FONT_FACE}</style></defs>` +
    `<rect width="${W}" height="${H}" fill="${BG}"/>` +
    inner +
    `</svg>`
  );
}

function toPng(svg) {
  return new Resvg(svg, { fitTo: { mode: "width", value: W } })
    .render()
    .asPng();
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(
    resolve(OUT_DIR, "_default.png"),
    toPng(card(brandHeader() + headlineFallback("Explore fonts")))
  );
  console.log("wrote _default.png");

  const force = process.argv.includes("--force");
  const idsArg = process.argv.find((a) => a.startsWith("--ids="));
  const onlyIds = idsArg
    ? new Set(
        readFileSync(idsArg.slice("--ids=".length), "utf8")
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean)
      )
    : null;
  const forceAll = force || onlyIds !== null;
  const fonts = JSON.parse(readFileSync(FONTS_JSON, "utf8")).filter(
    (f) => f.isPublished && f.name && (!onlyIds || onlyIds.has(f.id))
  );
  const failed = [];
  let ok = 0;
  let skipped = 0;

  for (let n = 0; n < fonts.length; n++) {
    const { id, name } = fonts[n];
    if (!forceAll && existsSync(resolve(OUT_DIR, `${id}.png`))) {
      skipped++;
      continue;
    }
    if (n % 100 === 0) console.log(`  …${n}/${fonts.length}`);
    try {
      const font = await loadFont(name, name);
      const nameSvg = headlineText(font, name);
      writeFileSync(
        resolve(OUT_DIR, `${id}.png`),
        toPng(card(brandHeader() + nameSvg))
      );
      ok++;
    } catch (err) {
      try {
        const nameSvg = headlineFallback(name);
        writeFileSync(
          resolve(OUT_DIR, `${id}.png`),
          toPng(card(brandHeader() + nameSvg))
        );
        failed.push({
          id,
          name,
          reason: String(err).slice(0, 100),
          fellBack: true,
        });
      } catch (err2) {
        failed.push({
          id,
          name,
          reason: String(err2).slice(0, 100),
          fellBack: false,
        });
      }
    }
  }

  console.log(
    `wrote ${ok} font cards in their own face` +
      (skipped ? ` (skipped ${skipped} existing)` : "")
  );
  if (failed.length) {
    console.log(`\n${failed.length} needed fallback or failed:`);
    for (const f of failed) {
      console.log(
        `  ${f.fellBack ? "[fallback]" : "[FAILED]  "} ${f.id}: ${f.reason}`
      );
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
