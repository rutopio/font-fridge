<div align="center">

# FontFridge

▌　[https://font.chingru.com](https://font.chingru.com)　▐

[![FontFridge](/cover.png)](https://font.chingru.com)

FontFridge is an enhanced Google Fonts collection that filters OpenType features, variable-font axes, weight/width steps, writing systems, languages, and color vs. monochrome. Preview any weight or named instance live, edit the specimen text inline, and save favorites. Export them as JSON and import on another device.

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white)
![Python](https://img.shields.io/badge/Python-3776AB?style=flat&logo=python&logoColor=white)
![React 19](https://img.shields.io/badge/React_19-61DAFB?style=flat&logo=react&logoColor=black)
![TanStack Start](https://img.shields.io/badge/TanStack_Start-FF4154?style=flat&logo=react&logoColor=white)
![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS_v4-06B6D4?style=flat&logo=tailwindcss&logoColor=white)
![Vite 8](https://img.shields.io/badge/Vite_8-646CFF?style=flat&logo=vite&logoColor=white)


Hosted on ![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-F38020?style=flat&logo=cloudflare&logoColor=white)


[![Daily incremental harvest](https://github.com/rutopio/font-fridge/actions/workflows/daily-harvest.yml/badge.svg)](https://github.com/rutopio/font-fridge/actions/workflows/daily-harvest.yml)
[![Full harvest](https://github.com/rutopio/font-fridge/actions/workflows/full-harvest.yml/badge.svg)](https://github.com/rutopio/font-fridge/actions/workflows/full-harvest.yml)


</div>

File-based routing on Cloudflare Workers, with a **JSON catalog** served from an indexed R2 snapshot and cached at the edge. A **Python harvester** (`scripts/harvester`) builds the dataset from the [Google Fonts](https://fonts.google.com) catalog and [`gflanguages`](https://github.com/googlefonts/lang). The build also includes static catalog files as a fallback before the first R2 snapshot is published; see [docs/data-pipeline.md](docs/data-pipeline.md).

## Development

```bash
pnpm install
pnpm pull:data    # fetch the current data assets from R2
pnpm dev          # vite dev server on :3000
```

Use Node.js 24 or later and the pnpm version pinned in `package.json`. `pnpm pull:data` needs `CLOUDFLARE_ACCOUNT_ID` and a `CLOUDFLARE_API_TOKEN` with R2 read access to the `fontcolle-assets` bucket, which only the maintainers have: see [docs/data-pipeline.md](docs/data-pipeline.md). **Outside contributors skip it.** `pnpm build` falls back to a committed 30-family sample, so `pnpm build && pnpm dev` runs with no Cloudflare account or API key. Details, and how to harvest more families, in [Running without R2 access](docs/data-pipeline.md#running-without-r2-access).

`pnpm check` runs Biome (with `--write`) then `tsc --noEmit`; run it before committing. `pnpm build` produces the Workers bundle in `dist/`.

| Script        | What it does                                              |
| ------------- | --------------------------------------------------------- |
| `pnpm dev`    | Local dev server                                          |
| `pnpm build`  | Production build (`scripts/build.mjs` wraps `vite build`) |
| `pnpm check`  | Biome fix + typecheck                                     |
| `pnpm test`   | Vitest                                                    |
| `pnpm gen:og` | Render per-font Open Graph images to `public/og/`         |

The font data is read-only and identical for every visitor, so the app serves generated JSON rather than querying a database. `pnpm build` slices `src/data/fonts.json` into fallback files (`scripts/gen-catalog.mjs`); the production Worker serves the current R2 snapshot at those same paths. A plain `pnpm dev` / `pnpm build` needs no database setup.

## Data pipeline

The dataset (harvest → R2 storage → site snapshot) is documented separately:

- **[docs/data-pipeline.md](docs/data-pipeline.md)**: where the data lives, running without R2 access, building the dataset, bootstrapping from scratch, and the daily incremental CI update.
- **[src/data/README.md](src/data/README.md)**: provenance of each data file and each `fonts.json` field.

The short version: `fonts.json`, OG cards, glyph coverage, and the manifest pointer live in R2, not git. GitHub Actions runs a daily incremental harvest and a monthly full reconcile. When data changes, the workflow uploads an indexed site snapshot and switches the manifest after the uploads succeed. The Worker reads the latest snapshot without a data-only commit or deployment. Source changes deploy through Cloudflare's Git integration. Forks with no R2 access build against a committed 30-family sample.

## Open Graph images

Each published family has a share card at `/og/<id>.png` with the family name set **in its own typeface** (traced to a path at build time via the [CSS2 API](https://developers.google.com/fonts/docs/css2) + [opentype.js](https://github.com/opentypejs/opentype.js), rasterized with [resvg](https://github.com/yisibl/resvg-js)). `pnpm gen:og` writes local cards to `public/og/` (`--force` re-renders existing; `--ids=<file>` restricts to a subset). The per-font route wires `og:image`; the daily workflow re-renders only changed families. After changing the card layout, manually run **Full harvest** with `refresh_og` enabled to publish every card, including unchanged families.

## Contributing

Contributions are welcome. Run `pnpm check` before opening a PR.

Font metadata errors (wrong tags, missing languages, bad axis ranges) are best reported as an issue. Most trace back to the harvester, not the UI.

## License

MIT, covering this project's own code and metadata index only.

This project does not distribute any font files. All downloads link to Google Fonts. Each font keeps its own license ([SIL Open Font License](https://openfontlicense.org), [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0), [Ubuntu Font License](https://ubuntu.com/legal/font-licence), etc.). Check a family's license before using it.

---

<div align="center">

Made by [ChingRu](https://chingru.com) - hello[AT]chingru.com

</div>

[![FontFridge](/logo.png)](https://font.chingru.com)
