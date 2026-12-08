#!/usr/bin/env python3
"""Summarize actual evidence without combining diagnostics into a quality score.

Ink modes compare to legacy industrial; volume modes compare to legacy
photographic. Both legacy outputs remain visible in the gallery. This mapping
is fixed before the final campaign and is never selected by a winning metric.
"""
from pathlib import Path
import argparse
import hashlib
import json
import statistics

ROOT = Path(__file__).resolve().parents[2]
DEFAULT = ROOT / "evidence/structural-synthesis-002"
METRICS = {
    "rgbRMSE": "RGB RMSE",
    "meanDeltaE76": "CIE76 colour error",
    "cellMeanSRGBRMSE": "Cell-mean sRGB error",
    "cellMeanDeltaE76": "CIE76 of cell-mean sRGB",
    "sourceEdgeContinuitySupport": "Crossing-edge support",
    "sourceRelativeSeamMAE": "Source-relative seam error",
    "isolatedGlyphFraction": "Isolated glyph fraction",
    "paletteCoverageConcentration4": "Coverage palette top-4 share",
    "spatialResidualSecondDifference": "Spatial residual noise",
}


def read(path):
    return json.loads(path.read_text()) if path.exists() else None


def median(values):
    values = [v for v in values if v is not None]
    return statistics.median(values) if values else None


def describe(records):
    return {
        "outputs": len(records),
        "repeatConversions": sum(r.get("repeatCount", 1) for r in records),
        "formatAndPreviewValid": bool(records) and all(r.get("formatValid") and r.get("previewExportAgreement") for r in records),
        "lastRepeatMedianMs": median([r["elapsedMs"][-1] for r in records]),
        "firstRepeatMedianMs": median([r["elapsedMs"][0] for r in records]),
        "lastRepeatMaxMs": max((r["elapsedMs"][-1] for r in records), default=None),
        "maxEstimatedWorkUnits": max((r["workUnits"] for r in records), default=None),
        "maxEstimatedMemoryBytes": max((r.get("memoryEstimateBytes", 0) for r in records), default=None),
        "peakSummedChildRSSBytes": max((r.get("peakSummedProcessRSSBytes", 0) for r in records), default=None),
    }


def browser_summary(directory):
    report = read(directory / "report.json")
    if not report:
        return None
    records = report["records"]
    experimental = [r for r in records if not r["mode"].startswith("legacy-")]
    legacy = [r for r in records if r["mode"].startswith("legacy-")]
    identities = read(directory / "legacy-identity.json")
    by_id = {r["id"]: r for r in records}
    comparisons = []
    for result in experimental:
        mode = "legacy-industrial" if result["mode"] in ("mechanical-ink", "architecture") else "legacy-photographic"
        baseline = by_id.get(result["fixture"] + "--" + mode)
        if not baseline:
            continue
        comparisons.append({
            "id": result["id"], "family": result["family"], "baseline": baseline["id"],
            "metrics": {key: {
                "legacy": baseline["metrics"].get(key), "experimental": result["metrics"].get(key),
                "difference": result["metrics"][key] - baseline["metrics"][key]
                if result["metrics"].get(key) is not None and baseline["metrics"].get(key) is not None else None,
            } for key in METRICS},
            "objective": {key: result.get("diagnostics", {}).get(key) for key in ("initialEnergy", "finalEnergy", "passesCompleted", "changed")},
        })
    return {
        "version": report["browserVersion"], "htmlSHA256": report["htmlSHA256"],
        "experimental": describe(experimental), "legacy": describe(legacy),
        "modeCounts": {mode: sum(r["mode"] == mode for r in experimental) for mode in sorted({r["mode"] for r in experimental})},
        "legacyIdentity": {"passed": bool(identities and identities.get("passed")), "cases": len(identities.get("checks", [])) if identities else 0},
        "networkAttempts": report.get("networkAttempts", []), "comparisons": comparisons,
    }


def number(value, digits=2):
    return "unavailable" if value is None else f"{value:.{digits}f}"


