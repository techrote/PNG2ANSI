# PNG2ANSI parameters

Schema version 2 is shared with pyANSI. JSON names appear below; pyANSI CLI
flags replace underscores with hyphens. Configuration precedence is defaults,
migrated JSON, then CLI. Version 1 profiles are accepted and gain the new
Derez/NL defaults automatically.

Experimental web synthesis requires explicit `schema_version: 3` and adds the
`synthesis` object below. Version 1/2 profiles keep their legacy meaning and
reject experimental settings. pyANSI does not implement version 3. All common
canvas, vocabulary, Derez and image values retain their meanings; `style`,
`fit` and `industrial` remain available for matched legacy comparison.

## Experimental synthesis

Choose **Structural synthesis** in the application to expose these controls.
Each has a direct numeric input; integer settings cannot acquire fractional
values from imported JSON. Defaults belong to the new explicit engine only.

| Setting | Default | Range / values | Mechanism and visual effect | Cost / interaction |
| --- | ---: | --- | --- | --- |
| `synthesis.mode` | `structural` | eight modes below | Changes target construction and objective weights. | Same bounded search framework; not a cosmetic label. |
| `synthesis.structure` | 0.75 | 0–2 | Weights meaningful shape, contour and directional evidence. | Stronger values can sacrifice tone fidelity for structure. |
| `synthesis.coherence` | 0.55 | 0–2 | Couples neighbours through source-relative rendered boundaries and colour residuals. | Refinement needs passes above zero; does not force genuine source boundaries flat. |
| `synthesis.abstraction` | 0.30 | 0–1 | Simplifies low-frequency planes and suppresses excess detail according to the selected mode. | High values deliberately discard source texture. |
| `synthesis.continuity` | 0.65 | 0–2 | Strengthens directional agreement; architecture also rewards source-supported shared ink at cell boundaries. | Architecture also prepares endpoint costs before the first pass; actual masks and cell aspect determine compatibility. |
| `synthesis.palette_size` | 8 | 2–16, integer | Maximum classic colours allowed within a region. | A legal background is included in the budget; different regions may use different colours. |
| `synthesis.texture` | 0.25 | 0–1 | Controls retention of fine residual texture and discourages unsupported glyph complexity. | Start low for outlines and raise only where the material benefits. |
| `synthesis.detail` | 1 | 0–2 | Gives salient or subgrid detail more candidate search. | Full-resolution fallback is capped at `floor(cells × min(0.5, detail × 0.25))`. |
| `synthesis.passes` | 2 | 0–6, integer | Alternating coordinate-descent sweeps over the fixed neighbourhood objective. | Zero exposes independent initial choices; stationary refinement stops early. Every permitted pass is budgeted. |
| `synthesis.candidates` | 6 | 2–12, integer | Bounded glyph/colour alternatives retained per cell. | Larger pools increase refinement work and memory; global optimum is not guaranteed. |
| `synthesis.region_size` | 6 | 2–16, integer | Region side length in character cells for palette selection. | Small regions adapt colour locally; large regions encourage broader restraint. |
| `synthesis.reference_bias` | 0.10 | 0–1 | Weak logarithmic prior from actual local reference glyph counts. | Inert without references; cannot add a glyph outside their vocabulary or copy composition. |

| Mode | Target and objective emphasis |
| --- | --- |
| `structural` | Edge-preserving volume with moderate line and neighbour coherence. |
| `mechanical-ink` | Sparse edge/accent ink on black, with restrained surface texture. |
| `architecture` | Stronger directional linework with a faint hierarchy of planes. |
| `bbs-illustration` | Tonal bands, contour accents and regional colour consistency. |
| `organic` | Smooth volume, soft structural accents and less axial preference. |
| `silhouette` | Image-derived Otsu threshold, compressed chroma and binary region emphasis. |
| `restrained-photo` | Gentler simplification and stronger reconstruction weighting. |
| `geometric` | Quantised planes and cell-scale simplification with strong region objectives. |

Font masks are deduplicated by the established renderer. The synthesis engine
uses the retained real masks and cannot recover detail absent from them. It
does not assume box-drawing characters always meet the cell edge. Optimizer
energy is only comparable between passes of one fixed configuration.

Texture restraint uses native glyph variance as well as the fitting sample
grid. Distributed tonal masks can retain real source hue through regular
foreground/background halftones; lower character noise does not necessarily
mean a flat surface. The [shared-port objective](docs/SHARED-PORT-SYNTHESIS.md)
adds explicit shared ink presence in architecture without extending any glyph
pixels. Mechanical ink retains its source-relative RGB, directional and
regional pair costs; its fine gaps are not filled by this additional term.
Architecture's endpoint preparation is included even when passes is zero. Use zero versus two passes to inspect refinement within the
same objective, and judge the native preview alongside the diagnostics.

