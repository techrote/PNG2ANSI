#!/usr/bin/env python3
"""Matched two-vocabulary artwork study using the exact offline browser runner."""
from pathlib import Path
import argparse
import hashlib
import html
import json
import os
import sys
import numpy as np
import psutil
import run_campaign

ROOT = Path(__file__).resolve().parents[2]
FIXTURES = ("01-press", "02-panel", "09-geometry")
MODES = {"01-press": "mechanical-ink", "02-panel": "mechanical-ink", "09-geometry": "architecture"}


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--html", type=Path, default=ROOT / "PNG2ANSI-web.html")
    parser.add_argument("--output", type=Path, default=ROOT / "evidence/structural-synthesis-002/authored-vocabulary")
    parser.add_argument("--browser", choices=("chromium", "firefox"), default="firefox")
    parser.add_argument("--expected-html-sha256")
    args = parser.parse_args()
    artifact_hash = sha(args.html)
    if args.expected_html_sha256 and artifact_hash != args.expected_html_sha256:
        raise ValueError("The standalone does not match the requested exact source")
    args.output.mkdir(parents=True, exist_ok=True)
    def write_manifest(value):
        temporary = args.output / "STUDY.json.tmp"
        temporary.write_text(json.dumps(value, indent=2) + "\n")
        temporary.replace(args.output / "STUDY.json")
    write_manifest(dict(formatVersion=1, status="RUNNING", htmlSHA256=artifact_hash, browser=args.browser))
    original_profile, original_argv = run_campaign.common_profile, sys.argv[:]
    reports, launches = {}, []
    try:
        for vocabulary in ("full-cp437", "box-block"):
            available = psutil.virtual_memory().available
            if available < 2 * 1024 ** 3:
                raise RuntimeError("Vocabulary study requires at least 2 GiB available host memory before browser launch")
            run_campaign.common_profile = lambda vocabulary=vocabulary: {**original_profile(), "vocabulary": vocabulary}
            sys.argv = ["run_campaign.py", "--html", str(args.html), "--browser", args.browser,
                        "--output", str(args.output / vocabulary), "--fixtures", *FIXTURES,
                        "--modes", "legacy-industrial", "mechanical-ink", "architecture", "--repeat", "2"]
            run_campaign.main()
            report = json.loads((args.output / vocabulary / "report.json").read_text())
            expected = {f"{fixture}--{mode}" for fixture in FIXTURES for mode in ("legacy-industrial", MODES[fixture])}
            assert len(report["records"]) == len(expected)
            assert {r["id"] for r in report["records"]} == expected
            assert report["htmlSHA256"] == artifact_hash and not report["networkAttempts"]
            assert all(r["repeatCount"] == 2 and r["formatValid"] and r["previewExportAgreement"] and r["workUnits"] <= 125_000_000 for r in report["records"])
            reports[vocabulary] = report
            launches.append(dict(vocabulary=vocabulary, availableHostMemoryBeforeLaunch=available))
            assert sha(args.html) == artifact_hash
    finally:
        run_campaign.common_profile, sys.argv = original_profile, original_argv

    full = {r["id"]: r for r in reports["full-cp437"]["records"]}
    box = {r["id"]: r for r in reports["box-block"]["records"]}
    assert reports["full-cp437"]["browserVersion"] == reports["box-block"]["browserVersion"]
    for identity in full:
        assert full[identity]["sourceSHA256"] == box[identity]["sourceSHA256"]
        profiles = []
        banks = []
        for vocabulary, record in (("full-cp437", full[identity]), ("box-block", box[identity])):
            profile = json.loads((args.output / vocabulary / (identity + ".json")).read_text())
            assert profile.pop("vocabulary") == vocabulary
            profiles.append(profile)
            with np.load(args.output / vocabulary / record["maskBank"]) as bank:
                banks.append({int(code): mask.copy() for code, mask in zip(bank["codes"], bank["masks"])})
        assert profiles[0] == profiles[1], "Only the vocabulary may change within a matched pair"
        assert set(banks[1]).issubset(banks[0])
        assert all(np.array_equal(banks[0][code], mask) for code, mask in banks[1].items())

    study = dict(formatVersion=1, status="PASS", htmlSHA256=artifact_hash, browser=args.browser,
                 browserVersion=reports["full-cp437"]["browserVersion"], outputCount=12, actualExecutions=24,
                 campaignHarnessSHA256=sha(Path(run_campaign.__file__)), studyHarnessSHA256=sha(Path(__file__)),
                 launches=launches, matchedProfilesExceptVocabulary=True, actualCommonMaskPixelsIdentical=True,
                 noWorkOverride=True, note="Each vocabulary has its own legacy industrial control. Both vocabularies use matched font16, 80x40 cells, 4x8 samples, neutral image controls and disabled nonlinear filtering.")
    (args.output / "README.md").write_text(
        "# Matched vocabulary study\n\n"
        f"Exact standalone SHA256: `{artifact_hash}`. Actual {args.browser} {study['browserVersion']}.\n\n"
        "Twelve outputs were each converted twice. All ANSI streams passed independent classic-format parsing and mask-based preview reconstruction. "
        "The two vocabulary choices use identical effective profiles except for vocabulary; common glyph masks have identical native pixels. "
        "Every conversion used the normal 125-million-unit limit, without an override. This is a supplementary authoring study, not a general ranking of vocabularies.\n\n"
        "Open `gallery.html` for source, legacy and experimental results at fit, native and enlarged scales. Each output has ANSI, PNG and effective-profile downloads. "
        "The parent visual review describes benefits and lost detail separately from these validation facts.\n\n"
        "Reproduce from the exact source package after installing the pinned qualification dependencies and the same browser build:\n\n"
        f"```sh\npython scripts/qualification/run_vocabulary_study.py --browser {args.browser} --expected-html-sha256 {artifact_hash}\n```\n")
    style = "body{margin:0;background:#10151d;color:#eee6d4;font:16px/1.5 system-ui,sans-serif}main,header{padding:28px;max-width:1800px;margin:auto}h1,h2,strong{color:#efc879}a{color:#8bd9df}.grid{display:grid;grid-template-columns:repeat(5,minmax(200px,1fr));gap:12px}figure{margin:0;padding:10px;background:#18232e;overflow:auto}img{display:block;width:100%;height:auto;image-rendering:pixelated}figcaption{padding-top:10px}section{margin:32px 0}select{padding:8px;font:inherit}body.native img{width:640px;max-width:none}body.zoom img{width:1280px;max-width:none}@media(max-width:1000px){.grid{grid-template-columns:repeat(2,minmax(180px,1fr))}}@media(max-width:500px){.grid{grid-template-columns:1fr}}"
    sections = []
    for fixture in FIXTURES:
        source = Path(os.path.relpath(ROOT / f"tests/fixtures/structural/{fixture}.png", args.output)).as_posix()
        figures = [f'<figure><img src="{html.escape(source)}" alt="Source {fixture}"><figcaption>Source</figcaption></figure>']
        for vocabulary in ("full-cp437", "box-block"):
            for mode in ("legacy-industrial", MODES[fixture]):
                record = next(r for r in reports[vocabulary]["records"] if r["id"] == f"{fixture}--{mode}")
                prefix = f"{vocabulary}/{record['id']}"
                figures.append(f'<figure><img src="{prefix}.png" alt="{vocabulary} {mode}"><figcaption><strong>{vocabulary} · {mode}</strong><br>{record["elapsedMs"][-1]:.1f} ms · {record["workUnits"]/1e6:.2f} M units<br><a href="{prefix}.ans" download>ANSI</a> · <a href="{prefix}.png" download>PNG</a> · <a href="{prefix}.json" download>Profile</a></figcaption></figure>')
        sections.append(f'<section><h2>{fixture}</h2><div class="grid">{"".join(figures)}</div></section>')
    (args.output / "gallery.html").write_text(
        f'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PNG2ANSI · Matched vocabulary study</title><style>{style}</style>'
        f'<header><h1>Authoring choice: full vocabulary or box/block</h1><p>Twelve actual outputs, each repeated twice in {html.escape(args.browser)} {html.escape(study["browserVersion"])}. Each vocabulary has its own matched legacy industrial control. Source, canvas, font and common settings stay fixed. All conversions remain within the default 125M ceiling.</p>'
        '<p>This comparison exposes what changes when the existing vocabulary control restricts the available shapes. Judge continuity, negative space and lost detail in the actual images.</p>'
        '<label>Scale <select onchange="document.body.className=this.value"><option value="fit">Fit comparison</option><option value="native">Native 1×</option><option value="zoom">Enlarged 2×</option></select></label> · <a href="STUDY.json">Exact-source manifest</a> · <a href="README.md">Reproduction</a></header><main>'
        + ''.join(sections) + '</main></html>')
    write_manifest(study)
    print(json.dumps(study, indent=2))


if __name__ == "__main__":
    main()
