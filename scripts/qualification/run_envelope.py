#!/usr/bin/env python3
"""Measure real conversions and enforced limits through the embedded UI worker.

The production WORKER_SOURCE is unchanged. A small appended RPC exposes its
cached, actual glyph masks after conversion for independent ANSI rasterization.
Each case gets a fresh worker; completed workers are released before the next
case. Native graphics phases use the same acknowledgements as the application.
"""
from __future__ import annotations

import argparse
import base64
import datetime as dt
import hashlib
import io
import json
import os
import platform
import shutil
import threading
import time
import traceback
from pathlib import Path

import numpy as np
import psutil
from PIL import Image
from playwright.sync_api import sync_playwright

from ansi_format import PALETTE, independent_render, parse_classic
from offline_browser import launch_options

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SOURCE = ROOT / "tests/fixtures/structural/01-press.png"
PROFILE_PATH = Path(__file__).with_name("envelope_profiles.json")

MASK_RPC = r"""
const __envelopeProductionHandler=self.onmessage;
self.onmessage=async event=>{
  if(event.data.type!=="qualification:masks")return __envelopeProductionHandler(event);
  const {id,config,codes}=event.data;
  try{
    const bank=await PNG2ANSI.glyphMasks(codes,config.canvas),size=config.canvas.cell_width*config.canvas.cell_height;
    const hi=new Float32Array(bank.codes.length*size);
    bank.hi.forEach((mask,index)=>hi.set(mask,index*size));
    self.postMessage({id,type:"qualification:masks",codes:bank.codes,size,
      endian:new Uint8Array(new Uint16Array([1]).buffer)[0]===1?"little":"big",hi:hi.buffer},[hi.buffer]);
  }catch(error){self.postMessage({id,type:"qualification:masks-error",message:error?.message||String(error)});}
};
"""

SETUP = r"""async rpc=>{
  if(typeof WORKER_SOURCE!=="string"||typeof PNG2ANSI.validateMemory!=="function")throw new Error("This evaluator requires the structural application's embedded production worker and memory guard");
  if(!WORKER_SOURCE.includes('workPolicy.checkpoint("prepare")'))throw new Error("Safe phase checkpoints are required before oversized refusal tests can run");
  window.__envelopeRPC=rpc;
  window.__envelopeWorkers={active:0,maxActive:0,created:0,terminated:0};
  const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
  const font=WORKER_SOURCE.match(/const FONT_BASE64\s*=\s*"([^"]+)"/);
  if(!font)throw new Error("Cannot identify the actual embedded font bytes");
  const [workerSourceSHA256,embeddedFontSHA256]=await Promise.all([digest(new TextEncoder().encode(WORKER_SOURCE)),digest(Uint8Array.from(atob(font[1]),ch=>ch.charCodeAt(0)))]);
  return {workerSourceSHA256,embeddedFontSHA256,
    maxMemoryBytes:PNG2ANSI.MAX_MEMORY_BYTES,maxWorkUnits:PNG2ANSI.MAX_WORK_UNITS,palette:PNG2ANSI.PALETTE};
}"""

PREPARE = r"""profile=>{
  const config=PNG2ANSI.configFrom(profile),codes=PNG2ANSI.vocabularies()[config.vocabulary];
  return {config,codes,estimatedWorkUnits:PNG2ANSI.workloadUnits(config,codes.length),estimatedMemoryBytes:PNG2ANSI.memoryEstimate(config,codes.length)};
}"""

