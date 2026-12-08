# Structural synthesis qualification

Generated from the actual reports in this directory; artistic judgments belong to the separate visual review.

Complete two-browser qualification: **PASS**.

## Exact evaluator

SHA-256: `148b20719d5362fe8deede6a0bc4c3edc06d608411b239a109e93bbf04a8b5b1`

## Actual conversion campaign

| Browser | Experimental outputs / executions | Legacy outputs / executions | Original legacy identities | Warm experimental median / max | Peak child RSS |
| --- | ---: | ---: | ---: | ---: | ---: |
| chromium 140.0.7339.16 | 28 / 56 | 28 / 56 | 28 (pass) | 251.45 / 527.60 ms | 849.89 MiB |
| firefox 141.0 | 28 / 56 | 28 / 56 | 28 (pass) | 425.50 / 578.00 ms | 1149.88 MiB |

The original legacy source was also run twice per case. Its ANSI bytes, preview pixels and effective profiles are compared independently against the current legacy path. Each current output is parsed as classic CP437/SGR and rendered independently from the actual raster masks.

## Authoring and computational envelope

Interaction: **PASS**; cases {'chromium': 30, 'firefox': 30}.

Envelope: **PASS**; cases {'chromium': 9, 'firefox': 9}.

| Browser / case | Outcome | Work estimate | Allocation estimate | Worker round trip |
| --- | --- | ---: | ---: | ---: |
| chromium / 01-default-80x40-full-4x8 | CONVERTED | 123.54 M | 119.65 MiB | 863.90 ms |
| chromium / 01b-native-font16-80x40-full-4x8 | CONVERTED | 123.54 M | 119.65 MiB | 728.60 ms |
| chromium / 02-wide-100x50-box-4x8 | CONVERTED | 137.39 M | 132.37 MiB | 696.60 ms |
| chromium / 03-dense-128x64-box-2x4 | CONVERTED | 137.25 M | 138.35 MiB | 817.80 ms |
| chromium / 04-detailed-40x20-full-8x16 | CONVERTED | 82.93 M | 109.24 MiB | 662.60 ms |
| chromium / 05-aspect-64x48-box-6x8 | CONVERTED | 107.08 M | 126.48 MiB | 671.80 ms |
| chromium / 06-large-128x64-default-refusal | REFUSED | 224.47 M | 155.43 MiB | 17.60 ms |
| chromium / 07-large-128x64-explicit-250m | CONVERTED | 224.47 M | 155.43 MiB | 1015.00 ms |
| chromium / 08-maximum-canvas-memory-refusal | REFUSED | 94109.01 M | 22515.15 MiB | 11.20 ms |
| firefox / 01-default-80x40-full-4x8 | CONVERTED | 123.54 M | 119.65 MiB | 657.00 ms |
| firefox / 01b-native-font16-80x40-full-4x8 | CONVERTED | 123.54 M | 119.65 MiB | 596.00 ms |
| firefox / 02-wide-100x50-box-4x8 | CONVERTED | 137.39 M | 132.37 MiB | 653.00 ms |
| firefox / 03-dense-128x64-box-2x4 | CONVERTED | 137.25 M | 138.35 MiB | 742.00 ms |
| firefox / 04-detailed-40x20-full-8x16 | CONVERTED | 82.93 M | 109.24 MiB | 407.00 ms |
| firefox / 05-aspect-64x48-box-6x8 | CONVERTED | 107.08 M | 126.48 MiB | 567.00 ms |
| firefox / 06-large-128x64-default-refusal | REFUSED | 224.47 M | 155.43 MiB | 18.00 ms |
| firefox / 07-large-128x64-explicit-250m | CONVERTED | 224.47 M | 155.43 MiB | 991.00 ms |
| firefox / 08-maximum-canvas-memory-refusal | REFUSED | 94109.01 M | 22515.15 MiB | 12.00 ms |

## Per-output diagnostic comparisons

Mechanical ink and architecture compare to matched legacy industrial; every other experimental mode compares to matched legacy photographic. Both legacy modes are displayed. No scalar artistic score is computed.

The table uses Chromium when available, otherwise Firefox. Differences are experimental minus legacy. Higher crossing-edge support is useful; lower error or isolation can be useful, but neither implies better artwork on its own.

