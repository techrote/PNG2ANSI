# Source-conditioned shared ports and endpoint preparation

Architecture uses a bounded connection-presence objective based on actual
raster masks and the existing four-bin face descriptors. Other synthesis modes
retain their prior objective. Mechanical ink keeps its source-relative RGB,
directional and regional pair costs. Legacy photographic and industrial
fitting is unchanged.

The earlier candidate also enabled the new term in mechanical ink. Matched
hosted review of artifact `9ab5597e360a0bf9422b55bdf30758fbb88de68198b8f485aaae9f5257be39c3`
showed a long stippled band filling the panel bezel gap, repeated wiring
texture, and F-like marks interrupting a thin flower stem. The production
scope was therefore narrowed to architecture. Its visible frame and upright
repairs are retained; the mechanical regressions remain documented in the
original candidate evidence rather than being rewritten.

## Objective and optimisation

For adjacent cells, let `tL[b]`, `tR[b]` be the source target's scalar face
luminances in bin `b`, and `pL[b]`, `pR[b]` the corresponding candidate face
luminances. The expected shared amount is `w[b] = min(tL[b], tR[b])`. The new
pair term is:

```
mean_b(max(0, w[b] - min(pL[b], pR[b]))²)
```

Its weight is `continuity × mode.link × 0.3`, multiplied by a source gate.
The gate combines the smaller source tensor anisotropy, doubled-angle
orientation agreement, and a tangent crossing factor that becomes zero when
an edge runs along the seam. This is supported ink presence in the existing
black-background architecture mode; it is not an arbitrary smoothing penalty on every
border. The existing RGB seam-difference and regional-colour terms remain.

A minimum-based pair term alone cannot reward a single-endpoint change when
both endpoints are absent. A small component is therefore prepared once into
each candidate's unary cost: `0.25 × mean_b(max(0, w[b] - pEndpoint[b])²)`,
using the same pair weight and gate. After this preparation, initial candidate
selection is recomputed from the complete unary cost. The zero-pass control
therefore uses the new unary minimum; it is not presented as byte-identical to
the old objective. Coordinate descent then decreases one fixed complete
objective. `endpointInitialSelections` counts cells whose best initial slot
changed during this preparation.

No glyph code is treated as a line, and no mask pixels are extended. Physical
ports still depend on the actual font raster. The accepted comparisons use
explicit font size 16 at 8×16 cells because the default font-size-14 raster has
an empty final row; that preserved default cannot provide literal vertical ink
joins over a black background. See [the mask study](CONTINUITY-STUDY.md).

## Bounded work and memory

Let `C` be cell count, `K` the retained candidate cap and `p` the pass count.
The architecture-only work additions are:

```
shared port preparation/evaluation:
C*(K+1)*16*6 + (C*K*4*p + C*2*(p+1))*16

endpoint unary preparation and initial selection:
C*2*32 + C*K*16*6 + C*K*2
```

Two new Float32 buffers hold target and candidate face luminances, together
`4*C*(K+1)*16` bytes. Endpoint costs are accumulated into the existing unary
buffer. No image-sized arrays or full-pixel inner refinement loops are added.
At 80×40, six candidates and two passes these bounds are 4,915,200 and
2,086,400 work units, plus 1,433,600 bytes.

The existing ink candidate loop has exactly one legal background, colour 0,
and at most two foreground choices per shortlisted glyph. Its bound is now
charged for two colour pairs instead of four. Each pair still costs 52 units;
the per-evaluation arithmetic allowance is not reduced. An instrumented
regression exercises multiple foreground alternatives and proves that actual
evaluated pairs do not exceed `C × min(16,G) × 2` in either ink mode. Volume
modes retain the four-pair bound. The complete pipeline estimate, with the
ordinary enabled nonlinear filter and all 224 possible glyphs, is 122,043,336
for architecture, 115,041,736 for mechanical ink, and 123,540,168 for default
structural mode. Mechanical ink allocates no shared-port buffers and is charged
no shared-port or endpoint work. The
125-million ceiling and independent memory cap remain enforced.

## Matched actual-image comparison

The table below compares the immediately preceding a09f91f synthesis source
with the accepted port-plus-endpoint source. Both use the same actual Firefox
153 captured raster and masks, 80×40 cells, font size 16, reference vocabulary,
palette and profile. These are Node v24.22.3 fitter replays, not claims of a
second independent browser qualification or Python/JavaScript parity.