def vocabulary_summary(directory):
    manifest = read(directory / "STUDY.json")
    if not manifest:
        return None
    reports = {}
    for name in ("full-cp437", "box-block"):
        report = read(directory / name / "report.json")
        if report:
            reports[name] = {**describe(report["records"]), "htmlSHA256": report["htmlSHA256"],
                             "networkAttempts": report.get("networkAttempts", [])}
    return {"status": manifest.get("status"), "htmlSHA256": manifest.get("htmlSHA256"),
            "browser": manifest.get("browser"), "version": manifest.get("browserVersion"),
            "matchedProfilesExceptVocabulary": manifest.get("matchedProfilesExceptVocabulary", False),
            "actualCommonMaskPixelsIdentical": manifest.get("actualCommonMaskPixelsIdentical", False),
            "noWorkOverride": manifest.get("noWorkOverride", False), "reports": reports}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--evidence", type=Path, default=DEFAULT)
    args = parser.parse_args()
    out = args.evidence
    browsers = {name: data for name in ("chromium", "firefox") if (data := browser_summary(out / name))}
    controls = {name: data for name in ("chromium", "firefox") if (data := browser_summary(out / ("control-" + name)))}
    interaction = read(out / "browser/report.json")
    envelope = read(out / "envelope/report.json")
    vocabulary = vocabulary_summary(out / "authored-vocabulary")
    result = {
        "formatVersion": 3, "harnessSHA256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
        "browsers": browsers,
        "legacyControls": controls,
        "vocabularyStudy": vocabulary,
        "interaction": {"status": interaction.get("status"), "htmlSHA256": interaction.get("artifact_sha256"),
                        "cases": {b["browser"]: len(b["cases"]) for b in interaction.get("browsers", [])}} if interaction else None,
        "envelope": {"status": envelope.get("status"), "htmlSHA256": envelope.get("htmlSHA256"),
                     "cases": {b["browser"]: len(b["records"]) for b in envelope.get("browsers", [])}} if envelope else None,
        "comparisonPolicy": "Mechanical ink and architecture compare to matched legacy industrial; every other experimental mode compares to matched legacy photographic. Both legacy modes are displayed. No scalar artistic score is computed.",
        "limits": ["Reported latency is the actual converter call through PNG creation. Last-repeat values use a warm worker/mask cache; first-repeat values are also retained.",
                   "Summed browser child RSS includes engine, renderer and Playwright processes and can double-count shared pages. It is not converter allocation or the managed-memory bound.",
                   "Metrics compare to the source and can penalize deliberate abstraction. Local seam support does not establish global connected contours.",
                   "Cell-mean colour metrics average encoded sRGB within character cells. They distinguish coarse colour from glyph texture, but do not simulate linear-light display mixing or human visual acuity.",
                   "Determinism is tested within a browser and raster mask bank. This report does not claim cross-browser font rasterization or new Python-engine parity.",
                   "The collection has fourteen sources, mostly controlled illustrations, plus one real portrait photograph. It does not establish broad photographic generalization."],
    }
    hashes = {data["htmlSHA256"] for data in browsers.values()}
    hashes.update(data["htmlSHA256"] for data in controls.values())
    if vocabulary:
        hashes.update(r["htmlSHA256"] for r in vocabulary["reports"].values())
    for stage in (result["interaction"], result["envelope"], vocabulary):
        if stage and stage["htmlSHA256"]:
            hashes.add(stage["htmlSHA256"])
    result["singleArtifactAcrossAvailableStages"] = len(hashes) == 1
    result["completeQualification"] = (set(browsers) == {"chromium", "firefox"}
        and all(b["experimental"]["outputs"] == 28 and b["legacy"]["outputs"] == 28
                and b["experimental"]["repeatConversions"] >= 56 and b["legacy"]["repeatConversions"] >= 56
                and b["experimental"]["formatAndPreviewValid"] and b["legacy"]["formatAndPreviewValid"]
                and b["legacyIdentity"]["passed"] and b["legacyIdentity"]["cases"] == 28
                and not b["networkAttempts"] for b in browsers.values())
        and bool(interaction and interaction.get("status") == "PASS")
        and bool(envelope and envelope.get("status") == "PASS")
        and set(controls) == {"chromium", "firefox"}
        and all(b["legacy"]["outputs"] == 12 and b["legacy"]["repeatConversions"] >= 24
                and b["legacy"]["formatAndPreviewValid"] and b["legacyIdentity"]["passed"]
                and b["legacyIdentity"]["cases"] == 12 and not b["networkAttempts"] for b in controls.values())
        and bool(vocabulary and vocabulary["status"] == "PASS" and vocabulary["matchedProfilesExceptVocabulary"]
                 and vocabulary["actualCommonMaskPixelsIdentical"] and vocabulary["noWorkOverride"]
                 and set(vocabulary["reports"]) == {"full-cp437", "box-block"}
                 and all(r["outputs"] == 6 and r["repeatConversions"] == 12 and r["formatAndPreviewValid"]
                         and r["maxEstimatedWorkUnits"] <= 125_000_000 and not r["networkAttempts"]
                         for r in vocabulary["reports"].values()))
        and result["singleArtifactAcrossAvailableStages"])
    out.mkdir(parents=True, exist_ok=True)
    (out / "SUMMARY.json").write_text(json.dumps(result, indent=2) + "\n")
    lines = ["# Structural synthesis qualification", "", "Generated from the actual reports in this directory; artistic judgments belong to the separate visual review.", "",
             f"Complete two-browser qualification: **{'PASS' if result['completeQualification'] else 'INCOMPLETE — inspect individual stage reports'}**.", "",
             "## Exact evaluator", ""]
    for value in sorted(hashes):
        lines += [f"SHA-256: `{value}`", ""]
    lines += ["## Actual conversion campaign", "", "| Browser | Experimental outputs / executions | Legacy outputs / executions | Original legacy identities | Warm experimental median / max | Peak child RSS |", "| --- | ---: | ---: | ---: | ---: | ---: |"]
    for name, data in browsers.items():
        e, b = data["experimental"], data["legacy"]
        lines += [f"| {name} {data['version']} | {e['outputs']} / {e['repeatConversions']} | {b['outputs']} / {b['repeatConversions']} | {data['legacyIdentity']['cases']} ({'pass' if data['legacyIdentity']['passed'] else 'incomplete'}) | {number(e['lastRepeatMedianMs'])} / {number(e['lastRepeatMaxMs'])} ms | {number(e['peakSummedChildRSSBytes']/1048576 if e['peakSummedChildRSSBytes'] else None)} MiB |"]
    lines += ["", "The original legacy source was also run twice per case. Its ANSI bytes, preview pixels and effective profiles are compared independently against the current legacy path. Each current output is parsed as classic CP437/SGR and rendered independently from the actual raster masks.", "",
              "## Preserved legacy controls", "",
              "A separate two-source campaign exercises both legacy styles with unchanged default profiles, version-1 migration plus Derez and alpha-trimmed filtering, and an alternate sample grid with optimal-estimation filtering. The defaults exercise edge-enhancement filtering. Both source revisions run every requested profile twice.", "",
              "| Browser | Current compatibility outputs / executions | Original ANSI/profile/pixel identities |", "| --- | ---: | ---: |"]
    for name, data in controls.items():
        lines += [f"| {name} {data['version']} | {data['legacy']['outputs']} / {data['legacy']['repeatConversions']} | {data['legacyIdentity']['cases']} ({'pass' if data['legacyIdentity']['passed'] else 'incomplete'}) |"]
    if not controls:
        lines += ["| unavailable | unavailable | unavailable |"]
    lines += ["", "## Matched vocabulary study", ""]
    if vocabulary:
        lines += [f"{vocabulary['browser']} {vocabulary['version']}: **{vocabulary['status']}**.", ""]
        if vocabulary['status'] == 'PASS' and vocabulary['matchedProfilesExceptVocabulary'] and vocabulary['actualCommonMaskPixelsIdentical']:
            lines += ["Twelve outputs were each converted twice, including a matched legacy industrial control for each vocabulary and source. Effective profiles differ only in vocabulary, and common glyph masks have identical native pixels. Every recorded conversion stays within the ordinary 125-million-unit ceiling.", "",
                      "[Open the full-CP437 / box-block comparison](authored-vocabulary/gallery.html). The independent reports and exact-source manifest accompany its ANSI, PNG and profile downloads.", ""]
        else:
            lines += ["This study is incomplete; inspect the run log and partial reports.", ""]
    else:
        lines += ["Unavailable; qualification is incomplete.", ""]
    lines += ["",
              "## Authoring and computational envelope", ""]
    for label, stage in (("Interaction", result["interaction"]), ("Envelope", result["envelope"])):
        lines += [f"{label}: **{stage['status']}**; cases {stage['cases']}." if stage else f"{label}: unavailable.", ""]
    if envelope:
        lines += ["| Browser / case | Outcome | Work estimate | Allocation estimate | Worker round trip |", "| --- | --- | ---: | ---: | ---: |"]
        for browser in envelope.get("browsers", []):
            for case in browser["records"]:
                lines += [f"| {browser['browser']} / {case['id']} | {case.get('outcome', case['status'])} | {number(case.get('estimatedWorkUnits', 0)/1e6)} M | {number(case.get('estimatedMemoryBytes', 0)/1048576)} MiB | {number(case.get('workerConversionRoundTripMs'))} ms |"]
        lines += [""]
    lines += ["## Per-output diagnostic comparisons", "", result["comparisonPolicy"], "",
              "The table uses Chromium when available, otherwise Firefox. Differences are experimental minus legacy. Higher crossing-edge support is useful; lower error or isolation can be useful, but neither implies better artwork on its own.", "",
              "| Output | Baseline | Δ RGB RMSE | Δ crossing support | Δ seam error | Δ isolated fraction |", "| --- | --- | ---: | ---: | ---: | ---: |"]
    selected = browsers.get("chromium", browsers.get("firefox", {}))
    for comparison in selected.get("comparisons", []):
        metrics = comparison["metrics"]
        values = [number(metrics[key]["difference"], 4) for key in ("rgbRMSE", "sourceEdgeContinuitySupport", "sourceRelativeSeamMAE", "isolatedGlyphFraction")]
        lines += ["| " + " | ".join([comparison["id"], comparison["baseline"].split("--", 1)[1], *values]) + " |"]
    lines += ["", "## Interpretation limits", "", *["- " + note for note in result["limits"]], ""]
    (out / "QUALIFICATION.md").write_text("\n".join(lines))
    print(json.dumps({"completeQualification": result["completeQualification"], "browsers": list(browsers), "output": str(out / "SUMMARY.json")}))


if __name__ == "__main__":
    main()