RUN = r"""async ({prepared,source,policy,expectedOutcome,id,timeoutMs})=>{
  const stats=window.__envelopeWorkers;
  if(stats.active!==0)throw new Error("A prior qualification worker has not been released");
  const decodeStart=performance.now(),raw=atob(source),bytes=Uint8Array.from(raw,ch=>ch.charCodeAt(0));
  let bitmap=await createImageBitmap(new Blob([bytes],{type:"image/png"}));
  const sourceDecodeMs=performance.now()-decodeStart,phaseSequence=[];
  const url=URL.createObjectURL(new Blob([WORKER_SOURCE,"\n",window.__envelopeRPC],{type:"text/javascript"}));
  let worker;
  try{worker=new Worker(url);}catch(error){bitmap.close();throw error;}finally{URL.revokeObjectURL(url);}
  stats.active++;stats.created++;stats.maxActive=Math.max(stats.maxActive,stats.active);
  const start=performance.now();let phase="paused",timedOut=false,settled=false,timer=null,converted=null,maskStart=0,roundTripMs=0;
  const encode=value=>{const data=value instanceof Uint8Array?value:new Uint8Array(value);let text="";for(let i=0;i<data.length;i+=16384)text+=String.fromCharCode(...data.subarray(i,i+16384));return btoa(text);};
  return await new Promise((resolve,reject)=>{
    const release=()=>{
      if(settled)return false;settled=true;clearTimeout(timer);
      worker.onmessage=null;worker.onerror=null;worker.terminate();worker=null;
      stats.active--;stats.terminated++;bitmap?.close();bitmap=null;return true;
    };
    const fail=message=>{if(release())reject(new Error(message));};
    const finish=result=>{if(release())resolve({...result,sourceDecodeMs,phaseSequence,workerStats:{...stats}});};
    timer=setTimeout(()=>{
      timedOut=true;
      if(phase!=="prepare"&&phase!=="render")fail("Qualification conversion exceeded its time bound");
    },timeoutMs);
    worker.onerror=event=>fail(`Production worker error: ${event.message||"unknown error"}`);
    worker.onmessage=event=>{
      const message=event.data;if(message.id!==id)return;
      if(message.type==="checkpoint"){
        const entry={phase:message.phase,atMs:performance.now()-start};phaseSequence.push(entry);
        console.debug("PNG2ANSI_ENVELOPE_PHASE "+JSON.stringify({id,...entry}));
        if(timedOut){fail("Native phase retired after qualification timeout");return;}
        if(expectedOutcome==="REFUSED"){
          finish({outcome:"UNEXPECTED_ENTRY",message:"Production guards allowed a refused case to reach preparation; evaluator stopped it at the safe checkpoint before native allocation",workerConversionRoundTripMs:performance.now()-start});return;
        }
        phase=message.phase;
        worker.postMessage({id,type:"continue",phase:message.phase,token:message.token});return;
      }
      if(message.type==="progress")return;
      if(message.type==="error"){
        finish({outcome:"REFUSED",message:message.message,workerConversionRoundTripMs:performance.now()-start});return;
      }
      if(message.type==="result"){
        if(timedOut){fail("Completed conversion exceeded qualification timeout");return;}
        if(message.final===false){fail("Envelope cases require one conversion without legacy comparison");return;}
        converted=message;roundTripMs=performance.now()-start;maskStart=performance.now();
        worker.postMessage({id,type:"qualification:masks",config:prepared.config,codes:prepared.codes});return;
      }
      if(message.type==="qualification:masks-error"){fail(message.message);return;}
      if(message.type==="qualification:masks"){
        if(!converted){fail("Mask RPC arrived without completed conversion");return;}
        const result={outcome:"CONVERTED",workerConversionRoundTripMs:roundTripMs,maskRpcMs:performance.now()-maskStart,
          productionElapsedMs:converted.elapsedMs,productionTotalElapsedMs:converted.totalElapsedMs,timing:converted.timing,
          workUnits:converted.workUnits,memoryBytes:converted.memoryBytes,width:converted.width,height:converted.height,glyphCount:converted.glyphCount,
          ansi:encode(converted.ansi),png:encode(converted.png),diagnostics:converted.diagnostics,
          cells:Object.fromEntries(Object.entries(converted.cells).map(([key,value])=>[key,Array.from(value)])),
          masks:{codes:message.codes,size:message.size,endian:message.endian,data:encode(message.hi)}};
        converted=null;finish(result);
      }
    };
    try{worker.postMessage({id,bitmap,config:prepared.config,codes:prepared.codes,compareLegacy:false,
      maxWorkUnits:policy.maxWorkUnits,overrideWorkLimit:policy.overrideWorkLimit},[bitmap]);bitmap=null;}
    catch(error){fail(error?.message||String(error));}
  });
}"""


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def save_json(path: Path, value) -> None:
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, indent=2) + "\n")
    temporary.replace(path)