| Fixture and objective | Crossing-edge support | Supported pair fraction | RGB RMSE | Isolated glyph fraction |
|---|---:|---:|---:|---:|
| Arcade, prior objective, two passes | 0.514948 | 0.490918 | 77.965 | 0.235625 |
| Arcade, ports + endpoints, zero passes | 0.519165 | 0.497904 | 77.754 | 0.242813 |
| Arcade, ports + endpoints, two passes | 0.526569 | 0.506754 | 77.669 | 0.235313 |
| Fine geometry, prior objective, two passes | 0.608548 | 0.596974 | 58.341 | 0.083750 |
| Fine geometry, ports + endpoints, zero passes | 0.614343 | 0.604344 | 59.046 | 0.089688 |
| Fine geometry, ports + endpoints, two passes | 0.618257 | 0.615593 | 59.401 | 0.093125 |

Crossing support uses the independent source-edge diagnostic with fixed source
contrast threshold 8 and ±2-pixel tolerance. It checks compatible endpoints
across cell seams, not just a smaller seam discontinuity. It does not measure
artistic quality or global graph connectivity. Indeed, source-relative seam
MAE increases from 17.227 to 17.843 on arcade and 29.725 to 31.035 on geometry.
The geometry error and isolation regressions are visible tradeoffs.

The complete accepted objective decreases from 103.530086 to 99.283971 on
arcade and from 192.470139 to 184.826707 on geometry. The zero-pass and two-pass
runs have identical initial energies. Energies across different objective
formulas must not be compared. Fit time on this shared host was 6.038→6.175 s
on arcade and 5.756→7.243 s on geometry; these are single measurements, not
controlled latency claims. The final captured profiles use 117,020,016 full
pipeline work units and an estimated 126,881,692 bytes.

## Native and enlarged visual review

All four two-pass native previews and both enlarged source/prior/new crops
were inspected. At the native scale the arcade arches become somewhat fuller,
and particular upright joins are repaired. The curves still contain letters,
uneven weights and phase-displaced glyphs. This is a local connection gain,
not general curve cleanup.

The arcade crop covers pixels `(512,272)` to `(552,336)`. Cells 1506 and 1586
(zero-based row-major) change from byte pair `[184,52]` to `[184,74]`, with
foreground 15 and background 0 unchanged. The latter glyph provides a
compatible endpoint, although neighboring texture also increases. The fine
geometry crop covers `(560,48)` to `(600,112)`; cells 392 and 472 change from
`[91,179]` to `[179,179]`, producing a visibly continuous vertical rib. These
are observations of the rendered masks, not hard-coded glyph preferences.

An earlier B77-based study repaired an arcade `ÿ` interruption. The later
a09f91f tone fix already repairs that cell without the port objective, so that
historical crop is not evidence for the final patch.

The [compact final controls](../evidence/structural-synthesis-002/topology-study/final-ports/)
include all six ANSI files, matching PNGs, exact profiles, source and output
hashes, reduced reports and both 4× crops. All six ANSI streams passed the
independent classic-SGR/CP437/dimension parser, and independent rendering with
the captured high-resolution masks matched their preview pixels exactly.
The synthesis/port tests cover deterministic repeat, complete-objective
monotonicity, candidate cardinality and exact total-work/array bounds. Eight
captured-input identity regressions pin the qualified browser ANSI hashes for
all five mechanical cases before ports and all three architecture cases after
ports. Their exact source/profile/input hashes are retained under
`tests/fixtures/port-scope`; these case-specific identities do not establish
general rasterizer parity.

## Independent replay archive

`shared-port-replay-archive.tar.gz` in the delivered evidence archive contains
the two compressed captured IR packets, both source images, exact original and
then-patched `core.js`, `structure.js`, `synthesis.js`, the replay harness, every
full report, and the earlier complete topology-study snapshots. The archive's
manifest hashes every included file. It contains actual source files rather
than depending on a local git commit being reachable remotely. See its README
for six serial replay commands and hash verification. This historical archive
pins the original two-mode candidate; its architecture artwork is unchanged
by the final mode-scope correction. The current source and captured-input
identity regressions reproduce the narrowed production scope.
