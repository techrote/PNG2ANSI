# Source-pinned tone correction studies

These six conversions preserve the evidence behind two substantive corrections
and one unresolved limitation. Each directory contains the actual ANSI bytes,
matching native PNG, effective profile and complete diagnostics. The paired
cases use the same captured source pixels, actual raster masks, canvas and
palette; only the recorded synthesis implementation or settings change.

These are comparisons between experimental implementation checkpoints, not
claims that every result improves on legacy conversion. The main browser
gallery provides the matched legacy comparisons.

## Cases and provenance

| Case | Frozen synthesis implementation | Purpose |
| --- | --- | --- |
| `press-before` | `9fa5c6d`, palette cap | Retains the repeated thin gray strokes in quiet machinery regions. |
| `press-after` | `a09f91f`, native variance and uniform tones | Suppresses arbitrary thin marks while preserving useful warm and blue-gray mixtures. |
| `fern-before` | `77bc6ca`, native variance and mixture support | Preserves green leaves and warm flowers but creates a gray cloud in the real dark-teal background. |
| `fern-after` | `a09f91f`, stationary-tone anchors | Replaces the artificial gray cloud with coherent cyan/black stipple, retaining leaf and petal masses. |
| `valley-default` | `a09f91f`, normal regional palettes | Records remaining broad gray sky despite useful blue/teal mountain planes. |
| `valley-all16` | isolated research variant of `a09f91f` | Forces all sixteen colours into every regional candidate palette; the broad gray sky remains. |

The captures came from actual Firefox 153 conversions. The original capture
HTML SHA256 is
`1e098beeac489249e54ed9eb8e91adc5c749c9e8ff28cee24cfa28abde2aa3e9`.
`captures/manifest.json` records each decompressed IR hash and geometry.
`sources/` contains the exact structure/core modules, four synthesis variants
and strict replay harness. Each output report records all module hashes, the
capture identity, complete work estimate, memory estimate and decoded-RGB hash.

The press pair deliberately preserves its original font14/8×16 masks. The
fern and valley studies use explicit font16/8×16 masks. Each pair is matched;
the families must not be compared as a font-size experiment. The main final
gallery uses font16 for both its legacy and experimental outputs. Legacy
defaults remain unchanged.

## Actual results and their tradeoffs

| Case | Native pixel RGB RMSE | Cell-mean RGB RMSE | Cell-mean ΔE76 |
| --- | ---: | ---: | ---: |
| Press before | 36.316 | 23.582 | 13.717 |
| Press after | 38.590 | 20.363 | 10.429 |
| Fern before | 34.350 | 26.421 | 16.325 |
| Fern after | 45.671 | 13.631 | 7.433 |
| Valley default | 41.857 | 17.354 | 10.291 |
| Valley forced all16 | 41.254 | 16.979 | 10.777 |

Native pixel error compares the PNG to the captured sample raster expanded by
nearest neighbours. Cell-mean measurements first average source samples and
native rendered pixels within each character cell. RGB means are arithmetic
sRGB means; ΔE76 converts these means to D65 CIELAB. This separates broad colour
reproduction from the intentional high-frequency error of classic halftone.
It is a diagnostic decomposition, not a perceptual-quality ranking.

The fern correction raises pixel error substantially while lowering cell-mean
colour error. In the recorded background crop, source mean RGB is approximately
`(25.0,55.5,51.1)`; output changes from neutral `(59.1,59.2,59.3)` to
`(26.5,46.4,46.4)`. The native image shows coherent teal stipple rather than an
unintended gray cloud. Fine leaflets still merge into broad shapes at 80×40
cells, and the stipple is visibly textured. This is an explicit abstraction
tradeoff.

![Fern before: artificial neutral field](fern-before/06-fern.png)
![Fern after: coherent dark-teal tone](fern-after/06-fern.png)

The press correction exchanges repeated underscore/tilde-like marks for more
regular broad shading and restores the warm central insert. Its blue-gray
background can contain deliberate sparse stipple; it is not required to become
solid black. Mechanical-ink has a separate sparse black-background target.
The crop measurements in the manifest do not claim that total native variance
always decreases: mean-hue-preserving stipple can increase it.

![Press before: repeated thin-mark field](press-before/01-press.png)
![Press after: native-mask-aware tone](press-after/01-press.png)

Increasing the ordinary valley palette cap from eight to sixteen was
byte-identical because additional colours had no regional-selection gain. The
stronger archived all16 variant bypasses regional exclusion altogether. It
changes some cells, but the broad gray sky persists: the recorded sky crop mean
changes only from `(120.02,119.90,117.80)` to `(120.48,120.35,118.14)`.
This is evidence of a remaining interaction among the current target, candidate
search and objective. It does not establish that the classic palette cannot
represent a better sky, or that a broader exhaustive search would fail.

![Valley with ordinary regional selection](valley-default/05-valley.png)
![Valley with every regional colour available](valley-all16/05-valley.png)

## Reproduction

From the repository root:

```sh
node tests/replay-tone-study.mjs --list
node tests/replay-tone-study.mjs fern-after /tmp/png2ansi-fern-replay
node tests/replay-tone-study.mjs press-before /tmp/png2ansi-press-replay
node tests/replay-tone-study.mjs valley-all16 /tmp/png2ansi-valley-replay
python evidence/tone-studies/analyze.py
```

The replay runner verifies capture and source hashes, creates a temporary
isolated source tree, runs the archived strict harness, and compares exact ANSI
and decoded PNG RGB hashes. PNG compression bytes can differ between Pillow
versions without changing rendered pixels. Full core workload and memory
limits remain enforced. Every archived case is below 125 million complete
work units; the forced all16 case uses 124,861,552. No safety override is used.

The research replay needs Node and Python with Pillow; the diagnostic script
also uses NumPy. The distributed offline application has no Python dependency.
This harness reuses captured browser masks and does not establish independent
browser font parity or Python support for the experimental engine. Recorded
Node fit times omit native capture/preprocessing and are not browser latency;
managed-memory estimates are not measured process RSS.

The final ink-only shared-port change follows these frozen volume checkpoints.
The historical sources are retained intentionally so the cause-and-correction
evidence remains independently reproducible after further development.
