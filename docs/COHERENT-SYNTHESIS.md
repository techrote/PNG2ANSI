# Bounded coherent synthesis

This experimental, web-only engine consumes the same raster font masks and
emits the same chosen/foreground/background cells as the legacy converter.
It preserves CP437 codes, sixteen foreground colours, eight background
colours and reference-vocabulary membership.

## Candidate search and fine-detail protection

Actual raster-derived glyph topology supplies directional signatures,
complexity and antialiased face occupancy. Source analysis supplies
multiscale edges, colour-sensitive orientation, salience and texture.

A half-sized sampling grid first shortlists 24–48 shapes using continuous
least-squares RGB fits and a bounded max heap. Salient cells receive more
coarse candidates. The surviving shapes are fitted again at full sample
resolution, producing a sixteen-shape shortlist and a configurable pool of
2–12 glyph/colour choices per cell. Sparse and dense coverage extrema and
horizontal/vertical representatives survive ties. Those anchors fix bright,
flat regions that an ASCII-first shortlist cannot represent correctly.

Half-size sampling can cancel thin lines and alternating textures. The
engine therefore measures the RGB variance lost inside each coarse bin and
allocates full-resolution search to the highest-loss cells. The quota is
floor(cells × min(0.5, detail × 0.25)); default detail 1 protects at most a
quarter of cells. Vocabularies of at most 48 masks use full search directly.
The quota is an independent hard loop bound, not an input-dependent escape
hatch. Diagnostics report its allowance and actual usage. No full-search
fallback can silently exceed it.

## Modes and colour restraint

Modes change target construction and objective weights, rather than just
renaming profiles:

| Mode | Target construction and objective emphasis |
| --- | --- |
| Structural | Edge-preserving low-frequency volume, direction fitting and moderate seam coherence. |
| Mechanical ink | Sparse coloured edge/accent ink, little low-frequency fill, restrained texture and black background. |
| Architecture | Stronger linework, faint plane hierarchy, directional emphasis and connected boundaries on black. |
| BBS illustration | Discrete tonal bands with contour accents and stronger regional colour coherence. |
| Organic | Smooth volume with controlled residual texture, soft structural accents and weaker axial pressure. |
| Silhouette | Image-derived Otsu threshold, compressed chroma, binary region emphasis and strong coherence. |
| Restrained photo | Gentler simplification, stronger reconstruction term and lighter structural penalties. |
| Geometric | Quantized planes and cell-scale simplification, with strong regional and boundary objectives. |

Regional palettes use greedy weighted medoid selection over the fixed sixteen
colours. Salient pixels have extra weight. Similar neighbouring regions share
a small amount of histogram support to reduce arbitrary tile seams. Each
region includes a legal background inside its configured palette budget;
foreground/background selection never adds an unbudgeted colour. Different
regions may legitimately use different palettes, so palette_size limits each
region rather than the entire image.

The reference-bias control uses only actual reference counts supplied by the
caller. It is inert without that evidence, and never interprets built-in
glyph order as frequency. Counts must be finite and nonnegative. Its weak
logarithmic prior cannot introduce a glyph outside the allowed masks.

## One fixed neighbourhood objective

The unary term combines weighted RGB error with source-guided directional
fitting and texture restraint. A cell retains at most two colour alternatives
for one shape, so one glyph cannot fill the entire candidate pool.

Pairwise terms compare actual RGB differences at touching glyph faces to the
target source differences. Real source discontinuities remain permitted;
unexplained broken lines and colour seams incur cost. Font margins,
antialiasing and foreground/background complementarity are included through
rendered colours, rather than glyph-ID comparisons. A colour-residual term
encourages coherent region shading. Directional agreement is weighted by
source salience and weighted RGB contrast, so isoluminant red/blue structure
remains active. Ink amplitude uses physical gradient magnitude rather than
normalized edge confidence; smooth ramps therefore remain sparse instead of
becoming full white sheets. Architectural linework combines thin contours
with weaker adjacent support, and suppresses incoherent high-frequency ink.

Architecture also penalizes missing shared ink where the
source supports a line crossing the cell boundary. A separable endpoint term
is incorporated into the unary cost before initialization; the full pair term
uses the smaller of the two actual rendered face occupancies. Source direction
and coherence gate both terms. This addresses a limitation of difference-only
seam costs, which can assign zero mismatch to two missing endpoints. The other
seven modes do not allocate these buffers or evaluate these terms. Mechanical
ink retains the existing RGB, directional and regional pair costs: the broader
two-mode candidate visibly filled fine panel gaps and added stem texture in
the final matched browser review. See
[the shared-port study](SHARED-PORT-SYNTHESIS.md) for actual local join repairs
and the measured noise/reconstruction tradeoff.

