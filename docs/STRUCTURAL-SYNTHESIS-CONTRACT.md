# Structural synthesis implementation contract

Mission: STRUCTURAL-SYNTHESIS-RENAISSANCE-002. Experimental / Draft / HOLD.
Baseline: PNG2ANSI 67ae972; reference pyANSI 01ab2a8. Neither repository has a
tracked AGENTS.md at intake. User instructions govern this mission.

## Ownership

Parent owns src/core.js, scripts/build.mjs, schemas, documentation, fixtures,
gallery, evaluation and integration. Specialist A owns src/structure.js and
its tests. Specialist B owns src/synthesis.js and its tests. Specialist C owns
src/app.js, src/worker.js, src/index.html, src/styles.css and browser UI tests.
Generated root HTML is built by parent only. Each specialist works in an
isolated worktree and commits recoverable checkpoints. No additional subagents.

## Common representation and integration

The legacy pipeline and schema-v2 defaults remain unchanged. Schema-v1 migrates
to v2 exactly as before. Schema-v3 explicitly opts in to web-only synthesis.
It retains every legacy group and adds `synthesis`. `synthesis.mode` is one of
`structural`, `mechanical-ink`, `architecture`, `bbs-illustration`, `organic`,
`silhouette`, `restrained-photo`, `geometric`. A legacy profile with synthesis
keys must be rejected, not silently upgraded. Python stays v2.

New modules use dependency-free IIFEs attaching `PNG2ANSIStructure` and
`PNG2ANSISynthesis` to globalThis. Build order: structure, synthesis, core in
both main page and worker. Modules must not access PNG2ANSI at load time;
core may pass dependencies in a final context argument. Node VM tests can
load modules with no DOM. The build embeds all code; no network dependencies.

Source IR: `{pixels: Uint8ClampedArray(RGBA), width, height}`, sized exactly
columns * sample_width by rows * sample_height after existing preprocessing.
Mask IR: `{codes: number[], low: Float32Array[] (sample_width*sample_height),
hi: Float32Array[] (cell_width*cell_height)}`. Masks and code order are final;
reference vocabulary limits must never be escaped. Output IR:
`{chosen: Uint16Array(cells), fg: Uint8Array(cells), bg: Uint8Array(cells)}`.
`chosen` indexes masks.codes, fg is 0..15, bg is 0..7. Existing ANSI writer
and preview are authoritative for all modes. Any supplemental diagnostics
must not mutate output cells. Deterministic stable tie-breaking is mandatory.

A exposes `describeGlyphs(masks, canvas)` and `analyseStructure(source, config)`;
A and B agree the exact typed fields immediately and notify parent. Useful
fields: glyph coverage, complexity, directional signatures, four boundary
occupancy strips, source multiscale edges, cell salience/orientation/coherence,
region colours, and texture. All features must use actual raster masks and
account for sample/cell aspect. A exposes its analysis and descriptor work and
memory estimates or documents the exact formula for parent integration.

B exposes `fit(source, masks, config, progress, context={})` returning output IR
plus bounded `diagnostics`; optional `context` contains palette and structure
module. It may be async. It also exposes `estimate(config,glyphCount)` returning
`{workUnits, memoryBytes}` for its complete analysis + candidate + refinement
pipeline (not added to legacy fitting). Full loops and candidate storage must
be bounded. Parent adds preprocess/render memory bounds. C should use
PNG2ANSI.workloadUnits/configFrom/convert rather than duplicating algorithms.

## Schema-v3 synthesis controls

Initial common control contract (parent and B may refine with notification):
`mode` as above; `structure` 0..2 default .75; `coherence` 0..2 default .55;
`abstraction` 0..1 default .3; `continuity` 0..2 default .65;
`palette_size` integer 2..16 default 8; `texture` 0..1 default .25;
`detail` 0..2 default 1; `passes` integer 0..6 default 2;
`candidates` integer 2..12 default 6; `region_size` integer 2..16 default 6;
`reference_bias` 0..1 default .1. All exposed using slider plus number or number
inputs as appropriate, with mode-specific objectives explained. Engine selector
is separate from legacy photographic/industrial style. Default stays legacy.

Core provides `SYNTHESIS_DEFAULTS`, `SYNTHESIS_LIMITS`, `SYNTHESIS_MODES`,
`experimentalConfig(value={})`, `legacyConfig(config)`, `memoryEstimate(config,
glyphCount)`. `experimentalConfig` converts an already validated v2 config to
v3 and merges experimental settings; `legacyConfig` strips synthesis and sets
v2. `convert` returns existing properties plus optional `cells`, `diagnostics`,
`timing`, `memoryBytes`, and inspection PNG blobs when requested via
workPolicy.inspect. Ordinary exported config uses v2 for legacy, v3 for new.

WorkPolicy retains maxWorkUnits and overrideWorkLimit. The 125M default ceiling
applies to new complete estimates. An independent fixed memory ceiling cannot
be bypassed by the work override. Parent owns exact bounds and API integration.
Worker termination remains the immediate UI cancellation mechanism. C owns
single-worker lifecycle, job IDs, disposal, optional sequential legacy
comparison and live/stale isolation. Every extra conversion must be estimated.

## Evaluation

Self-authored deterministic fixtures span ten requested families. Matched
comparisons use the same canvas, raster font, vocabulary and palette. At least
20 selected conversions have ANSI bytes, PNG, effective profile, timing, source
identity and independent ANSI parse/format/dimension/preview checks. Review
artwork at native scale and enlarged crops. Report reconstruction, perceptual
colour, source-direction retention, seam/boundary error, glyph statistics,
noise, palette concentration, cost and process memory without equating one
score with artistic quality. Baseline exact bytes are captured before changes.
