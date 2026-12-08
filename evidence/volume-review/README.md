# Native and enlarged volume-art review

This review inspected actual Chromium 140 PNGs from hosted run `48141244407`,
source commit `f3b33c6f3dc96c9696f85d31a14e3787d81d6639`, standalone HTML SHA256
`148b20719d5362fe8deede6a0bc4c3edc06d608411b239a109e93bbf04a8b5b1`.
The volume implementation is `a09f91f` (source SHA256
`ed4834158fb906735075075c82a32f27d36c980ce7f053cd793997bdd2f6fc96`).
`manifest.json` pins the source tree, module hashes, native PNG identities and
exact inspection crop coordinates. The later shared-port change affects only
mechanical ink and architecture; this review does not substitute for final
artifact qualification.

All cases use matched 80×40 cells, 8×16 cell geometry, font16, 4×8 sample masks
and the full allowed vocabulary. Each source was inspected alongside the
native 640×640 output. The committed crops enlarge native pixels exactly two
times with nearest-neighbour interpolation. They expose the actual glyph
texture; they do not smooth, sharpen or otherwise improve the artwork.

## Family-by-family findings

| Family and modes | Observed improvement over matched legacy photographic | Remaining failure or artistic tradeoff |
| --- | --- | --- |
| Valley: restrained photo | Removes the conspicuous magenta/gray sky stripes and much of the arbitrary character grain. Blue/teal mountain planes and the cyan river are easier to separate. | Sky remains largely gray with abrupt tonal regions. Trees lose fine branches. Some rim glyphs remain letter-like. |
| Valley: BBS illustration | Stronger layered silhouette and colour grouping than legacy grain. | Long vertical glyph streaks appear inside the sun; gray sky blocks and abrupt contour steps are distracting. Restrained photo is the stronger result for this source. |
| Fern: organic | Background becomes coherent dark-teal stipple rather than gray letters/lines. Warm petal groups and green foliage masses remain distinct. | Fine leaflets merge, some slender stems break, and black/stipple transitions form visible quantization contours. Sparse magenta text-like accents remain inside some leaves. |
| Drawn portrait: restrained photo | Eye/brow/nose masses and face planes are easier to read; random glyph text is replaced by regular tonal shading. | Skin becomes orange/red, with a magenta cheek/neck fringe. Jaw steps are coarse; fine hair strokes weaken. |
| Drawn portrait: BBS illustration | Deliberate posterized facial regions give a strong graphic reading. | A subtle background gradient becomes a large magenta oval-like region to the right of the head. This is an invented visual structure, not a source object. |
| Microforest: organic | Warm mushroom-cap volumes, stems and coherent teal background replace dense arbitrary text. Organic is quieter than restrained photo here. | The source's fine radial gills and grass almost disappear. Cap spots become vertical bright slivers. This is a tonal-illustration gain, not fine-structure retention. |
| Microforest: restrained photo | Recognizable cap/stem masses and regular background tone. | More isolated letter accents and more abrupt cap colour blocks than organic. Gills remain lost. |
| Texture regions: structural | Large colour quadrants are much quieter. Dark central field is cleaner and most horizontal-line locations remain visible. | Lines alternate among thin strokes, repeated circles, waves and comb-like glyphs. Ring outline fragments; central warm vertical line becomes gray. |
| Texture regions: geometric | Strongly simplified colour planes and a coherent central disk. | Almost all central horizontal structure is removed. The regular field is visually quiet but this is a poor choice when line retention matters. |
| Hopper photograph: restrained photo | Facial mass, uniform collar/tie and blue drape are clearer without the legacy text field. Facial shading is more coherent. | Saturated red/orange skin is conspicuous; glasses simplify into dark bands. Cap/ribbon details still fragment, and small letter accents remain around the jaw. |
| Hopper photograph: BBS illustration | Strong black/white uniform silhouette and deliberately posterized face. | Abrupt forehead/cheek transitions and jacket punctuation remain. This is recognisable stylization, not faithful skin-colour reconstruction. |

The broad recurring gain is reduced arbitrary glyph noise and more coherent
low-frequency colour. The recurring costs are lost fine structure, exaggerated
classic-palette hues, visible quantization contours and occasional unsupported
colour regions. A lower isolated-glyph count does not by itself prove better
structure: the geometric texture-region example removes the very lines a
structure-preserving evaluation should reward. No scalar artistic score is
assigned.

## Enlarged evidence

The files below are paired native-pixel crops; their positions and original PNG
hashes are recorded in the manifest.

| Family | Legacy crop | Experimental crop |
| --- | --- | --- |
| Fern foliage | [legacy](fern--legacy-photographic--crop2x.png) | [organic](fern--organic--crop2x.png) |
| Valley mountain boundary | [legacy](valley--legacy-photographic--crop2x.png) | [restrained photo](valley--restrained-photo--crop2x.png) |
| Drawn portrait face | [legacy](portrait--legacy-photographic--crop2x.png) | [restrained photo](portrait--restrained-photo--crop2x.png) |
| Microforest cap and gills | [legacy](microforest--legacy-photographic--crop2x.png) | [organic](microforest--organic--crop2x.png) |
| Texture-region lines | [legacy](texture-regions--legacy-photographic--crop2x.png) | [structural](texture-regions--structural--crop2x.png) |
| Hopper face | [legacy](hopper--legacy-photographic--crop2x.png) | [restrained photo](hopper--restrained-photo--crop2x.png) |

The enlarged crops corroborate the mechanism rather than concealing its limits:
regular shade masks replace the legacy letters; source-guided tonal mixtures
preserve broad colour; isolated boundary glyphs and lost fine detail remain
plainly visible. The main gallery retains full source, legacy and experimental
images plus ANSI/profile downloads for inspection at native scale.

To reproduce the crops from an extracted campaign artifact, run
`python evidence/volume-review/make_crops.py path/to/evidence/structural-synthesis-002`.
The script reads the native PNGs, uses the fixed recorded crop coordinates and
writes their source identities into the manifest.