class RSSMonitor:
    """Sample whole child-process RSS, distinctly from algorithm estimates."""
    def __init__(self):
        self.stop = threading.Event()
        self.samples = 0
        self.peak = 0
        self.runner_peak = 0
        self.baseline = self.children_rss()

    @staticmethod
    def children_rss():
        total = 0
        for child in psutil.Process().children(recursive=True):
            try:
                total += child.memory_info().rss
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                pass
        return total

    def sample(self):
        while not self.stop.is_set():
            self.peak = max(self.peak, self.children_rss())
            self.runner_peak = max(self.runner_peak, psutil.Process().memory_info().rss)
            self.samples += 1
            self.stop.wait(.05)

    def __enter__(self):
        self.thread = threading.Thread(target=self.sample, daemon=True)
        self.thread.start()
        return self

    def __exit__(self, *_):
        self.stop.set()
        self.thread.join()
        self.final = self.children_rss()

    def report(self):
        return {"baselineSummedChildRSSBytes": self.baseline, "peakSummedChildRSSBytes": self.peak,
                "finalSummedChildRSSBytes": self.final, "peakRunnerRSSBytes": self.runner_peak,
                "rssSampleIntervalMs": 50, "rssSamples": self.samples}


def validate_and_save(result, prepared, directory, stem, font_sha):
    started = time.perf_counter()
    config = prepared["config"]
    canvas = config["canvas"]
    ansi, png = base64.b64decode(result["ansi"]), base64.b64decode(result["png"])
    cells = parse_classic(ansi, canvas["columns"], canvas["rows"])
    assert set(cells["codes"].ravel().tolist()) <= set(prepared["codes"]), "Output escaped the selected vocabulary"
    for name in ("codes", "fg", "bg"):
        assert np.array_equal(cells[name].ravel(), np.asarray(result["cells"][name])), f"ANSI/worker {name} disagreement"
    packed = result["masks"]
    raw_masks = base64.b64decode(packed["data"])
    values = np.frombuffer(raw_masks, dtype="<f4" if packed["endian"] == "little" else ">f4").reshape(len(packed["codes"]), packed["size"])
    mask_map = dict(zip(packed["codes"], values))
    assert np.array_equal(np.asarray(packed["codes"])[np.asarray(result["cells"]["chosen"])], cells["codes"].ravel()), "Chosen-mask/CP437 disagreement"
    preview = Image.open(io.BytesIO(png)).convert("RGBA")
    expected_size = (canvas["columns"] * canvas["cell_width"], canvas["rows"] * canvas["cell_height"])
    assert preview.size == expected_size == (result["width"], result["height"]), "Incorrect PNG dimensions"
    assert preview.getchannel("A").getextrema() == (255, 255), "ANSI preview must be opaque"
    independently_rendered = independent_render(cells, mask_map, canvas["cell_width"], canvas["cell_height"])
    assert np.array_equal(independently_rendered, np.asarray(preview.convert("RGB"))), "Independent ANSI raster disagrees with PNG export"
    mask_sha = sha256(bytes(packed["codes"]) + values.astype("<f4").tobytes() + json.dumps(canvas, sort_keys=True).encode() + font_sha.encode())
    mask_name = f"masks-{mask_sha[:20]}.npz"
    if not (directory / mask_name).exists():
        np.savez_compressed(directory / mask_name, codes=np.asarray(packed["codes"], dtype=np.uint16),
                            masks=values.reshape(-1, canvas["cell_height"], canvas["cell_width"]),
                            fontSHA256=font_sha, maskSHA256=mask_sha)
    (directory / f"{stem}.ans").write_bytes(ansi)
    (directory / f"{stem}.png").write_bytes(png)
    return {"formatValid": True, "previewExportAgreement": True, "cellAgreement": True,
            "ansiSHA256": sha256(ansi), "pngSHA256": sha256(png), "maskSHA256": mask_sha,
            "maskBank": mask_name, "ansiBytes": len(ansi), "pngBytes": len(png),
            "independentValidationMs": (time.perf_counter() - started) * 1000}


