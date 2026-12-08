# Raster structure and glyph topology

`src/structure.js` is a dependency-free, deterministic analysis module. It
exports `PNG2ANSIStructure`; it never maps a character code to a presumed
shape. `describeGlyphs(masks, canvas)` measures the actual supplied high- and
low-resolution raster masks, in their original order. Reference vocabularies
therefore remain closed sets, and changing a font or cell geometry changes the
measurements rather than consulting a stale CP437 geometry table.

## Glyph fields

`codes` is a `Uint16Array`, `components` and `holes` are `Uint16Array`s. All other
numeric array fields are `Float32Array`s. For G glyphs:

| Field | Shape | Meaning |
| --- | --- | --- |
| `coverage` / `mean` | G | Mean occupancy of the low-resolution fitting mask; the names alias the same array. |
| `lowSum` | G | Sum of the fitting mask. |
| `energy` / `squareSum` | G | Sum of squared fitting occupancy; aliases. |
| `variance` | G | Mean-centered fitting-mask variance. |
| `hiCoverage` | G | Mean rendered occupancy. |
| `orientation` | G×2 | Tangent `(cos(2θ), sin(2θ))` from the actual rendered-mask gradient tensor. Zero for directionless masks. |
| `coherence` | G | Tensor anisotropy in [0,1]; zero for uniform or isotropic masks. |
| `direction` | G×4 | Gradient-weighted tangent histogram: horizontal, vertical, down-right, up-right. |
| `edges` | G×4×4 | Exact rendered edge occupancy in four bins on each face. |
| `ports` | G×4×4 | Soft near-edge occupancy, looking inward over the outer quarter and decaying with distance. |
| `quadrants` | G×4 | Mean occupancy in upper-left, upper-right, lower-left, lower-right quadrants. |
| `centroid` | G×2 | Ink center normalized to cell width and height; (0.5,0.5) for blank masks. |
| `moments` | G×3 | Centered physical-pixel `(xx,xy,yy)` moments divided by the square of the larger cell dimension. |
| `symmetry` | G×2 | Horizontal/vertical reflection agreement. |
| `components`, `holes` | G | Four-connected foreground components and enclosed background components at occupancy threshold 0.35. |
| `complexity` | G | Bounded neighboring-pixel variation with small disconnected-component/hole terms. |

Faces are **left, right, top, bottom**. Vertical-face bins run top to bottom;
horizontal-face bins run left to right. Fractional integration handles sides
shorter than four pixels. Opposite faces keep the same bin order, which is
important when comparing characters across a shared cell boundary.

`boundaryMismatch(descriptors, a, b, side, invertA, invertB, soft)` measures
mean squared face-occupancy difference. Inversion allows foreground/background
complements. `complementarity(masks,a,b)` measures how closely the two low masks
sum to one. These helpers describe geometry; a synthesis objective must still
account for actual colors and source boundaries. Penalizing every face change
would erase real image edges.

## Source fields

`analyseStructure(source,config)` expects the already preprocessed RGBA fitting
raster of exactly columns×sample_width by rows×sample_height. It does not alter
the source. Fields use normalized RGB and luminance in [0,1]. `detail` is signed
luminance minus the coarse field. Gradients are signed physical-pixel derivatives:
positive `gx` points right and positive `gy` points down. Dividing by physical
sample spacing prevents a wide or tall sample grid changing line orientation.

Two sliding box filters separate fine structure from broad tone; their physical
radii adapt to cell geometry and their cost is linear in pixel count regardless
of radius. Fine and raw luminance gradients are mixed before tensor estimation. A small
RGB chromatic-residual tensor retains isoluminant colored boundaries. The
`tensorXX`, `tensorXY`, and `tensorYY` raster fields describe this full tensor;
signed `gx`/`gy` remain luminance derivatives. A fixed
128-bin histogram sets a robust edge scale, with an absolute floor so very
quiet noise is not automatically expanded to full contrast. `edge` is the
normalized, clamped magnitude. `contour` is a separate nonmaximum-suppressed
field with deterministic tie-breaking. Fitting may use either; the ordinary
field is preserved for less brittle shading and structure decisions.

Per-cell `mean`/`means` (RGB aliases), `variance`, `orientation`, `coherence`,
`direction`, `salience`, `corner`, `junction`, and `texture` summarize each cell.
Corner response uses tensor isotropy weighted by actual edge strength; junction
response additionally requires edge activity on more than two faces. These are
continuous cues rather than semantic object recognition. Texture measures the
fine residual, not arbitrary glyph frequency. A blank or constant raster has
zero edge/salience/texture cues.

`boundaries` stores normalized source luminance in the same face/bin layout as
glyph edges. `boundaryRGB` stores RGB per face bin; `boundaryGradient` stores
signed +x or +y derivatives, never outward-facing derivatives; `boundaryEdge`
stores normalized magnitude. These let the optimizer distinguish a wanted
source color transition from an unwanted break in a continuous outline.
`regionIndex`, `regionMean`, `regionColumns`, and `regionRows` provide deterministic
non-overlapping regional colors, with partial edge regions averaged correctly.

## Bounds and evidence

There is no global analysis cache. Callers may retain a descriptor object
alongside a matching immutable mask set; mutation is never hidden by an internal
cache. `estimate(config,glyphCount)` reports structure-only work and allocation
bounds, with aliases counted once and reusable scratch buffers counted. Inputs,
font masks, candidate storage, previews, and other caller allocations must be
added by the complete conversion estimator. Its conservative work expression is:

- source: P×120 + C×(16×(sample_width+sample_height)+200) + regions×20;
- descriptors: G×(cell_width×cell_height×44 + sample_width×sample_height×6 + 384).

P is sample pixels, C is cells, and G is actual glyph count. These are algorithmic
work units, not a wall-time promise. The source allocation bound is 48P + 448C +
16×regions + 512 bytes. Descriptor allocation is G×266 + 3×cell_width×cell_height
bytes. The module refuses analysis above an independent 256 MiB bound before
allocating arrays. Work-limit override cannot bypass this bound.

`node tests/structure.test.mjs` exercises shape orientation, actual raster
rather than code identity, connectivity/holes, face continuation, complements,
vocabulary subsets, one-pixel sampling, anisotropic physical sampling, corners,
junctions, signed color boundaries, determinism, source immutability, invalid
masks, and rejection before oversized allocations. Artistic usefulness remains
a separate gallery/visual qualification obligation.


## Actual bundled-font browser check

`python tests/structure.browser.py --browser firefox` runs the production
`glyphMasks` inside a Blob worker with the bundled DejaVu font, then checks
finite descriptors, horizontal/vertical/diagonal orientation and vocabulary
subset consistency at four cell/sample/font geometries. Python Playwright and
an already installed browser are required; the test performs no downloads.
Use `--browser chromium --executable /path/to/chrome` for a second engine, or
`--output result.json` to retain browser-version and per-glyph evidence.
