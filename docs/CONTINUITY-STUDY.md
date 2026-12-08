# Glyph-port and directional-objective study

This study uses the production Firefox 153 preprocessing raster and actual
bundled-font masks captured as IR. Replays use those arrays directly and retain
their source hashes. They do not recreate browser preprocessing in Python or
claim general Python/JavaScript parity. Native PNGs were independently rendered
from parsed ANSI and checked pixel for pixel against the replay previews.

The [topology-study evidence directory](../evidence/structural-synthesis-002/topology-study/)
contains the actual-mask atlas, port measurements, raw metric comparisons,
native ANSI/PNG outputs and profiles. Repeated cell arrays and palette arrays
are omitted; ANSI preserves the cells. The complete research snapshots remain
recoverable in research commit `4a74e79` and the full evidence archive. These
are intermediate experiments, separate from the final qualified gallery.

## A physical limit of the default font geometry

At 8×16 cells and font size 14, **all 218 exported glyph masks have zero
occupancy on their final row, y=15**. Size 15 has the same empty row. The vertical
line, double line, full block and downward box corners therefore cannot form a
literal vertical foreground connection over black backgrounds in those masks.
Horizontal line and corner connections are possible. This is a measured raster
property, not an assumption based on a CP437 byte's name.

At the same 8×16 cells with the explicit font-size-16 profile, those vertical
ports reach both faces. The full-block mask is then exactly one everywhere.
Examples below sum the pointwise minimum occupancy at opposing faces; zero
means no shared occupied pixel.

| Glyph byte | Size 14 vertical overlap | Size 15 vertical overlap | Size 16 vertical overlap |
|---|---:|---:|---:|
| 179, vertical line | 0 | 0 | 1.255 |
| 186, double vertical line | 0 | 0 | 2.506 |
| 197, crossing | 0 | 0 | 1.255 |
| 219, full block | 0 | 0 | 8.000 |

Byte 196's horizontal overlap is 0.741 at size 14 and 1.345 at size 16. A
font-size-16 comparison must use that explicit profile for both legacy and
experimental results. Default profiles and glyph masks are not altered. Font
size alone improves the physical connection opportunity; its effect must not
be attributed to the optimiser.

## Directional unary experiment

The initial directional cost multiplies orientation disagreement by glyph
anisotropy. An isotropic glyph therefore receives no directional cost even when
the source is a coherent line. `probe_direction_cost.py` replaces that factor
with the squared difference between source and glyph doubled-angle direction
vectors scaled by their anisotropy, divided by four. A raw physical-gradient
contrast gate suppresses pressure on faint smooth ramps. This adds 3P+12C work
units and no persistent arrays.

The coefficient .016 produced little measurable change. With coefficient .06,
matched font-size-16 arcade support after two passes rose from 0.49680 to
0.50585, while RGB RMSE changed from 78.116 to 77.867. Isolated-glyph fraction
rose from 0.23438 to 0.23906. Native and 2× crops showed modest substitutions,
with many unrelated letters still visible on curves. This experiment does not
establish a broad visual improvement and is not a substitute for a connection
presence objective.

## Shared-port presence experiment

A boundary-difference cost cannot distinguish two present matching endpoints
from two missing endpoints when the source itself continues across the seam.
The ink-only prototype adds four-bin scalar face-ink features. For a source
pair, expected support is the minimum source ink on the two faces; rendered
support is the minimum candidate ink. The positive deficit is squared and
averaged over four bins. Source tangent crossing, source anisotropy and
neighbour orientation agreement gate this term, excluding edges that run along
the seam. Existing RGB seam differences continue to account for real boundary
transitions. This prototype does not extend, stretch or invent glyph pixels.

`probe_shared_port_cost.py` creates a separate source snapshot and leaves
production synthesis untouched. For its initial coefficient .3, 80×40 cells,
six candidates and two passes, preparation and pair evaluation add 4,915,200
bounded work units and 1,433,600 typed-array bytes **only** in mechanical-ink and
architecture modes. The initial shared-port study used synthesis source
SHA-256 `8450d21e57d0c609cd0c73facfe3d4d312c5fd09fefb809298a0aea53d0b30c2`;
the patched snapshot is
`9c8c22ee307bc0b278281e5a91a72e185a90dea6df65e93cad304b362c56718f`.

| Matched font-size-16 fixture | Initial support, zero passes | Original objective, two passes | Shared-port objective, two passes |
|---|---:|---:|---:|
| Arcade | 0.49919 | 0.49680 | 0.51470 |
| Fine geometry | 0.63529 | 0.62011 | 0.63449 |

These values are the independently defined source-supported crossing-edge
diagnostic, not an artistic score. Arcade's supported-pair fraction changed
from 0.46530 initially to 0.49325; geometry changed from 0.63421 to 0.63848.
Arcade's isolated-glyph fraction fell from 0.24313 to 0.23156, while geometry's
rose from 0.08500 to 0.09219. The geometry result mainly avoids a loss induced
by the original refinement; it does not increase mean support above its initial
value. Native views still contain letter-like curves and displacement caused by
fixed glyph positions.

The arcade zero-pass ANSI/RGB output is byte-identical with and without the
shared-port term, confirming identical candidate selection and unary fitting
in that first experiment. The complete new objective decreases from 100.916
to 96.135 on arcade and from 184.535 to 175.998 on geometry. Objective values
across different formulas must not be compared directly.

The minimum introduces a local-descent limitation: when both endpoints are
missing, improving only one leaves the minimum unchanged. A subsequent study
tests a small source-conditioned endpoint component, prepared once into unary
costs, to give such a move credit. Any accepted variant needs independent visual
review, full-objective monotonicity, exact format validation and a revised cost
bound. Neither this study nor a favourable scalar result establishes globally
connected outlines on arbitrary images.