| Output | Baseline | Δ RGB RMSE | Δ crossing support | Δ seam error | Δ isolated fraction |
| --- | --- | ---: | ---: | ---: | ---: |
| 01-press--mechanical-ink | legacy-industrial | 3.4536 | 0.1427 | 4.3180 | 0.0047 |
| 01-press--structural | legacy-photographic | 0.3855 | -0.2193 | 0.5209 | -0.0997 |
| 02-panel--mechanical-ink | legacy-industrial | 9.6309 | 0.2696 | 8.9222 | 0.0322 |
| 02-panel--bbs-illustration | legacy-photographic | 3.5177 | -0.1418 | 4.0923 | -0.0359 |
| 03-arcade--architecture | legacy-industrial | 2.5942 | 0.2832 | 8.4005 | 0.1006 |
| 03-arcade--mechanical-ink | legacy-industrial | 1.5272 | 0.3190 | 11.4337 | 0.0809 |
| 04-city--bbs-illustration | legacy-photographic | 2.3839 | -0.0485 | -1.4272 | -0.1816 |
| 04-city--architecture | legacy-industrial | 2.1088 | 0.1207 | -0.4160 | 0.0278 |
| 05-valley--restrained-photo | legacy-photographic | -1.5279 | -0.0509 | 2.0746 | -0.1672 |
| 05-valley--bbs-illustration | legacy-photographic | 5.4527 | -0.0405 | 7.3583 | -0.1684 |
| 06-fern--organic | legacy-photographic | 8.2000 | -0.1142 | 15.1337 | -0.4138 |
| 06-fern--mechanical-ink | legacy-industrial | 4.3073 | 0.0371 | 1.1888 | 0.0172 |
| 07-portrait--restrained-photo | legacy-photographic | -1.7837 | -0.1179 | -2.7453 | -0.4681 |
| 07-portrait--bbs-illustration | legacy-photographic | 3.7953 | -0.2303 | -12.8780 | -0.4662 |
| 08-silhouette--silhouette | legacy-photographic | 52.1760 | 0.0059 | -15.1028 | -0.1325 |
| 08-silhouette--structural | legacy-photographic | -5.1088 | -0.0383 | 1.1750 | -0.1619 |
| 09-geometry--architecture | legacy-industrial | 18.5498 | 0.1061 | 13.3546 | -0.0009 |
| 09-geometry--geometric | legacy-photographic | 0.5710 | -0.0812 | -1.9615 | -0.1934 |
| 10-abstract--geometric | legacy-photographic | 8.6349 | -0.0999 | -3.9741 | -0.1691 |
| 10-abstract--bbs-illustration | legacy-photographic | 3.6972 | -0.1058 | 1.2064 | -0.1681 |
| 11-microforest--organic | legacy-photographic | 4.2343 | -0.0705 | 9.5809 | -0.4159 |
| 11-microforest--restrained-photo | legacy-photographic | 4.3951 | -0.0776 | 10.4807 | -0.4172 |
| 12-texture-regions--structural | legacy-photographic | -0.6314 | -0.1900 | -3.4141 | -0.5044 |
| 12-texture-regions--geometric | legacy-photographic | 5.3078 | -0.4436 | 7.4077 | -0.5247 |
| 13-bundled-machinery--mechanical-ink | legacy-industrial | 5.2812 | 0.1131 | 9.5848 | 0.1237 |
| 13-bundled-machinery--restrained-photo | legacy-photographic | -0.2072 | -0.0427 | 2.3997 | -0.4094 |
| 14-hopper-photo--restrained-photo | legacy-photographic | 1.2248 | -0.0419 | 3.3062 | -0.5569 |
| 14-hopper-photo--bbs-illustration | legacy-photographic | 2.2769 | -0.0453 | 2.8129 | -0.4972 |

## Interpretation limits

- Reported latency is the actual converter call through PNG creation. Last-repeat values use a warm worker/mask cache; first-repeat values are also retained.
- Summed browser child RSS includes engine, renderer and Playwright processes and can double-count shared pages. It is not converter allocation or the managed-memory bound.
- Metrics compare to the source and can penalize deliberate abstraction. Local seam support does not establish global connected contours.
- Determinism is tested within a browser and raster mask bank. This report does not claim cross-browser font rasterization or new Python-engine parity.
- The collection has fourteen sources, mostly controlled illustrations, plus one real portrait photograph. It does not establish broad photographic generalization.