def run_browser(playwright, browser_name, executable, args, cases, source, artifact_sha):
    directory = args.output / browser_name
    directory.mkdir(parents=True, exist_ok=True)
    report = {"browser": browser_name, "htmlSHA256": artifact_sha, "sourceSHA256": sha256(source),
              "records": [], "phaseEvents": [], "networkAttempts": [], "pageErrors": [], "browserCrashed": False, "browserDisconnected": False, "status": "RUNNING"}
    browser = None
    closing = False
    try:
        options = launch_options(browser_name, executable)
        browser = getattr(playwright, browser_name).launch(**options)
        browser.on("disconnected", lambda: report.update(browserDisconnected=True) if not closing else None)
        report["browserVersion"] = browser.version
        report["launchProtection"] = {"proxy": options.get("proxy"), "browserServiceNetworkingDisabled": True}
        context = browser.new_context(viewport={"width": 1440, "height": 1000})
        context.set_offline(True)
        page = context.new_page()
        page.on("request", lambda request: report["networkAttempts"].append(request.url) if request.url.startswith(("http:", "https:")) else None)
        page.on("pageerror", lambda error: report["pageErrors"].append(str(error)))
        page.on("crash", lambda: report.update(browserCrashed=True))
        def capture_phase(message):
            if message.text.startswith("PNG2ANSI_ENVELOPE_PHASE "):
                report["phaseEvents"].append(json.loads(message.text.split(" ", 1)[1]))
                save_json(directory / "report.json", report)
        page.on("console", capture_phase)
        page.goto((args.output / "evaluator.html").resolve().as_uri())
        report["runtime"] = page.evaluate(SETUP, MASK_RPC)
        assert report["runtime"]["maxWorkUnits"] == 125000000, "Established default work ceiling changed"
        assert np.array_equal(np.asarray(report["runtime"]["palette"]), PALETTE), "Classic preview palette changed"
        font_sha = report["runtime"]["embeddedFontSHA256"]
        report["checkoutFontMatchesEmbedded"] = font_sha == sha256((ROOT / "assets/DejaVuSansMono.ttf").read_bytes())
        encoded_source = base64.b64encode(source).decode()
        for index, case in enumerate(cases, 1):
            record = {"id": case["id"], "expectedOutcome": case["expectedOutcome"],
                      "policy": {key: case[key] for key in ("maxWorkUnits", "overrideWorkLimit")}, "status": "RUNNING"}
            report["records"].append(record)
            try:
                prepared = page.evaluate(PREPARE, case["profile"])
                record.update({key: value for key, value in prepared.items() if key != "codes"})
                record["sourceGlyphCount"] = len(prepared["codes"])
                record["fixedMemoryBoundBytes"] = report["runtime"]["maxMemoryBytes"]
                save_json(directory / f"{case['id']}.profile.json", prepared["config"])
                save_json(directory / "report.json", report)
                started = time.perf_counter()
                monitor = RSSMonitor()
                try:
                    with monitor:
                        result = page.evaluate(RUN, {"prepared": prepared, "source": encoded_source, "policy": record["policy"],
                                                     "expectedOutcome": case["expectedOutcome"], "id": index, "timeoutMs": 180000})
                finally:
                    record["qualificationRpcMs"] = (time.perf_counter() - started) * 1000
                    record.update(monitor.report())
                record.update({key: value for key, value in result.items() if key not in ("ansi", "png", "masks", "cells")})
                assert result["outcome"] == case["expectedOutcome"], result.get("message", "Unexpected conversion outcome")
                assert result["workerStats"]["maxActive"] == 1 and result["workerStats"]["active"] == 0, "Worker overlap or incomplete release"
                if result["outcome"] == "REFUSED":
                    assert case["expectedReason"] in result["message"].lower(), result["message"]
                    assert not result["phaseSequence"], "Refused work reached font/canvas preparation"
                    record["refusedBeforeNativePreparation"] = True
                else:
                    assert [entry["phase"] for entry in result["phaseSequence"]] == ["prepare", "fit", "render", "complete"]
                    assert record["estimatedWorkUnits"] <= record["policy"]["maxWorkUnits"]
                    assert record["estimatedMemoryBytes"] <= record["fixedMemoryBoundBytes"]
                    record.update(validate_and_save(result, prepared, directory, case["id"], font_sha))
                record["status"] = "PASS"
            except Exception as error:
                record.update(status="FAIL", error=str(error), traceback=traceback.format_exc())
            print(f"{browser_name}: {case['id']}: {record['status']} {record.get('outcome', '')} · {record.get('estimatedWorkUnits', 0)/1e6:.2f}M units · {record.get('workerConversionRoundTripMs', 0):.1f}ms", flush=True)
            save_json(directory / "report.json", report)
            if report["browserCrashed"] or report["browserDisconnected"]:
                report["notRunCases"] = [case["id"] for case in cases[index:]]
                break
        report["qualificationWorkerStats"] = page.evaluate("window.__envelopeWorkers")
        assert len(report["records"]) == len(cases), "Not all envelope cases ran"
        assert all(record["status"] == "PASS" for record in report["records"]), "One or more envelope cases failed"
        assert not report["networkAttempts"] and not report["pageErrors"], "Unexpected application networking or page errors"
        report["status"] = "PASS"
    except Exception as error:
        report.update(status="FAIL", error=str(error), traceback=traceback.format_exc())
    finally:
        closing = True
        if browser:
            try:
                browser.close()
            except Exception:
                pass
        save_json(directory / "report.json", report)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--html", "--artifact", dest="html", type=Path, default=ROOT / "PNG2ANSI-web.html")
    parser.add_argument("--output", "--out", dest="output", type=Path, default=ROOT / "evidence/structural-synthesis-002/envelope")
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--browser", choices=("both", "chromium", "firefox"), default="both")
    parser.add_argument("--chromium", default=os.environ.get("CHROMIUM"))
    parser.add_argument("--firefox", default=os.environ.get("FIREFOX"))
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    source = args.source.read_bytes()
    with Image.open(io.BytesIO(source)) as image:
        assert image.format == "PNG", "Envelope source must be the exact PNG raster"
        source_dimensions = image.size
    assert 0 < len(source) <= 64 * 1024 * 1024, "Envelope source exceeds the application's encoded-file bound"
    assert 0 < source_dimensions[0] * source_dimensions[1] <= 16777216 and max(source_dimensions) <= 32768, "Envelope source exceeds the application's decoded-image bound"
    artifact = args.html.read_bytes()
    artifact_sha = sha256(artifact)
    cases = json.loads(PROFILE_PATH.read_text())["cases"]
    cases_by_id = {case["id"]: case for case in cases}
    for case in cases:
        if case.get("sameProfileAs"):
            assert case["profile"] == cases_by_id[case["sameProfileAs"]]["profile"], "Workload refusal and raised-limit cases must use identical profiles"
    (args.output / "source.png").write_bytes(source)
    (args.output / "evaluator.html").write_bytes(artifact)
    shutil.copyfile(PROFILE_PATH, args.output / "requested-profiles.json")
    reports = []
    with sync_playwright() as playwright:
        for name in (["chromium", "firefox"] if args.browser == "both" else [args.browser]):
            reports.append(run_browser(playwright, name, getattr(args, name), args, cases, source, artifact_sha))
    result = {"formatVersion": 1, "createdUTC": dt.datetime.now(dt.timezone.utc).isoformat(), "htmlSHA256": artifact_sha,
              "harnessSHA256": sha256(Path(__file__).read_bytes()), "profileManifestSHA256": sha256(PROFILE_PATH.read_bytes()),
              "sourceSHA256": sha256(source), "sourceDimensions": source_dimensions, "sourcePath": str(args.source),
              "platform": platform.platform(), "python": platform.python_version(), "browsers": reports,
              "status": "PASS" if all(report["status"] == "PASS" for report in reports) else "FAIL",
              "notes": ["Every case uses the exact embedded production worker plus an appended read-only mask RPC; each worker is released after its completed RPC before the next case.",
                        "Estimated work units and memory bytes are algorithmic preflight estimates, not observed RSS.",
                        "Summed child RSS samples browser, renderer and Playwright processes every 50ms. Shared pages may be counted more than once and allocator retention can persist between workers; it is not isolated converter allocation.",
                        "Worker round-trip latency includes fresh-worker initialization, native preparation, synthesis and PNG export. The mask RPC, Python validation and transport measurements are recorded separately.",
                        "The 100x50 and 128x64 low-sample cases use explicit 150M runtime ceilings after the audited cost model refused them at 125M. The large 128x64 case uses an explicit 250M ceiling. All three use overrideWorkLimit=false; the default ceiling remains 125M.",
                        "The maximum-canvas refusal deliberately sets overrideWorkLimit=true to prove the independent memory guard.",
                        "A refusal case that reaches a preparation checkpoint is stopped safely by the evaluator and marked FAIL before native allocation."]}
    if sha256(args.html.read_bytes()) != artifact_sha:
        result.update(status="FAIL", error="Input standalone changed during qualification")
    save_json(args.output / "report.json", result)
    print(json.dumps({"status": result["status"], "htmlSHA256": artifact_sha,
                      "cases": {report["browser"]: len(report["records"]) for report in reports}}, indent=2), flush=True)
    return 0 if result["status"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
