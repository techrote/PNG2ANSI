# Artistic references and the synthesis objectives

The mission reviewed these artist-authored tutorials, preserved on Roy/SAC's
ASCII Art Academy. Their ideas informed visual review; their compositions,
images and ANSI files are not included in the test collection or application.
The committed campaign fixtures are separately authored and identified by hash.

| Primary tutorial | Practice relevant to this instrument | Algorithmic interpretation in this candidate |
| --- | --- | --- |
| [enzO / Blocktronics: Block ASCII Eye Tutorial](https://www.roysac.com/tutorial/blockasciitut-z0-eye.html), 2008 | Establish connected contours, deliberately clear interior space, then add small asymmetric details. | Use actual glyph boundary occupancy and source-relative seam costs; keep quiet regions quiet. There is no eye detector or copied eye template. |
| [Lord Soth / iCE: ANSI Tips](https://www.roysac.com/tutorial/LordSothAnsiTips.html) | Establish broad forms and basic colors before shading; keep transitions compact, continue the tonal direction of half-blocks, omit clutter that does not communicate a useful feature, and make curves progress coherently. | Separate coarse shape selection from fine fitting, restrict regional palettes, penalize irrelevant complexity, and compare adjacent rendered colors as well as glyph direction. Source detail remains available through explicit controls. |
| [Halaster: ANSI Shading Tutorial](https://www.roysac.com/tutorial/ansitut-hal-shade.html) | Decide the lighting direction, place highlights deliberately, use local extremes sparingly, and relate accent colors to colors elsewhere in the picture. | Regional color statistics and neighborhood objectives discourage arbitrary chromatic speckles. Tonal bands and sparse ink are separate target constructions, not just named UI presets. |

These mappings are engineering interpretations, not algorithms supplied by the
artists and not claims of equivalent artistic judgment. The converter does not
infer semantic focal points, body proportions, material identity or a scene's
physical light sources. It measures raster structure and offers explicit controls
for an author to direct abstraction, palette, texture, continuity and refinement.

## Concrete review criteria

A better squared-error score does not establish better ANSI artwork. Review a
matched output for readable large shapes, connected contours, consistent shadow
and highlight regions, useful negative space, and accents that support the image.
Then inspect actual cells enlarged without interpolation. Look for unexpected
color checkerboards in nominally uniform materials, chains of unrelated letters
where one contour should continue, and texture that obscures rather than explains
a form. Retain examples where a new mode is weaker; the gallery is comparative
evidence, not a guarantee that every objective suits every source.

Reference-vocabulary imports constrain the available glyph set and optionally
provide a small frequency prior. They do not transfer the arrangement, figures,
lettering or composition of another artist's ANSI file.