Alternating coordinate descent updates one cell at a time and accepts only
a strict decrease of its local contribution to the fixed global objective.
The measured total energy is therefore nonincreasing. Optional inspection
marks every cell changed during any pass, including when the final stationary
pass changes no cells; per-pass counts remain separate diagnostics. A stationary pass
stops early. The objective is an engineering diagnostic, not a universal
artistic-quality score or a claim of globally optimal synthesis.

## Work and memory bounds

estimate(config, glyphCount) includes source analysis, target preparation,
palette selection, multiscale preparation, candidate work, boundary colours,
every permitted refinement pass and objective measurements. Optional full
search is budgeted using the dearer path when coarse search would be more
expensive on tiny sample grids. Units are bounded scalar sample/colour work
estimates consistent with the legacy guard, not exact CPU instructions or
wall-clock seconds.

The engine independently refuses estimated allocation above 256 MiB, even
when the browser work ceiling is overridden. The parent pipeline separately
budgets decoding, preprocessing, raster masks, preview and export. Regional
JavaScript arrays and sorting indices are included conservatively.

With the final integrated structure/core implementations, default 80×40 / 4×8 /
224-mask synthesis with mixture-aware colour selection uses 115,996,232
units; the complete current parent-pipeline default estimate, including the
enabled nonlinear filter, is 123,540,168. Ink modes omit the volume-only
mixture-centroid search and have at most two colour pairs per shortlisted glyph,
because their only legal background is black. Architecture includes shared-port
preparation, endpoint initialization and refinement, using 114,499,400 synthesis
units and 122,043,336 complete units. Mechanical ink uses 107,497,800 synthesis
units and 115,041,736 complete units. These figures were evaluated under Node
against the current parent core. The unchanged
default ceiling remains 125,000,000. These are deterministic estimates,
not measured latency or peak process memory.

## Qualification evidence and limits

The current synthesis and shared-port suites contain twenty-one Node tests covering exact legal-cell
reconstruction, flat tones, reference restrictions, regional palette caps,
deterministic repetition, nonincreasing optimisation energy, distinct modes,
invalid inputs, bounded candidate work, memory guards, isoluminant structure,
ink amplitude, vocabulary permutation, boundary integration, native fine-mark
suppression, muted-hue preservation, ink colour-pair cardinality and the complete
architecture endpoint/shared-port objective. Eight additional captured-input
identity regressions require exact qualified-browser ANSI hashes: all five
mechanical cases restore the pre-port choices and all three architecture cases
retain their qualified port choices. They also pin source, input and profile
hashes. Four additional replay tests check core-setting
rejection, captured-geometry refusal, complete-pipeline workload enforcement and
exact packed-mask byte lengths. Browser/font qualification is provided
by the parent campaign; pure-JavaScript tests do not establish rasterizer parity
or universal aesthetic improvement.

A ten-seed comparison against identical full-resolution per-glyph search
used 96 self-authored raster masks and 1,280 total cells, alternating exact
and noisy legal-cell sources. Both methods selected identical cells in
this deliberately limited campaign. Multiscale RGB dot work was 81.1% of
the full-search count. This does not prove losslessness for arbitrary
images; the approximation must still be reviewed on actual artwork.

Reproduce the candidate comparison with `node tests/synthesis-candidates.benchmark.mjs`.
The report records hashes of both source modules. The research harness changes
only coarse-candidate selection in an in-memory reference copy, never the
production source or its safety policy. The committed JSON report identifies the exact structure and synthesis source
hashes used for this comparison; rerun it whenever those sources change.

## Adversarial follow-up corrections

Geometry-anchor ties now use actual CP437 bytes rather than mask enumeration
order. Reversing a 96-mask vocabulary without reference weights previously
changed 14–26 of 128 cells across twelve synthetic probes. The corrected first
six probes produced zero changed cells; the committed regression checks two
different synthesis objectives. Explicit reference counts remain the sole
frequency prior inside the synthesis engine.