## Top level and canvas

| Setting | Default | Range / values | Visual effect | Cost and interactions |
| --- | ---: | --- | --- | --- |
| `style` | `photographic` | photographic, industrial | Chooses direct colour reconstruction or sparse structural ink. | Industrial ignores foreground/background candidate counts. |
| `vocabulary` | `full-cp437` | five built-ins | Controls available shapes. | Larger sets cost more; ANSI references replace this set. |
| `canvas.columns` | 80 | 16–512 | Horizontal ANSI detail. | Cost grows linearly and participates in the safe-work limit. |
| `canvas.rows` | 40 | 8–512 | Vertical ANSI detail. | Cost grows linearly and participates in the safe-work limit. |
| `canvas.cell_width` | 8 | 4–32 | Pixel width of each preview cell. | Changes font masks and PNG size, not ANSI cell count. |
| `canvas.cell_height` | 16 | 8–64 | Pixel height of each preview cell. | Changes font masks and PNG size. |
| `canvas.sample_width` | 4 | 1–16 | Horizontal samples fitted per cell. | Higher values retain detail but increase fitting work. |
| `canvas.sample_height` | 8 | 1–32 | Vertical samples fitted per cell. | Higher values retain detail but increase fitting work. |
| `canvas.font_size` | 14 | 4–64 | Rasterized glyph size. | Rebuilds masks; coordinate with cell dimensions. |
| `canvas.resampler` | `lanczos` | nearest, bilinear, bicubic, lanczos | Controls resize softness or pixelation. | Nearest suits deliberately blocky Derez; Lanczos is the photographic default. |

Repeated `--reference-ansi` inputs create a frequency-ordered CP437 union.
The converter rejects estimated work above 125,000,000 units with guidance to
reduce canvas size, sampling, vocabulary, or photographic candidates.

## Web-only runtime controls

These controls manage browser execution and are excluded from both profile
versions. Legacy version 2 profiles remain portable to pyANSI; experimental
version 3 profiles require this web implementation.

| Control | Default | Range / values | Effect | Important interactions |
| --- | ---: | --- | --- | --- |
| Theme | `cyber-fab` | industrial-chase, magical-forest, spectral-gremlin, cyber-fab, basic-bios | Changes interface colours, grids, borders, and ANSI-art ornament only. | Stored in local browser storage; never changes fitting or output. |
| Max work units | 125,000,000 | 1–9,007,199,254,740,991 | Sets the automatic conversion safety ceiling. | Stored locally. Lower values reject more configurations; raising it may allow lengthy jobs. |
| GO / OVERRIDE | off | one-shot button | Starts the current conversion without comparing its estimate to the ceiling. | Deliberately red. It does not disable cancellation or stale-job rejection, and any subsequent edit uses the ceiling normally. |
| Compare legacy | off | checkbox | Runs the current experimental configuration and its matched legacy configuration sequentially. | Both work estimates are summed before a worker starts; retained result memory is also charged. |
| Inspection | result | edges, glyph boundaries, cell colours, regional palettes, refinement changes | Explains source structure and selected cells at native or enlarged scale. | Does not change ANSI or PNG exports; refinement changes are cumulative over all completed passes. |

The estimate is deterministic, based on canvas cells, sample grid, glyph count,
style, and candidate counts. The legacy formula is unchanged. The experimental
formula adds source analysis, target/palette construction, bounded multiscale
search, refinement, preprocessing and rendering. It predicts scalar work
rather than wall-clock seconds. Default experimental 80×40 full-vocabulary
work remains below 125 million units; deeper or combined comparisons can
exceed it and are blocked until their settings or explicit limit change.

The full pipeline separately rejects managed-allocation estimates above
512 MiB; analysis and synthesis each impose their own 256 MiB bound. Source
images are limited to 16,777,216 pixels and source files to 64 MiB. No work
override bypasses these limits. The allocation estimate includes source,
mask/cache, preprocessing, candidate and export allowances, but it does not
claim to measure or cap the browser process's total RSS.

## Derez and NL Filter

| Setting | Default | Range / values | Visual effect | Cost and interactions |
| --- | ---: | --- | --- | --- |
| `derez.enabled` | false | boolean | Enables an exact intermediate raster before other adjustments. | Useful for suppressing details too fine for ANSI. |
| `derez.width` | 160 | 16–2048 | Intermediate pixel width. | Never exceeds source width; width×height may not exceed 4,194,304. |
| `derez.height` | 160 | 16–2048 | Intermediate pixel height. | Independent dimensions may intentionally alter aspect ratio. |
| `nl_filter.enabled` | true | boolean | Enables seven-sample nonlinear preprocessing. | Runs after Derez and before tonal controls. |
| `nl_filter.mode` | `edge-enhancement` | alpha-trimmed-mean, optimal-estimation, edge-enhancement | Despeckles, adaptively smooths, or sharpens local edges. | Alpha meaning depends on mode. |
| `nl_filter.radius` | 1.0 | 0.33–1 | Size/mix of the seven-sample neighbourhood. | 0.33 is nearly neutral; 1 uses the complete neighbourhood. |
| `nl_filter.alpha` | 0.9 | 0–1 | Trim amount, smoothing strength, or edge strength. | Edge 0.9 is intentionally strong; reduce it if halos dominate. |

