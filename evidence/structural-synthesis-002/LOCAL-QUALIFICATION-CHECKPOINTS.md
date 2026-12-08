# Local qualification checkpoints

These are source-specific research records, including failures. The later local Firefox 153 attempt did **not** complete qualification. Its failures remain alongside the earlier passing checkpoint and the separate hosted results.

All reports, logs and probe scripts linked below, both exact frozen evaluators, and the three partial ANSI/PNG/profile sets are preserved in the separate [local checkpoint archive](local-qualification-checkpoints.tar.xz). Its [archive SHA256](local-qualification-checkpoints.tar.xz.sha256) and internal `SHA256SUMS` manifest allow byte verification. Extract it alongside this note to restore the historical report paths; the two evaluator files are stored once each under `evaluators/`, with their mapping documented in the archive README. The included browser-free verifier independently rechecks the three PNGs against their ANSI bytes and actual glyph masks; the [verification record](local-qualification-checkpoints.verification.json) records all 86 manifested files and three output agreements as PASS. Duplicate successful UI screenshots are excluded; none captured the actual process kill.

## Earlier completed checkpoint

Standalone SHA256 `1e098beeac489249e54ed9eb8e91adc5c749c9e8ff28cee24cfa28abde2aa3e9` is recoverable from local implementation commit `e51da6749894271fa9b4f692a1336118de7d9a42` (`PNG2ANSI-web.html` Git blob `ff88fa5760ce19c9f18fe56a4a79a50f5078ec30`).

- Real Firefox 153 passed **29/29 interaction cases in 76.51 seconds**, with no application network requests or page script errors. The lifecycle checkpoint recorded 48 workers created and terminated, maximum active 1. See the [browser report](browser-phase-qualified/report.json).
- A separate probe passed **24 cancellations during native preparation and four immediate fitting cancellations**. It recorded no Canvas2D shutdown warning or SIGSEGV. Heavy preparation retirement took a median 2,468 ms and maximum 4,036 ms; the UI cancelled immediately. Sampled peak summed child-process RSS was 990,347,264 bytes. See the [probe report](browser-phase-probe/report.json) and [stderr](browser-phase-probe/firefox.log).

These results apply to that checkpoint, not to every later source revision or browser build.

## Later frozen checkpoint: retained failures

Standalone SHA256 `b19431e196401f175cbc1ea31b1e847c620673137071b08eac21c6b9c455e564` is preserved in both run directories as `evaluator.html`. It is also recoverable from local implementation commit `1c6a572d8d7f1ecb42f0e5264118b3160b21b86c` (Git blob `fffe050224c24ac46288c4e80c0da0c92825a99f`). Both attempts used Firefox 153, the rejecting loopback proxy and disabled browser background services.

### Authoring suite

The first **23 cases passed**, including all eight modes, independent output validation, the explicit font geometry case and immediate fitting cancellation. Case 24 failed during the second repeated preparation cancellation; six later cases did not run. Total recorded case time was 59.03 seconds. The content process exited on **signal 9**, with no recorded Canvas2D-after-shutdown warning or signal 11. There were no page script errors.

The first native retirement completed in 2,999.16 ms. The second cancellation was requested while the application reported `prepare`; the test then lost the target while waiting for the worker to become inactive. This historical run did not trace every acknowledgement and termination call, so it cannot establish whether the kill occurred before or after the subsequent safe-boundary termination. The revised harness now records those events individually.

The font test itself passed without modifying profiles automatically: the selected 60-mask vocabulary had zero bottom-face contacts at font size 14 and 35 at font size 16. See the [detailed report](browser-b19431e19640/firefox/report.json) and [complete stderr](browser-b19431e19640.log).

### Computational envelope

Three conversions completed and passed independent CP437/SGR parsing, cell comparison and pixel-exact ANSI-to-PNG reconstruction:

| Configuration | Estimated work | Estimated memory bytes | Worker round trip | Peak summed child RSS bytes |
|---|---:|---:|---:|---:|
| 80×40, full vocabulary, 4×8 samples, font 14 | 122,651,080 | 125,459,120 | 2,279 ms | 956,760,064 |
| Same configuration, explicit font 16 | 122,651,080 | 125,459,120 | 2,371 ms | 1,004,482,560 |
| 40×20, full vocabulary, 8×16 samples | 82,656,816 | 114,542,352 | 2,069 ms | 1,009,192,960 |

The updated cost model correctly refused 100×50/box/4×8 at **136,091,548 units** and 128×64/box/2×4 at **135,137,560 units** under the requested 125M ceiling. Neither reached a native-preparation checkpoint. Their original records remain marked FAIL because the initial manifest expected conversion. Subsequent qualification profiles explicitly request **150M with no override** for those two cases; the application's default remains 125M. A separate 125M refusal and identical-profile 250M conversion remain in the suite.

During the 64×48, 12×16-cell, 6×8-sample case, the entire browser disconnected. The last persisted checkpoints were `prepare` at 81 ms and `fit` at 839 ms; no render checkpoint was recorded. No cancellation was requested. The RPC ended after 43,959.63 ms, below its 180-second timeout. Sampled child RSS peaked at 974,946,304 bytes. Later cases could not execute. See the [envelope report](envelope-b19431e19640/firefox/report.json) and [stderr](envelope-b19431e19640.log).

After these failures, the observed host had approximately **1,269 MiB available out of 9,967 MiB**. Signal 9 and the unrelated fitting-phase browser loss are consistent with resource pressure; an operating-system OOM cause was not proven. RSS here samples browser, renderer and Playwright child processes every 50 ms and can double-count shared pages. It is not an algorithm allocation measurement or the application's memory estimate.

## Earlier graphics race and subsequent ownership correction

[Earlier exploratory logs](early-native-probes/) separately reproduced **signal 11** during immediate worker termination in both legacy and new fitting. Removing bitmap-finally cleanup did not eliminate it; that probe also emitted a Canvas2D-after-shutdown warning. An original-revision replacement probe completed 12 replacements while emitting the same warning. These observations must not be conflated with the later signal-9 run.

The later ownership correction adds an abort acknowledgement at a safe checkpoint: conversion unwinds, its transferred bitmap closes, and the worker posts `retired` before main-thread termination. Repeated edits cannot bypass the pending cleanup, and pure fitting retains immediate termination. **12 focused Node tests pass**, including the cleanup ordering and latest-job fencing. The 12-iteration browser cancellation test remains intact and now asserts retirement acknowledgements; `worker-events.jsonl` records creation, phase messages, acknowledgements and termination. No additional large local run was attempted under the observed pressure. Final browser qualification is recorded separately against its own exact standalone hash.