Target boundary bins now use the same fractional face integration as glyph
descriptors. Sampling only bin centres had aliased fine contrast when a bin
covered more than two source samples. An exact-cell 8×16-sample fixture changed
56 of 128 cells with the old boundary features (RGB RMSE 53.93); the corrected
fit preserved all cells with zero reconstruction error. The default 4×8 sample
grid uses mathematically equivalent bins. The additional integration work is
included in the estimate rather than hidden.



## Native texture and mixture-aware tone correction

Actual Firefox masks showed that sampling can hide substantial visible native
texture: underscore and tilde native variance exceeded sample-grid variance by
roughly 2.2 and 2.3 times in the original font14/cell8×16 configuration. A
source-variance allowance now suppresses unsupported native fine marks. Glyph
compactness and actual mask geometry keep broad block shading available. This
is an objective change controlled by abstraction, texture and detail, not an
extra image blur.

The first correction exposed a separate colour failure: nearest-flat-colour
histograms classified muted green leaves and warm brown petals as gray, so a
strict region palette could remove every useful colour mixture. Each region
now retains the actual RGB centroid behind at most sixteen histogram bins.
A bounded set of 92 legal foreground/background line segments adds mixture
support when it reduces error for a genuine chromatic centroid. Neutral bins
retain flat support. Palette size is a cap and selection stops at zero gain.
Ink and architecture omit this volume-only mixture search.

Candidate fitting now retains both shape-conditioned and mean-coverage colour
choices. One background representative comes from the supported mixture when
needed. Broad filled masks and distributed halftone masks receive separate
raster-derived coverage anchors; no CP437 byte is hard-coded as a preferred
shape. The four-colour-pair budget per shortlisted glyph is unchanged. Broad
tonality may use a low-frequency mean objective when it demonstrably preserves
source hue. Native chroma penalties are strongest for unsupported colour
variation and relax along a real source hue. This avoids making desaturation
the easiest way to suppress character noise.

Actual IR replay is provided by `tests/synthesis-ir-replay.mjs`. It consumes an
exported browser source/mask packet, computes cells in Node, and emits matching
ANSI, PNG, profile and diagnostics. The renderer uses the exact packed native
masks. The effective profile is validated through core; only synthesis settings
may change because the raster and masks were already captured. Complete core
workload and memory limits are enforced before unpacking mask arrays. Reports
record all three module hashes and the original capture HTML hash. At the
palette-cap checkpoint its ANSI bytes and decoded PNG RGB pixels
matched the actual Firefox conversion exactly. It is an algorithm experiment
harness, not a claim of independent browser rasterization parity.

The [source-pinned tone studies](../evidence/tone-studies/README.md) include exact
before/after ANSI, PNG and profile pairs, compressed browser IR, historical
source snapshots and a replay command. Pixel error and cell-mean colour error
are both reported: deliberate halftone can raise the former while reducing the
latter. The [volume review](../evidence/volume-review/README.md) records native and
enlarged inspection of the actual hosted browser outputs, including weak cases.

The comparative campaign observed quieter machinery openings, restored warm
machine inserts, green foliage and warm petals, and more coherent blue/teal
landscape planes. The same experiments also expose limits: muted areas can
still collapse to a single gray, deliberate halftone can flatten fine forms,
and saturated classic colours can exaggerate skin hues. Faint background
seams may disappear under default abstraction. Final browser/gallery evidence
must be reviewed with these tradeoffs; lower pixel error is not an artistic
quality guarantee. Explicit font16 profiles improve vertical connectivity for
the supplied font, while default/legacy font14 settings remain unchanged.


Distributed-tone selection also checks actual low-frequency stationarity over
eight native-mask subregions and orientation anisotropy. Coverage alone can
mistake an F or j-shaped mask for a quarter-tone shade. The stationarity cost
keeps such shapes from receiving the intentional-tone exemption. Diagnostics
expose the selected tone-anchor bytes for inspection.

For a distributed shade that reduces the source mean-hue error, the native
variance allowance can use its lower sample-grid variance in proportion to
the texture control. Ordinary line/text masks retain the full native penalty.
A real dark-teal fern background therefore becomes coherent sparse cyan
stipple instead of an artificial gray cloud. The same mechanism can restore
blue-gray stipple in a machinery background that a stricter objective made
black. This is an explicit volume/texture tradeoff; mechanical-ink retains its
separate sparse black-background target, and a lower texture setting makes
volume output quieter. Fine leaflets can still merge into broad groups at
80×40 cells.
