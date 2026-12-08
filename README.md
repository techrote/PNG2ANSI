

# PNG2ANSI-web

An offline, single-file classic CP437/16-colour authoring application, with
the original [pyANSI](https://github.com/techrote/pyANSI)-compatible converter
and an explicit experimental structural synthesis engine. The tracked
`PNG2ANSI-web.html` is the downloadable application: open it directly, choose
an image, tune the fit, and download ANSI, PNG preview, or JSON profile files.

The application makes no network requests. Images, ANSI references, profiles,
workers, rendering, and downloads stay inside the browser process.

## Use the app

1. Download `PNG2ANSI-web.html`.
2. Open it in a browser supporting workers, OffscreenCanvas and FontFace
   (current Chromium or Firefox; see qualification evidence for tested builds).
3. Choose or drop a source image, or select **Load sample** to try the embedded
   cyberpunk machinery panel without an additional file.
4. Keep **Legacy** for the original `photographic` or `industrial` fit, or
   choose **Structural synthesis** to expose the experimental controls.
5. Download the `.ans` and its `.ans.png` preview.

Start with the [quickstart tuning guide](QUICKSTART.md), then use the complete
[parameter reference](PARAMETERS.md) for defaults, ranges, processing stages,
visual effects, costs, and interactions. The same quickstart is embedded in the
artifact's offline Help section.

The default canvas is 80×40. Output consists only of CP437 cell bytes and
classic SGR colour sequences for the Windows Terminal 16-colour palette. It
does not append SAUCE or any visible metadata/footer.

The compact interface includes five presentation themes inspired by modern
ANSI art: `industrial-chase`, `magical-forest`, `spectral-gremlin`,
`cyber-fab`, and a monochrome `basic-bios` layout. The selected theme is saved
locally and never changes conversion output or portable profiles.

## Local references

Add one or more `.ans` files in **Glyph vocabulary**. Their frequency-ordered
union replaces the built-in vocabulary. A matching `.png` selected in the same
batch becomes a labelled visual card only; it never affects fitting. No URL
loading is available.

## Structural synthesis — experimental

The new engine fits actual rasterised glyph geometry and refines neighbouring
cells together. It separates image structure from texture, allocates additional
search to detail that coarse sampling would lose, selects bounded regional
palettes and penalises unsupported breaks in rendered glyph boundaries.
Foreground/background complements participate through their rendered colours.
It does not substitute a character-name lookup table for font geometry.

Eight modes change the target and objective: `structural`, `mechanical-ink`,
`architecture`, `bbs-illustration`, `organic`, `silhouette`,
`restrained-photo` and `geometric`. Mechanical ink and architecture emphasise
sparse outlines; illustration and geometric modes simplify tonal planes;
organic and restrained photo retain more volume. They are experimental
interpretations, not a promise to improve every source.

Controls expose structural strength, neighbour coherence, abstraction,
directional continuity, colours per region, texture, detail allocation,
refinement passes, candidate count, region size and reference frequency bias.
Every numeric control has a direct entry field as well as its slider.

The workbench presents source, experimental result and an optional matched
legacy result. Comparison runs sequentially and charges both conversions to
the work limit. Edge, glyph-grid, cell-colour, regional-palette and refinement
inspection views leave exported artwork unchanged. Native and enlarged views
help distinguish useful texture from arbitrary glyph noise.

See [the synthesis objective and bounds](docs/COHERENT-SYNTHESIS.md),
[glyph and source descriptors](docs/GLYPH-STRUCTURE.md), and the
[shared synthesis contract](docs/STRUCTURAL-SYNTHESIS-CONTRACT.md).
The architecture-only [source-supported connection objective](docs/SHARED-PORT-SYNTHESIS.md)
documents actual repaired joins, their bounded cost, and remaining curve and
texture tradeoffs. [Artwork diagnostics](docs/ARTWORK-DIAGNOSTICS.md) explain
why pixel error, cell-average colour, local continuity and visual judgment
must be considered separately.
The qualification campaign also includes a matched full-CP437 versus box/block
study: three authored sources, both vocabularies, their own legacy industrial
controls, and twice-repeated experimental results. Reproduce it with
`python scripts/qualification/run_vocabulary_study.py`; its report verifies
that only vocabulary changes and that common glyph masks have identical pixels.

## Shared and experimental profiles

Legacy profile JSON uses schema version 2 and the same key names, defaults, validation
ranges, Derez/NL settings, and five vocabulary IDs as pyANSI. Version 1 files
migrate automatically without changing old explicit values. Import a profile
from the console or export the current effective values. The canonical schema
is `png2ansi.schema.json` and remains unchanged.

Experimental profiles explicitly use **schema version 3**, described by
`png2ansi-web.schema.json`. They add a `synthesis` object and retain the legacy
values for a matched comparison or a return to Legacy. Importing synthesis
settings under version 1 or 2, unknown fields or unsupported mode names fails
transactionally. Switching back to Legacy exports a version 2 profile with
the synthesis object removed. **The new engine is web-only: pyANSI does not
implement schema 3 or these algorithms. No new Python/JavaScript parity is
claimed.**

Photographic fitting defaults to 6 foreground and 5 background candidates.
Inputs commit transactionally, foreground is limited to 12, and background is
limited to the eight legal classic colours. Each cell shortlists 32 glyphs and
the UI initially blocks estimated work above 125,000,000 units before starting
a worker. The browser-only **Max work units** field can raise or lower that
ceiling. The synthesis estimate includes analysis, target preparation,
palette selection, bounded candidate search, every requested refinement pass
and rendering. **GO / OVERRIDE** bypasses the work ceiling for one conversion;
edits made afterward return to the normal protected workflow. Neither control
is written to JSON profiles. A separate fixed **512 MiB managed-allocation
estimate**, a 16,777,216-source-pixel bound and a 64 MiB file bound remain in
force. Override cannot bypass memory bounds. Browser process RSS includes
additional engine and graphics memory and is not capped by that estimate.

## Develop

Application source lives in `src/`; edit the guides, schemas and tests directly
when their contracts change. The build embeds the modular core,
worker, UI, CSS, CP437 tables, presets, and licensed font into the root HTML.

```powershell
npm run build
npm test
```

`npm test` checks the shared configuration contract, classic ANSI byte format,
reference unions, nonlinear-filter fixtures, workload limits, offline
constraints, and whether the tracked artifact is stale. It has no package
dependencies and requires only Node.js.

## Architecture

- `src/core.js` — profile contract, CP437 vocabularies, preprocessing, fitting,
  ANSI encoding, and preview rasterization.
- `src/structure.js` — multiscale colour-sensitive source analysis and actual
  raster-mask topology, direction and boundary descriptors.
- `src/synthesis.js` — bounded candidates, regional palettes and deterministic
  neighbourhood refinement.
- `src/worker.js` — cached mask worker with monotonically numbered jobs.
- `src/app.js` — debounced UI, stale-result rejection, local files, and downloads.
- `scripts/build.mjs` — deterministic single-file assembly and integrity check.
- `PNG2ANSI-web.html` — first-class offline release artifact.

The font is DejaVu Sans Mono; its separate license is included in `assets/`.
Application code is MIT licensed.

Conversions are replaceable jobs: changing a setting invalidates obsolete
results immediately, coalesces further changes for 240 ms, and runs only the
latest configuration. Pure fitting is terminated immediately. Native font and
canvas operations finish to an acknowledged boundary before their worker is
retired, avoiding a Firefox graphics teardown race found during qualification.
Only one worker and one image decode may be active; the latest replacement
waits for that cleanup. The status strip exposes cleanup instead of building
a queue of obsolete conversions.

## Reproduce the qualification campaign

The campaign contains twelve authored CC0 procedural illustrations, the
existing bundled machinery source and an attributed public-domain portrait
photograph. It compares matched legacy and experimental configurations, writes
real ANSI/PNG/profile triplets, independently parses every ANSI stream and
checks preview/export pixel agreement against actual font masks. Metrics cover
colour error, direction, seams, glyph distribution, palette concentration,
spatial residuals, latency, process RSS and the explicit work estimate. They
are diagnostics, not a composite artistic score.

The final curated campaign explicitly uses font size 16 in 8×16 cells for
**both** original legacy and experimental fits. Native-mask inspection showed
that the unchanged default size 14 leaves a blank bottom row, while size 16
supports vertical joins and solid full blocks. Earlier qualification at
default size 14 is retained separately. No existing profile or application
default is reinterpreted by this study.

```sh
python -m pip install -r scripts/qualification/requirements.txt
python -m playwright install chromium firefox
python scripts/qualification/generate_fixtures.py
python tests/browser-app.py --browser both
python scripts/qualification/run_campaign.py --browser chromium --repeat 2
```

The `structural qualification` Actions workflow runs the complete original
baseline, both browser campaigns, legacy identity comparison and gallery
packaging, plus a production-worker envelope with explicit larger ceilings and
refusal cases. A separate compatibility campaign compares both legacy styles
under their original defaults, version-1 migration, Derez, all three nonlinear
filters and an alternate sampling grid. It publishes evidence on an isolated `evidence/structural-002-*`
branch as well as a downloadable artifact. Incomplete or failed runs remain
visible; their files are not a passing qualification. The experimental PR
remains a Draft while visual and browser findings are addressed.
