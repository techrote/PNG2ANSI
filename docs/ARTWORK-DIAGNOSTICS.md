# Independent artwork diagnostics

`scripts/qualification/analyze_artwork.py` adds two complementary measurements to the campaign. Neither is an artistic quality score. Existing reconstruction, colour, seam and glyph statistics remain intact.

## Pixel error and cell-average colour

The campaign reports ordinary full-preview RGB RMSE and CIE76 colour error,
plus `cellMeanSRGBRMSE` and `cellMeanDeltaE76`. For the latter pair, each
character cell is reduced to its arithmetic mean encoded-sRGB colour in both
source and output. RGB RMSE or CIE76 is then evaluated on those colour grids.
Both scales remain visible: a regular cyan/black halftone can restore a dark
teal cell mean while increasing pixel error and visible stipple. Conversely,
a constant grey field can have quiet pixels while losing source hue.

These cell-average diagnostics measure coarse colour separately from glyph
texture. They do not simulate linear-light display mixing, viewing distance,
visual acuity or semantic detail, and should not be described as a complete
perceptual model. No weighted aggregate quality score is calculated.

## Palette contributions from actual glyph coverage

`coverage_metrics(cells, masks)` accepts parsed two-dimensional `codes`, `fg`, `bg` arrays and a dictionary of actual raster glyph masks. For cell *i*, let αᵢ be the mask's mean occupancy, including antialiasing. Its foreground contributes αᵢ to its palette entry and its background contributes 1−αᵢ. Summed mass is normalised over all cells. The function reports the four largest palette contributions, entropy, effective palette count (2 raised to the entropy), and the complete contribution histogram. It also returns the original equal-weight attribute concentration under the explicit name `attributePaletteConcentration4`.

A space's invisible foreground and a full block's invisible background contribute no area. Complementing a mask and swapping colours leaves the result unchanged. These are contributions of the classic palette colours to the rendering, not a count of distinct RGB values after antialiasing. High concentration can simply mean monochrome artwork or blankness; it is not evidence of better colour choice.

## Source-supported edge pairs across cell seams

`edge_continuity_metrics(refRGB, outRGB, cellw, cellh, radius=2, threshold=8)` expects matched native-preview RGB arrays in 0–255. A separable `[1,2,1]/4` smoothing filter precedes central gradients. An independently computed weighted RGB structure tensor (channel weights .26, .55, .19) retains chromatic boundaries with equal luminance. The principal tensor eigenvalue gives edge contrast, and its normal orientation is represented modulo 180 degrees. This code does not consume application structure descriptors or optimisation values.

For each cell seam, source support comes from the directly adjacent pixel on each side. Both endpoints must exceed the fixed source contrast threshold, have tensor anisotropy at least .35, agree in orientation within 30 degrees, and have a tangent that crosses the seam at an angle of at least 30 degrees to it. Edges running along the seam are excluded. Nonmaximum suppression along the seam, with a fixed tie direction, selects one sample from a thick gradient peak. The reported count is a number of sampled crossing pairs, not a count of unique contours or semantic objects.

For every source pair, the output may move up to two pixels along the seam by default. Each endpoint receives capped output/source contrast multiplied by squared orientation agreement and capped output/source anisotropy. Candidate left/right endpoints must differ by at most one pixel along the seam, preserving local adjacency. Joint support is the weaker endpoint's support multiplied by the capped ratio of output/source pair orientation agreement, maximised over the permitted offsets. The source gates keep these denominators away from zero. An exact source copy scores one even on curved or chromatic structure. The source threshold does not adapt to the output. A second score searches each side independently; the gap between that support and joint support helps expose disconnected or incompatible endpoints. A supported-pair fraction uses a fixed joint-support cutoff of .5.

No qualifying source crossings yields `null` support, not a perfect score. The diagnostic is local and unsigned: contrast reversal preserves topology. It cannot establish global connected components, semantic importance, lighting, negative-space quality, or whether deliberate abstraction improved the picture. Nearby parallel contours can be confused within the tolerance. Fixed thresholds and pixel tolerance should only be compared at matched source, canvas, font and rendering scale. A lower score for ink or silhouette can reflect an intentional change in tonal structure. The helper bounds image size to 4,194,304 pixels to limit its offline NumPy allocation footprint; this bound is separate from application conversion limits.

## Campaign use

The runner can import both functions and merge their returned dictionaries into a record. Alternatively:

```sh
python scripts/qualification/analyze_artwork.py evidence/structural-synthesis-002/firefox/report.json
python tests/artwork_metrics_test.py
```

The command writes `artwork-analysis.json` beside the source report and leaves the original report untouched. It verifies recorded source, ANSI and PNG hashes, parses ANSI independently, and reads the saved profile. Coverage requires a record's `maskBank` pointing to an NPZ with `codes:uint16`, `masks:float32[glyph,cell_height,cell_width]`, `cell_width`, `cell_height`, `font_size`, `fontSHA256` and `maskSHA256`. Before using a bank, the helper requires independent rendering of the parsed cells to match the stored PNG pixel for pixel. This also allows a current mask bank to qualify historical output without assuming font equivalence. Without a bank, coverage metrics are explicitly unavailable while source-edge analysis can still run.

Deterministic synthetic tests cover invisible attributes, mask complementarity, invalid masks, exact and displaced edges, broken edges, blank outputs, seam-parallel structure, isoluminant chromatic edges and reversed polarity. They verify the measurement's intended invariants; actual artwork still requires native and enlarged visual review.