If NL Filter is enabled without Derez, it operates on the bounded final
sampling raster. The modes process RGB channels independently: alpha-trimmed
mean moves from averaging toward a median, optimal estimation smooths low
variance areas while retaining edges, and edge enhancement increases local
contrast.

## Common image preprocessing

| Setting | Default | Range | Visual effect | Cost and interactions |
| --- | ---: | --- | --- | --- |
| `image.brightness` | 1.0 | 0–4 | Scales overall light. | Raise cautiously before highlights collapse to white. |
| `image.contrast` | 0.85 | 0–4 | Separates dark and light regions. | Often the most effective photographic control. |
| `image.saturation` | 1.8 | 0–4 | Changes hue intensity. | Industrial accent ink depends on saturation. |
| `image.gamma` | 1.0 | 0.1–4 | Adjusts midtones; above 1 brightens them. | More selective than brightness. |
| `image.sharpness` | 1.2 | 0–4 | Emphasizes detail before cell fitting. | Combine carefully with NL edge enhancement to avoid halos. |

## Photographic fitting

| Setting | Default | Range | Visual effect | Cost and interactions |
| --- | ---: | --- | --- | --- |
| `fit.foreground_candidates` | 6 | 1–12 | Searches more nearby foreground palette colours. | Multiplies background candidates; 32 glyph shapes are shortlisted per cell. |
| `fit.background_candidates` | 5 | 1–8 | Searches more of the eight legal background colours. | Values above 8 are invalid and web input clamps to 8. |

The `12×8` maximum remains inside the safe default-canvas budget because each
cell searches only its 32 best continuous-fit glyph shapes. Candidate counts
do not affect industrial mode.

## Industrial preprocessing

| Setting | Default | Range | Visual effect | Cost and interactions |
| --- | ---: | --- | --- | --- |
| `industrial.structure_blur` | 0.85 | 0–8 | Scale used to find major edges. | Larger values favour broad machinery outlines. |
| `industrial.texture_blur` | 1.85 | 0–12 | Scale used to separate local texture. | Larger values classify broader variation as texture. |
| `industrial.edge_threshold` | 11 | 0–255 | Edge strength where ink begins. | Lower values add structural lines and noise. |
| `industrial.edge_range` | 57 | 0.001–255 | Edge strength needed to reach full ink. | Smaller values create harder edges. |
| `industrial.texture_threshold` | 24 | 0–255 | Texture difference where ink begins. | Raise to remove grain. |
| `industrial.texture_range` | 62 | 0.001–255 | Texture normalization span. | Smaller values make remaining texture denser. |
| `industrial.highlight_threshold` | 138 | 0–255 | Luminance where highlight ink starts. | Lower values add broad bright fills. |
| `industrial.highlight_range` | 110 | 0.001–255 | Highlight transition span. | Smaller values saturate highlights sooner. |
| `industrial.highlight_exponent` | 2.2 | 0.1–8 | Curves highlight response. | Higher values confine highlight ink to peaks. |
| `industrial.accent_luminance_scale` | 145 | 1–255 | Brightness scale for coloured accents. | Lower values strengthen saturated colour marks. |
| `industrial.edge_weight` | 0.92 | 0–4 | Structural edge contribution. | Primary line-density control before sparsity. |
| `industrial.texture_weight` | 0.18 | 0–4 | Fine texture contribution. | Raise for gritty surfaces. |
| `industrial.highlight_weight` | 0.05 | 0–4 | Broad highlight contribution. | Usually kept low for sparse art. |
| `industrial.accent_weight` | 0.70 | 0–4 | Saturated colour contribution. | Raise for indicator lights and wiring. |
| `industrial.sparsity_threshold` | 0.14 | 0–0.99 | Removes weak combined ink. | Raise for more black space. |
| `industrial.sparsity_range` | 0.86 | 0.001–1 | Normalizes ink remaining above threshold. | Smaller values drive surviving marks to full strength. |
| `industrial.ink_exponent` | 0.92 | 0.1–8 | Curves final ink density. | Below 1 lifts faint marks; above 1 suppresses them. |
| `industrial.saturation_threshold` | 0.10 | 0–1 | Saturation where source hue starts appearing. | Raise for greyer output. |
| `industrial.saturation_range` | 0.34 | 0.001–1 | Width of grey-to-hue transition. | Smaller values make colour selection abrupt. |
