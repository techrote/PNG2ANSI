# PNG2ANSI quickstart

Start with the output geometry, because every later decision is judged at that
resolution. The 80×40 default is a reliable Windows Terminal canvas. Increase
columns or rows only when the final viewer can show them without wrapping and
the workload estimate remains safe. Keep the 4×8 sample grid initially. The
full CP437 vocabulary gives maximum shape accuracy; `box-block` is cleaner,
while the industrial vocabularies produce a deliberately mechanical texture.

For connected block and box-drawing forms at 8×16 pixels per cell, explicitly
try **Font size 16** in Advanced parameters. Actual raster inspection found
that the bundled font at the preserved default size 14 leaves a blank bottom
row; size 15 does too. Size 16 gives vertical line glyphs ink on both row
edges and makes the full block solid. The application reports missing edge
support in its diagnostics. This is a font/cell choice, not a setting that
neighbour optimisation can invent. Existing profiles and defaults keep their
original font size. Use the same size for a matched legacy comparison.

The engine starts in **Legacy**, preserving existing profiles and conversion
behaviour. Choose **Structural synthesis** when you want regional colour
restraint, connected glyph boundaries and deliberate abstraction. This is an
explicit web-only version 3 profile; use Legacy for portable pyANSI profiles.

For a first structural study, set brightness, contrast, saturation, gamma and
sharpness to 1 and disable NL Filter. This makes the synthesis choices easier
to judge. Then try mechanical ink for machinery, architecture for masonry and
linework, organic for plants, or restrained photo for tonal faces and scenery.
Illustration and geometric modes intentionally simplify planes; silhouette
compresses the image around an image-derived foreground/background threshold.

Tune one mechanism at a time. Begin with two passes, six candidates and eight
colours per region. Raise coherence or continuity when neighbouring shapes
break; lower texture when arbitrary letters distract from the subject. Raise
abstraction to simplify forms, then restore only important detail with the
detail-allocation control. A lower regional colour budget can clarify a
composition, but can also remove an important accent. These are decisions to
inspect in the artwork, not settings with universally better high values.

Enable **Compare legacy** for a matched source/legacy/experimental workspace.
Its two sequential conversions count together against the work ceiling. At
80×40/full CP437 the combined request can exceed 125 million units; begin a
comparison at 40×20 or with `box-block`, or deliberately raise the limit. The
source image and all common settings remain matched. Use the edge, regional
palette and refinement inspection views to understand a choice; return to
the result view before judging the composition. Downloads always contain the
artwork, not an inspection overlay.

Inspect both native cells and the enlarged preview. Look for continuous
outlines, readable tonal planes, quiet negative space, retained focal detail
and useful colour accents. A lower pixel error or fewer unique characters
does not by itself establish a better image. Export the profile alongside
the ANSI and PNG to make the chosen settings reproducible.

Choose `photographic` when colour blocks and recognisable shading matter.
Choose `industrial` when the image should read as sparse wiring, seams,
indicators, and structural outlines. In photographic mode, tune contrast first,
then gamma. A small contrast increase separates palette regions; gamma brightens
or darkens midtones without moving black and white as aggressively as
brightness. Adjust saturation after the tonal structure is legible. Sharpness
is already slightly raised, so avoid combining a high sharpness value with a
strong NL edge enhancement unless halos are intentional.

Derez is useful when the source contains detail that cannot survive the ANSI
grid. Enable it and begin at 160×160. Lower dimensions simplify textures and
make larger, more coherent glyph clusters; higher dimensions retain small
features. Width and height are independent, so they can also correct or create
an aspect treatment. Derez never enlarges a smaller source.

NL Filter is on by default. `edge-enhancement` with radius 1 and alpha 0.9 is
the starting preset for panels, diagrams, and machinery; reduce alpha if
bright rims or noisy seams appear. `alpha-trimmed-mean` removes isolated specks,
with alpha near 1 behaving like a median. `optimal-estimation` is better for
dither or grain because it smooths quiet regions while retaining stronger
features. Apply NL before compensating with contrast or sharpness.

For industrial output, raise sparsity threshold to create black space, then
restore important lines with edge weight. Texture weight adds surface grain;
accent weight preserves saturated lights and cables. Keep highlight weight low
unless broad bright plates should become filled shapes.

Leave colour candidates at 6 foreground and 5 background while composing.
Increase them only for the final photographic pass; they do not affect
industrial mode. The web app clamps background candidates to eight and blocks
unsafe workloads instead of appearing frozen. Finally inspect the PNG at its
native size, confirm the terminal width matches the configured columns, and
open the `.ans` in a CP437-compatible viewer before publishing it.
