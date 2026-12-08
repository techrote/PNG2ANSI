# Matched vocabulary study

Exact standalone SHA256: `340cdcda75239d1ca0e47e088cd4ba721ddf47d74b99708ea9daabf0e852bfcb`. Actual firefox 141.0.

Twelve outputs were each converted twice. All ANSI streams passed independent classic-format parsing and mask-based preview reconstruction. The two vocabulary choices use identical effective profiles except for vocabulary; common glyph masks have identical native pixels. Every conversion used the normal 125-million-unit limit, without an override. This is a supplementary authoring study, not a general ranking of vocabularies.

Open `gallery.html` for source, legacy and experimental results at fit, native and enlarged scales. Each output has ANSI, PNG and effective-profile downloads. The parent visual review describes benefits and lost detail separately from these validation facts.

Reproduce from the exact source package after installing the pinned qualification dependencies and the same browser build:

```sh
python scripts/qualification/run_vocabulary_study.py --browser firefox --expected-html-sha256 340cdcda75239d1ca0e47e088cd4ba721ddf47d74b99708ea9daabf0e852bfcb
```
