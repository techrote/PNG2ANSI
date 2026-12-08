# Independent hosted qualification review — 148b207

This review qualifies standalone HTML SHA256 **`148b20719d5362fe8deede6a0bc4c3edc06d608411b239a109e93bbf04a8b5b1`**, published source commit `f3b33c6f3dc96c9696f85d31a14e3787d81d6639`, Actions run `48141244407`. The evaluator hash was independently recomputed from the downloaded evidence. Later source changes require their own run; these results do not automatically qualify the final ink-only objective revision.

## Functional and lifecycle result

Real **Chromium 140.0.7339.16** and **Firefox 141.0** each passed **30 authoring cases and nine computational-envelope cases**. The complete evidence summary also records 56 gallery outputs, each converted twice, and 28 original legacy identities per browser. There were no recorded application network requests or page script errors. Both suites used the strict rejecting proxy and offline browser helper. See [summary](SUMMARY.json), [Chromium UI report](browser/chromium/report.json), [Firefox UI report](browser/firefox/report.json), and the envelope reports below.

I independently audited both `worker-events.jsonl` files: each traces 51 created workers and 51 terminations, at most one worker active, and none left active. All 12 native-preparation cancellations in each browser follow **abort → retired acknowledgement → termination**, with no subsequent continue acknowledgement. The trace observes ownership acknowledgement; the separate Node test verifies bitmap closure before that acknowledgement. Immediate cancellation during pure fitting also passed. The maximum measured wait for native retirement was **663.62 ms in Chromium** and **755.53 ms in Firefox**; results were fenced immediately while retirement completed.

## Measured computational envelope

Every accepted case used an explicit work limit with **override disabled**. Times below are fresh production-worker conversion round trips, including preparation, fitting and PNG export; retrieval of cached masks and independent Python validation are measured separately in the raw reports. All seven converted outputs per browser passed independent CP437/classic-SGR parsing, cell/vocabulary checks and pixel-exact reconstruction of the PNG from the emitted ANSI and actual browser masks. See [Chromium envelope](envelope/chromium/report.json) and [Firefox envelope](envelope/firefox/report.json).

| Configuration | Estimated units | Explicit limit | Chromium | Firefox |
|---|---:|---:|---:|---:|
| 80×40, full, 4×8 samples, font 14 | 123,540,168 | 125M | 863.9 ms | 657 ms |
| Same, explicit font 16 | 123,540,168 | 125M | 728.6 ms | 596 ms |
| 100×50, box/block, 4×8 samples | 137,390,268 | 150M | 696.6 ms | 653 ms |
| 128×64, box/block, 2×4 samples, two passes | 137,253,432 | 150M | 817.8 ms | 742 ms |
| 40×20, full, 8×16 samples | 82,931,504 | 125M | 662.6 ms | 407 ms |
| 64×48, box/block, 12×16 cells, 6×8 samples | 107,077,680 | 125M | 671.8 ms | 567 ms |
| 128×64, box/block, 4×8 samples | 224,469,240 | 250M | 1,015.0 ms | 991 ms |

The 224,469,240-unit case was first **refused at the unchanged 125M default**, before any native-preparation checkpoint, in 17.6 ms / 18 ms. The identical profile then completed with an explicit 250M limit. The two 150M cases deliberately request that higher limit; neither uses an override or weakened estimate.

The 512×512 maximum-cell/sample profile estimates **23,608,846,864 bytes** of working memory and was refused before native preparation in 11.2 ms / 12 ms, even with the work override enabled. Its work estimate is 94,109,008,016 units. The independent fixed memory bound remains **536,870,912 bytes (512 MiB)**.

The largest accepted algorithm memory estimate was **162,980,920 bytes (155.43 MiB)**. Maximum sampled summed child-process RSS across accepted cases was **725,549,056 bytes (691.94 MiB) in Chromium** and **1,090,416,640 bytes (1,039.90 MiB) in Firefox**. RSS samples include the browser, renderers and Playwright children, can double-count shared pages, and include substantial browser baseline memory. These are process measurements, not isolated converter allocation or the application's memory estimate; the 512 MiB estimate guard is not a cap on whole-browser RSS. Sampling was every 50 ms and may miss brief peaks.

## Visual authoring review and remaining limits

I inspected the Chromium desktop comparison, both 430-pixel mobile workspaces and the Firefox native-scale synthesis screenshot. Source, experimental result and matched legacy result are clear in the desktop comparison. All numerical controls and export actions remain visible; the mobile toolbar wraps cleanly, and I found no clipped values, overlaps or horizontal overflow in these screenshots. This is a focused visual inspection, not a comprehensive accessibility certification. See [desktop comparison](browser/chromium/comparison-workspace.png), [Chromium mobile](browser/chromium/mobile-workspace.png), [Firefox mobile](browser/firefox/mobile-workspace.png) and [native artwork](browser/firefox/synthesis-native.png).

The small machinery comparison visibly consolidates magenta/cyan masses and suppresses some scattered texture, while losing fine source geometry at 32×16 cells. The mobile smoke fixture also exposes a remaining artistic limitation: uniform green JPEG input becomes broad green/yellow horizontal bands in Chromium and denser green texture in Firefox. That screenshot uses restored font 14, box/block vocabulary, texture 0.27 and gamma 1.5 after the rapid-control test. This is not a UI layout or output-format defect, but it prevents a claim that every smooth region is quiet or that browsers produce identical artwork. No untested cause is assigned to the difference.

The actual-mask diagnostic test passed: the selected vocabulary had zero bottom-face contacts at font 14, and nonzero contacts on all four faces at explicit font 16. The notice appeared and cleared accordingly without silently editing the profile. Browser mask differences remain measurable, so this evidence establishes deterministic repeats within each browser and independently validated output, not cross-browser raster identity or Python support for schema v3.

The earlier local Firefox 153 signal-9 failures and separate exploratory signal-11 cancellation race remain preserved in [local qualification checkpoints](LOCAL-QUALIFICATION-CHECKPOINTS.md). The successful hosted run is separate evidence against the exact hash above; it does not erase those observations or establish the cause of the local process kills.
