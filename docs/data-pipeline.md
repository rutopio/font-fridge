# Data pipeline

How the FontFridge dataset is harvested, stored, built, and deployed. For where
each individual field comes from, see [`src/data/README.md`](../src/data/README.md).

## Where the data lives

`fonts.json`, `public/glyphs/` and `public/og/` are too big for git, so they live in the `fontcolle-assets` R2 bucket. The manifest (the small, hash-verified pointer to which R2 versions the site ships) lives in R2 too, at `manifest/latest.json`. Git versions no data at all: a data-only harvest makes zero commits (see [Daily incremental update](#daily-incremental-update-ci)).

| Command                       | What it does                                            |
| ----------------------------- | ------------------------------------------------------- |
| `pnpm pull:data`              | R2 → local (`scripts/sync-assets.mjs`), reads the R2 manifest, verifies sha256 |
| `pnpm publish:assets --daily` | local → R2, rewrites the R2 manifest (CI runs this)     |

`pnpm build` calls `sync-assets.mjs` automatically when any of those paths are missing, so a fresh clone (including Cloudflare Workers Builds) self-heals. Trees that already have the files skip the pull.

## Running without R2 access

The R2 bucket is maintainer-only, so `pnpm pull:data` will not work on a fork. **You do not need it to work on the UI.** A 30-family sample dataset ships in git (`src/data/fonts.sample.json`), and `pnpm build` falls back to it automatically when the R2 pull fails, so a fresh clone runs with zero data setup:

```bash
pnpm install
pnpm build && pnpm dev   # first build seeds the sample catalog; dev after that
```

That is enough to exercise the layout, filters, detail page and most components against real records. Glyph-coverage data and OG images still live in R2, so the few pages that use them degrade rather than fail.

One exception worth knowing: with no `public/glyphs/` data, `scripts/gen-glyph-index.mjs` writes an empty index, and the preview bar's coverage filter (which is **on by default**) then matches no font at all, so typing preview text empties the list. Switch it off with the `.notdef` toggle beside the preview field.

Want more families? The harvester reads straight from the public [google/fonts](https://github.com/google/fonts) repo, so you can build your own dataset of any size. No Cloudflare account or API key required:

```bash
cd scripts/harvester
printf 'roboto\nlato\ninter\n' | python3 harvest.py -   # -> stress_output.json
python3 to_dataset.py stress_output.json ../../src/data/fonts.json
cd ../..
pnpm dev
```

This overwrites `src/data/fonts.json` (gitignored) with your harvested set, taking precedence over the sample. Run it from `scripts/harvester/`: `harvest.py` writes `stress_output.json` to the working directory, and only that path is gitignored.

Two things worth knowing before you run it:

- The input is the family's **directory name** in google/fonts (lowercase: `roboto`, not `Roboto`), optionally `license<TAB>dir` when it is not under `ofl/`. A wrong name is a bare `HTTP Error 404`.
- Pass families on **stdin with `-`**. As positional args only the first is a family; the second is parsed as the worker count (`harvest.py <family> [workers]`).

`to_dataset.py` needs no Google Fonts API key: without `published.json` it marks every family published and skips ranking, which is fine for local work. `pnpm dev`/`pnpm build` then slices whatever `fonts.json` holds, so a 3-family catalog runs the real site.

Glyph coverage data and OG images stay in R2 and are not rebuilt by the above; the pages that use them degrade rather than fail, except that an empty glyph index makes the coverage filter match nothing (see above). `src/data/fonts.json` and `src/data/data-manifest.json` are both gitignored; nothing about a data update belongs in git.

Each publish uploads `fonts.json` under a content-hashed key, `fonts/<sha16>.json`, and points the manifest (`manifest/latest.json` in R2) at it. Identical bytes reuse the existing object. OG and glyph changes from a daily harvest are individual content-hashed objects under `og-delta/` and `glyphs-delta/`; the monthly full harvest folds them into new base tarballs. The publisher also generates the browser/SSR/MCP files and writes changed files to a content-hashed, random-access pack under `site-packs/`. Its index under `site-indexes/` maps each URL path to a pack key, byte offset, length and checksum. The publisher uploads every new object before switching `manifest/latest.json` once. A failed upload therefore leaves the previous complete snapshot active. Legacy string-form OG deltas in a version-1 manifest remain readable until the next full harvest.

An R2 lifecycle rule (`expire-fonts-versions`, prefix `fonts/`) expires font snapshots 30 days after creation. The base, delta, site pack and site index objects currently have no lifecycle rule. A full harvest clears delta references from the manifest but does not delete old objects. Set up safe garbage collection before their storage grows materially; keep old site packs that historical `catalog-v/` URLs still reference.

## Building the dataset

The dataset under `src/data` is generated by the harvester and is the single source of truth. `fonts.json` (in R2) is the full per-family data. `scripts.json` / `languages.json` are small **derived label maps** (script/language code → human name, for only the codes the catalog actually uses); they are git-versioned and change only when a family introduces a brand-new writing system or language, not on ordinary daily updates.

```bash
python3 scripts/harvester/harvest.py          # fetch + parse font files
python3 scripts/harvester/to_dataset.py ...   # -> src/data/*.json
pnpm build                                    # -> static fallback for code deploys
```

The harvest publisher runs `gen-catalog.mjs`, `gen-facets.mjs`, `gen-glyph-index.mjs` and `gen-sitemap.mjs` before packing the generated files. Code builds regenerate the same files as a static fallback. The main projections are:

| File                                | Who reads it                                                     |
| ----------------------------------- | ---------------------------------------------------------------- |
| `public/catalog-v/<hash>.list.json` | Home page: compact list, fetched once and filtered in-browser    |
| `public/catalog-v/<hash>.json`      | CSV export, and the home page if the compact list is unavailable |
| `public/catalog.json`               | The same full catalog at a stable public URL                     |
| `public/catalog/<id>.json`          | Detail page: its SSR loader reads only the one family it renders |
| `public/designer-index.json`        | Detail page's About tab: other families by the same designer     |

`catalog-manifest.json` names the current pair of hashed files. The compact list (`src/lib/fonts/catalog-list.ts`) stores each distinct value once and leaves out the fields in `LIST_OMITTED_FIELDS`; add a field there only if neither the cards, the filters nor the sorts read it.

The Worker reads generated files through the R2 binding, using the current site index to issue a byte-range read for each file. It serves the same URL paths to browser clients, SSR loaders and MCP tools. Before the first site snapshot is published, it falls back to the deployed `ASSETS` binding. `assets.run_worker_first` makes the data routes reach the Worker even when an older static file is present in the deployment. The Worker caches the small latest manifest for 30 seconds, immutable indexes for a day, and indexed files up to 32 MB at the edge; homepage cache keys include the site index checksum. Detail pages stay cached across data updates until their own font changes: the index stores a `page` checksum per font that leaves out the daily popularity and trending ranks, which no detail page shows.

`langcov.py` derives language/script coverage and region groupings from `gflanguages`.

## Bootstrapping the full dataset from scratch

The [daily workflow](#daily-incremental-update-ci) is **incremental** and cannot run against an empty bucket: it diffs the previous `fonts.json` and reads the existing R2 manifest, both of which must already exist. Building the whole dataset the first time (or rebuilding it after a bucket wipe) is a one-time manual seed. It needs `GOOGLE_FONTS_API_KEY` (ranking + about), `GITHUB_TOKEN` (enumerating the repo tree and version history without hitting the 60 req/hr limit), and `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` for the R2 seed.

One orchestrator runs the whole sequence in order, fail-fast:

```bash
pnpm seed:data              # build the full dataset locally (no R2 write)
pnpm seed:data -- --publish # + seed R2 (manifest, fonts, glyphs, og tarballs)
# --force overwrites an existing src/data/fonts.json (the seed is whole-catalog)
```

It refuses to run without the required env vars, or over an existing
`fonts.json` unless `--force`. After a `--publish` seed, commit the changed
`scripts.json` / `languages.json` once (they are build-time imports, not stored
in R2), and the daily workflow can take over.

Under the hood it runs these steps. Run them by hand if you need to drive one
in isolation:

```bash
cd scripts/harvester

# 1. Enumerate every family in google/fonts, then harvest + parse each one.
#    list_all_families() (in daily_update.py) walks the GitHub trees API and is
#    the authority on which families exist; harvest.py takes that list on stdin
#    as "<license>\t<family_dir>" lines and writes stress_output.json. It also
#    fills ttf_cache/, which glyph coverage reads in step 3.
python3 -c "import daily_update, sys; [print(f'{lic}\t{d}') for d,lic in daily_update.list_all_families().items()]" \
  | python3 harvest.py -                       # -> stress_output.json

# 2. Refresh Developer API signals BEFORE building the dataset, so ranking is
#    present (without published.json every family is marked published, unranked).
python3 fetch_published.py                      # -> published.json

# 3. Turn the raw harvest into the dataset. Writes all three src/data files:
#    fonts.json (the dataset) + scripts.json / languages.json (label maps).
python3 to_dataset.py stress_output.json ../../src/data/fonts.json

# 4. Whole-catalog backfills for fields to_record() leaves null (run with NO
#    --ids so they cover every family). Order is loose; glyph coverage must come
#    after harvest since it reads ttf_cache/.
python3 backfill_tags.py                        # families.csv classification scores
python3 backfill_form_category.py               # derived Category class
python3 backfill_slab_category.py               # carve Slab out; fold legacy Emoji -> Graphics
python3 backfill_contrast.py                    # quant.csv
python3 backfill_display_names.py               # metadata endpoint
python3 backfill_about.py                       # description + designers
python3 backfill_source.py                      # METADATA.pb repo/source
python3 backfill_license.py                     # per-family OFL.txt
python3 backfill_version_history.py             # google/fonts git history
python3 backfill_upstream_activity.py           # the family's OWN repo (GraphQL)
python3 backfill_gf_ttf_date.py                 # newest .ttf/.otf commit in google/fonts
python3 backfill_glyph_coverage.py              # all fonts -> public/glyphs/<id>.json

# 5. Render every OG card (--force = render all, not just changed).
cd ../.. && node scripts/gen-og-images.mjs --force   # -> public/og/<id>.png

# 6. Seed R2: uploads fonts/<sha16>.json, packs glyphs/ and og/ into tarballs,
#    and WRITES THE MANIFEST from scratch to R2 (manifest/latest.json). No git.
node scripts/publish-assets.mjs --seed
```

After the seed, `scripts.json` / `languages.json` are the only changed git-tracked files. Commit them once (they are build-time imports, not stored in R2). R2 now holds the manifest and every asset, so the daily workflow can take over: pull → incremental diff → publish.

## Daily incremental update (CI)

`.github/workflows/daily-harvest.yml` runs at 12:17 UTC (and on demand), off both the 00:00-UTC midnight peak and the top of the hour. Instead of re-harvesting everything, it detects only what changed and updates that subset:

```bash
python3 scripts/harvester/fetch_published.py   # refresh Developer API signals
                                               # (developers.google.com/fonts/docs/developer_api)
python3 scripts/harvester/daily_update.py      # harvest new/updated families,
                                               # merge, refresh whole-catalog
                                               # signals -> og_ids.txt
```

New families come from the [google/fonts](https://github.com/google/fonts) GitHub tree; updated ones from a newer `lastModified`; removed ones are flipped to `isPublished=false`. The workflow restores the previous dataset and glyph coverage, then re-renders OG cards and glyph coverage for `og_ids.txt`. On the first snapshot publish it also restores the full OG base; that bootstrap runs even if the upstream data is unchanged. The publisher filters changed asset IDs to published families, generates updated catalog projections, uploads their changed files to R2, and switches the manifest once. If the final data and assets match the current manifest, it skips the manifest write. **No git commit or site deployment happens on a data-only day.**

A real source change (code, or the rarely-changing `scripts.json`/`languages.json`, which stay git-versioned as build-time imports and are **not** auto-committed by the harvest) still deploys through Cloudflare's Git integration. If a source change alters the data generators, run the manual full harvest after that code deployment so the R2 snapshot uses the new generator. font.chingru.com is served by a dashboard Custom Domain; `wrangler.jsonc` declares no `routes` and sets `workers_dev`/`preview_urls` to false.

The workflow needs these repository secrets: `GOOGLE_FONTS_API_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`. The token must carry R2 read+write on `fontcolle-assets`: the pull and publish steps fail without it. The Deploy Hook secret is no longer used.

## Monthly full reconcile (CI)

`.github/workflows/full-harvest.yml` runs on the 1st of each month at 00:17 UTC (and on demand) and re-harvests EVERY family (`daily_update.py --full`, ignoring the `lastModified` diff). The daily job covers only the 2nd–31st, so the two never run on the same day; they share the `harvest` concurrency group so an ad-hoc manual full run can't race a daily one either.

Why a full pass exists: the incremental diff never re-fetches an upstream that changed content without bumping `lastModified`, or a family the name-based published join dropped. It also lets a harvest-affecting code change (a new `fonts.json` field, a fixed derivation) reach every family at once. The manual trigger ships exactly that without waiting for the 1st. It restores the previous OG and glyph assets first because unchanged API-only families do not get re-harvested from the repo, then refreshes repo families, publishes new base tarballs and a full site pack, clears their delta lists, and switches the manifest once. It makes **no git commit or Worker deployment** and needs the same secrets and a longer timeout.

When an OG card template changes, manually run the full harvest with `refresh_og` enabled. It renders every published card, including API-only families that did not change upstream, before the new site pack and OG base tarball are published.

## Why the harvest still runs in GitHub Actions

The scheduled job uses a Python/fontTools harvester, a local TTF cache, Node image rendering, tar packaging, and a full run with a two-hour timeout. A Cloudflare Cron Trigger can schedule a Worker, but moving this job directly into that handler would require rebuilding these filesystem and subprocess steps for the Workers runtime. A Cloudflare Container could run the existing toolchain, but would add image builds and container operations to a pipeline that already works. For now, Actions remains the compute runner. A future Cloudflare Cron Worker could perform a cheap upstream check and dispatch Actions only when needed, but it would not replace the heavy harvester by itself.

One operational reason to revisit the schedule: GitHub can disable scheduled workflows in a public repository after 60 days without repository activity. Data-only harvests make no commits, so monitor that schedule or eventually move just the trigger to Cloudflare Cron while keeping Actions as the compute runner. See [GitHub's schedule event documentation](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).
