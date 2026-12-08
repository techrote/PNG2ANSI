#!/usr/bin/env python3
"""Exercise the distributed file:// application in actual Chromium and Firefox.

Requires Playwright and Pillow. No server, network fixture, or application shim.
All result bytes are downloaded through the visible UI. The ANSI parser below
is independent of the converter; preview comparison reads the displayed image.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import io
import json
import re
import struct
import sys
import time
import traceback
from contextlib import contextmanager
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts" / "qualification"))
from offline_browser import launch_options

WORKER_TRACE = r"""() => {
  const NativeWorker=globalThis.Worker;let serial=0;
  const trace=(worker,action,data={})=>console.debug('PNG2ANSI_WORKER_TRACE '+JSON.stringify({worker,action,atMs:performance.now(),id:data?.id,type:data?.type||'convert',phase:data?.phase,token:data?.token}));
  globalThis.Worker=class extends NativeWorker{
    constructor(...args){
      super(...args);this.__qualificationSerial=++serial;trace(this.__qualificationSerial,'created');
      this.addEventListener('message',event=>{if(['checkpoint','retired','error','result'].includes(event.data?.type))trace(this.__qualificationSerial,'received',event.data);});
    }
    postMessage(data,...rest){trace(this.__qualificationSerial,'sent',data);return super.postMessage(data,...rest);}
    terminate(){trace(this.__qualificationSerial,'terminate');return super.terminate();}
  };
}"""


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def parse_ansi(data: bytes, columns: int, rows: int) -> list[tuple[int, int, int]]:
    """Accept only classic SGR and printable CP437; assert fixed cell count."""
    cells = []
    offset = 0
    foreground, background, bright = 7, 0, False
    while offset < len(data):
        value = data[offset]
        if value == 27:
            match = re.match(rb"\x1b\[([0-9;]*)m", data[offset:])
            assert match, f"Invalid or non-SGR escape at byte {offset}"
            for code in (int(part) if part else 0 for part in match.group(1).split(b";")):
                if code == 0:
                    foreground, background, bright = 7, 0, False
                elif code == 1:
                    bright = True
                elif code == 22:
                    bright = False
                elif 30 <= code <= 37:
                    foreground = code - 30
                elif 40 <= code <= 47:
                    background = code - 40
                else:
                    raise AssertionError(f"Non-classic SGR {code}")
            offset += len(match.group(0))
        else:
            assert value >= 32, f"Unexpected control byte {value} at {offset}"
            cells.append((value, foreground + (8 if bright else 0), background))
            offset += 1
    assert len(cells) == columns * rows, (len(cells), columns, rows)
    assert data.endswith(b"\x1b[0m"), "Missing terminal colour reset"
    return cells


def write_ansi(cells: list[tuple[int, int, int]]) -> bytes:
    result = bytearray()
    previous = None
    for code, foreground, background in cells:
        state = (foreground, background)
        if state != previous:
            result.extend(f"\x1b[{1 if foreground >= 8 else 22};{30+foreground%8};{40+background}m".encode())
            previous = state
        result.append(code)
    result.extend(b"\x1b[0m")
    return bytes(result)


def wait_condition(page, expression: str, timeout: int = 30000, polling: int = 50):
    """Poll through DevTools without the page-side eval blocked by strict CSP."""
    deadline = time.monotonic() + timeout / 1000
    while time.monotonic() < deadline:
        value = page.evaluate(expression)
        if value:
            return value
        time.sleep(max(0.005, polling / 1000))
    raise TimeoutError(f"Condition did not become true within {timeout} ms: {expression}")


def upload_profile(page, profile: dict, name: str = "test-profile.json") -> None:
    page.locator("#config-file").set_input_files({"name": name, "mimeType": "application/json", "buffer": json.dumps(profile).encode()})
    wait_condition(page, "window.__PNG2ANSI_TEST__.pendingProfileReads===0")


def wait_ready(page, timeout: int = 120000) -> None:
    wait_condition(page, "document.querySelector('#status-dot').classList.contains('ready') || document.querySelector('#status-dot').classList.contains('error')", timeout=timeout)
    status = page.locator("#status").text_content()
    assert "error" not in page.locator("#status-dot").get_attribute("class"), status
    assert page.evaluate("window.__PNG2ANSI_TEST__.workerStats.active") == 0
    assert page.evaluate("Boolean(window.__PNG2ANSI_TEST__.result)"), status


def download(page, button: str, destination: Path) -> bytes:
    with page.expect_download(timeout=120000) as pending:
        page.locator(button).click()
    pending.value.save_as(destination)
    return destination.read_bytes()


def preview_pixels(page, selector: str = "#ansi-preview") -> tuple[int, int, bytes]:
    result = page.eval_on_selector(selector, """async image => {
      await image.decode(); const cv=document.createElement('canvas');
      cv.width=image.naturalWidth;cv.height=image.naturalHeight;
      const ctx=cv.getContext('2d');ctx.drawImage(image,0,0);
      const p=ctx.getImageData(0,0,cv.width,cv.height).data;
      let text='';for(let i=0;i<p.length;i+=8192)text+=String.fromCharCode(...p.subarray(i,i+8192));
      return {width:cv.width,height:cv.height,pixels:btoa(text)};
    }""")
    return result["width"], result["height"], base64.b64decode(result["pixels"])


def current_cells(page, baseline=False):
    return page.evaluate("""baseline => {
      const r=baseline?window.__PNG2ANSI_TEST__.baseline:window.__PNG2ANSI_TEST__.result;
      return Array.from(r.cells.codes,(code,i)=>[code,r.cells.fg[i],r.cells.bg[i]]);
    }""", baseline)


def run_browser(playwright, name: str, executable: str | None, artifact: Path, output: Path) -> dict:
    output.mkdir(parents=True, exist_ok=True)
    (output / "worker-events.jsonl").write_text("")
    report = {"browser": name, "artifact_sha256": digest(artifact.read_bytes()), "cases": [], "network_requests": [], "page_errors": [], "worker_events": []}
    page = None
    browser = None

    @contextmanager
    def case(title):
        start = time.perf_counter()
        entry = {"name": title}
        report["cases"].append(entry)
        try:
            yield entry
            entry["status"] = "PASS"
        except Exception as exc:
            entry["status"] = "FAIL"
            entry["error"] = str(exc)
            if page and not page.is_closed():
                try:
                    page.screenshot(path=str(output / "failure.png"), full_page=True, timeout=10000)
                except Exception:
                    pass
            raise
        finally:
            entry["seconds"] = round(time.perf_counter() - start, 4)
            print(f"{name}: {title}: {entry.get('status', 'ERROR')}", flush=True)

    try:
        with case("real browser launch and network-disabled file loading") as entry:
            options = launch_options(name, executable)
            browser = getattr(playwright, name).launch(**options)
            report["launch_protection"] = {"proxy": options.get("proxy"), "browser_service_networking_disabled": True}
            report["version"] = browser.version
            context = browser.new_context(viewport={"width": 1600, "height": 1100}, accept_downloads=True)
            context.set_offline(True)
            context.add_init_script(f"({WORKER_TRACE})();")
            page = context.new_page()
            page.on("request", lambda request: report["network_requests"].append(request.url) if request.url.startswith(("http:", "https:")) else None)
            page.on("pageerror", lambda error: report["page_errors"].append(str(error)))
            def record_worker_event(message):
                if message.text.startswith("PNG2ANSI_WORKER_TRACE "):
                    event = json.loads(message.text.split(" ", 1)[1])
                    report["worker_events"].append(event)
                    with (output / "worker-events.jsonl").open("a") as stream:
                        stream.write(json.dumps(event) + "\n")
            page.on("console", record_worker_event)
            page.goto(artifact.as_uri())
            wait_condition(page, "Boolean(window.__PNG2ANSI_TEST__)")
            assert page.evaluate("window.__PNG2ANSI_TEST__.offline") is True
            assert page.locator("#engine-select").input_value() == "legacy"
            assert page.evaluate("window.__PNG2ANSI_TEST__.config.schema_version") == 2
            assert page.locator("#download-ansi").is_disabled()
            entry["version"] = browser.version

        with case("v1 migration and all ordinary numeric controls remain accessible"):
            upload_profile(page, {"schema_version": 1, "canvas": {"columns": 32, "rows": 16}, "image": {"gamma": 1.2}})
            wait_condition(page, "window.__PNG2ANSI_TEST__.config.image.gamma===1.2")
            cfg = page.evaluate("window.__PNG2ANSI_TEST__.config")
            assert cfg["schema_version"] == 2 and cfg["nl_filter"]["enabled"] is True
            page.locator(".advanced").evaluate("element => element.open=true")
            missing = page.evaluate("""() => Object.keys(PNG2ANSI.LIMITS).filter(path => !path.startsWith('synthesis.') && !document.querySelector(`input[type=number][data-path="${path}"]`))""")
            assert not missing, missing
            upload_profile(page, {"schema_version": 2, "canvas": {"columns": 32, "rows": 16}, "vocabulary": "box-block"})
            wait_condition(page, "window.__PNG2ANSI_TEST__.config.vocabulary==='box-block'")

        with case("bundled sample makes a real legacy conversion") as entry:
            page.locator("#load-sample").click()
            wait_ready(page)
            entry["worker_stats"] = page.evaluate("window.__PNG2ANSI_TEST__.workerStats")
            legacy_ansi = download(page, "#download-ansi", output / "legacy.ans")
            legacy_png = download(page, "#download-png", output / "legacy.ans.png")
            legacy_profile = json.loads(download(page, "#download-config", output / "legacy.profile.json"))
            assert legacy_profile["schema_version"] == 2 and "synthesis" not in legacy_profile
            page.screenshot(path=str(output / "legacy-workspace.png"), full_page=True)

        with case("independent CP437, classic SGR, dimensions and ANSI round trip"):
            cells = parse_ansi(legacy_ansi, 32, 16)
            assert write_ansi(cells) == legacy_ansi
            assert [list(cell) for cell in cells] == current_cells(page)

        with case("displayed preview equals downloaded PNG pixels"):
            width, height, rgba = preview_pixels(page)
            png = Image.open(io.BytesIO(legacy_png)).convert("RGBA")
            assert png.size == (width, height) == (32 * 8, 16 * 16)
            assert png.tobytes() == rgba

        with case("repeat legacy conversion is byte-identical"):
            page.locator("#run-conversion").click()
            wait_ready(page)
            repeated = download(page, "#download-ansi", output / "legacy-repeat.ans")
            assert repeated == legacy_ansi

        with case("explicit v3 engine and complete slider plus numeric control access"):
            page.locator("#engine-select").select_option("synthesis")
            wait_ready(page)
            assert page.evaluate("window.__PNG2ANSI_TEST__.config.schema_version") == 3
            missing = page.evaluate("""() => Object.entries(window.__PNG2ANSI_TEST__.config.synthesis).filter(([key,value])=>typeof value==='number').filter(([key])=>!document.querySelector(`input[type=number][data-path="synthesis.${key}"]`) || !document.querySelector(`input[type=range][data-path="synthesis.${key}"]`)).map(([key])=>key)""")
            assert not missing, missing
            page.locator("#field-synthesis-texture-value").fill("0.27")
            page.locator("#field-synthesis-texture-value").press("Enter")
            wait_ready(page)
            assert page.evaluate("window.__PNG2ANSI_TEST__.config.synthesis.texture") == 0.27
            assert page.locator("#field-synthesis-texture").input_value() == "0.27"
            page.locator("#field-synthesis-texture-value").fill("")
            page.locator("#field-synthesis-texture-value").press("Enter")
            assert page.evaluate("window.__PNG2ANSI_TEST__.config.synthesis.texture") == 0.27
            assert page.locator("#field-synthesis-texture-value").input_value() == "0.27"
            clipped = page.evaluate("""() => {
              const ctx=document.createElement('canvas').getContext('2d');
              return [...document.querySelectorAll('input[type=number]')].filter(input=>input.offsetParent!==null).filter(input=>{
                const style=getComputedStyle(input);ctx.font=style.fontSize+' '+style.fontFamily;
                return input.getBoundingClientRect().width<ctx.measureText(input.value).width+24;
              }).map(input=>({id:input.id,value:input.value,width:input.getBoundingClientRect().width}));
            }""")
            assert not clipped, f"Numeric value clipped by spinner gutter: {clipped}"
            page.locator("#run-conversion").click()
            wait_ready(page)

        with case("font boundary diagnosis follows actual masks and explicit geometry choices") as entry:
            page.locator(".diagnostics-panel").evaluate("element=>element.open=true")
            before = page.evaluate("window.__PNG2ANSI_TEST__.config")
            assert before["canvas"]["font_size"] == 14
            raster = page.evaluate("window.__PNG2ANSI_TEST__.result.diagnostics.fontRaster")
            entry["font14"] = raster
            assert raster["bottom"] == 0
            assert page.locator("#font-raster-notice").is_visible()
            assert "bottom" in page.locator("#font-raster-notice").text_content()
            assert page.locator("label[for='field-style']").text_content() == "Legacy comparison style"
            assert page.evaluate("window.__PNG2ANSI_TEST__.config") == before, "A diagnostic must not change the profile"
            font_size_input = page.locator('input[type="number"][data-path="canvas.font_size"]')
            font_size_input.fill("16")
            font_size_input.press("Enter")
            wait_ready(page)
            raster = page.evaluate("window.__PNG2ANSI_TEST__.result.diagnostics.fontRaster")
            entry["font16"] = raster
            assert all(raster[face] > 0 for face in ("left", "right", "top", "bottom"))
            assert page.locator("#font-raster-notice").count() == 0
            page.screenshot(path=str(output / "font16-geometry.png"), full_page=True)
            font_size_input.fill("14")
            font_size_input.press("Enter")
            wait_ready(page)
            assert page.locator("#font-raster-notice").is_visible()
            page.locator(".diagnostics-panel").evaluate("element=>element.open=false")

        with case("all synthesis modes run through the real worker") as entry:
            modes = page.locator("#field-synthesis-mode option").evaluate_all("options=>options.map(o=>o.value)")
            entry["modes"] = modes
            for mode in modes:
                page.locator("#field-synthesis-mode").select_option(mode)
                if mode == page.evaluate("window.__PNG2ANSI_TEST__.result?.config.synthesis.mode"):
                    page.locator("#run-conversion").click()
                wait_ready(page)
                assert page.evaluate("window.__PNG2ANSI_TEST__.result.config.synthesis.mode") == mode
                data = download(page, "#download-ansi", output / f"mode-{mode}.ans")
                assert write_ansi(parse_ansi(data, 32, 16)) == data
            page.locator("#field-synthesis-mode").select_option("structural")
            wait_ready(page)

        with case("matched comparison is sequential and fully costed") as entry:
            before = page.evaluate("window.__PNG2ANSI_TEST__.workerStats")
            page.locator("#compare-legacy").check()
            wait_ready(page)
            entry["worker_stats"] = page.evaluate("window.__PNG2ANSI_TEST__.workerStats")
            assert entry["worker_stats"]["created"] == before["created"] + 1
            assert entry["worker_stats"]["results"] == before["results"] + 2
            assert entry["worker_stats"]["maxActive"] == 1
            assert page.locator("#legacy-panel").is_visible()
            assert "synthesis +" in page.locator("#estimate-detail").text_content()
            synthesis_ansi = download(page, "#download-ansi", output / "synthesis.ans")
            synthesis_png = download(page, "#download-png", output / "synthesis.ans.png")
            synthesis_profile = json.loads(download(page, "#download-config", output / "synthesis.profile.json"))
            baseline_ansi = download(page, "#download-legacy-ansi", output / "comparison-legacy.ans")
            assert baseline_ansi == legacy_ansi
            assert [list(cell) for cell in parse_ansi(baseline_ansi, 32, 16)] == current_cells(page, baseline=True)
            assert synthesis_profile["schema_version"] == 3
            page.screenshot(path=str(output / "comparison-workspace.png"), full_page=True)

        with case("native and enlarged previews preserve PNG export identity"):
            for mode in ("result", "glyph-grid", "edges", "palette", "regions"):
                page.locator("#inspection-mode").select_option(mode)
                page.locator("#preview-scale").select_option("2")
                assert page.locator("#result-frame").evaluate("e=>Math.round(e.getBoundingClientRect().width)") == 32 * 8 * 2
                page.locator("#output-stage").screenshot(path=str(output / f"inspection-{mode}-2x.png"))
                data = download(page, "#download-png", output / f"inspection-{mode}.png")
                assert data == synthesis_png, mode
            page.locator("#inspection-mode").select_option("result")
            page.locator("#preview-scale").select_option("1")
            width, height, pixels = preview_pixels(page)
            assert Image.open(io.BytesIO(synthesis_png)).convert("RGBA").tobytes() == pixels
            assert (width, height) == (256, 256)
            page.locator("#output-stage").screenshot(path=str(output / "synthesis-native.png"))
            page.locator("#preview-scale").select_option("fit")

        with case("repeat v3 conversion and profile import reproduce exact bytes"):
            page.locator("#compare-legacy").uncheck()
            wait_ready(page)
            upload_profile(page, synthesis_profile)
            wait_ready(page)
            assert download(page, "#download-ansi", output / "synthesis-repeat.ans") == synthesis_ansi

        with case("unsupported, mixed-version and invalid profiles reject transactionally"):
            previous = page.evaluate("window.__PNG2ANSI_TEST__.config")
            for invalid in ({"schema_version": 99}, {"schema_version": 2, "synthesis": {"mode": "structural"}}, {"schema_version": 3, "synthesis": {"mode": "unsupported"}}, {"schema_version": 2, "canvas": {"columns": 513}}):
                upload_profile(page, invalid, "invalid.json")
                wait_condition(page, "document.querySelector('#status').textContent.startsWith('Profile error:')")
                assert page.evaluate("window.__PNG2ANSI_TEST__.config") == previous

        with case("late profile reads cannot overwrite newer edits or imports"):
            result = page.evaluate("""async () => {
              const api=window.__PNG2ANSI_TEST__;let release;
              const old=api.importProfile({size:20,text:()=>new Promise(resolve=>release=resolve)});
              const next=PNG2ANSI.clone(api.config);next.image.gamma=1.3;
              await api.importProfile(new File([JSON.stringify(next)],'new.json'));
              release(JSON.stringify({schema_version:2,image:{gamma:2}}));await old;
              return api.config.image.gamma;
            }""")
            assert result == 1.3
            wait_ready(page)

        with case("invalid image and excessive source dimensions preserve current source"):
            old_source = page.evaluate("window.__PNG2ANSI_TEST__.sourceName")
            page.locator("#source-file").set_input_files({"name": "invalid.png", "mimeType": "image/png", "buffer": b"not a png"})
            wait_condition(page, "document.querySelector('#status').textContent.startsWith('Image error:')")
            assert page.evaluate("window.__PNG2ANSI_TEST__.sourceName") == old_source
            oversized = b"\x89PNG\r\n\x1a\n" + b"\x00\x00\x00\x0dIHDR" + struct.pack(">II", 32768, 32768)
            page.locator("#source-file").set_input_files({"name": "oversized.png", "mimeType": "image/png", "buffer": oversized})
            wait_condition(page, "document.querySelector('#status').textContent.includes('pixel')")
            assert page.evaluate("window.__PNG2ANSI_TEST__.sourceName") == old_source

        with case("racing source loads retain the latest successfully chosen image"):
            result = page.evaluate("""async () => {
              const api=window.__PNG2ANSI_TEST__,source=api.bundledSampleFile(),slow=new File([source],'slow.png'),header=await slow.slice(0,262144).arrayBuffer();let release;
              Object.defineProperty(slow,'slice',{value:()=>({arrayBuffer:()=>new Promise(resolve=>release=resolve)})});
              const pending=api.loadSource(slow);await api.loadSource(new File([source],'latest.png'));release(header);await pending;return api.sourceName;
            }""")
            assert result == "latest.png"
            wait_ready(page)

        with case("PNG JPEG WebP and BMP source formats decode and convert"):
            image = Image.new("RGB", (96, 64))
            image.putdata([(x * 255 // 95, y * 255 // 63, (x * 3 + y * 5) % 256) for y in range(64) for x in range(96)])
            for extension, format_name, mime in (("png", "PNG", "image/png"), ("jpg", "JPEG", "image/jpeg"), ("webp", "WEBP", "image/webp"), ("bmp", "BMP", "image/bmp")):
                buffer = io.BytesIO();image.save(buffer, format=format_name)
                page.locator("#source-file").set_input_files({"name": f"format.{extension}", "mimeType": mime, "buffer": buffer.getvalue()})
                wait_ready(page)
                assert page.evaluate("window.__PNG2ANSI_TEST__.sourceName") == f"format.{extension}"

        with case("large JPEG metadata is bounded and dimensions are checked before decoding"):
            image = Image.new("RGB", (96, 64), (120, 180, 80))
            buffer = io.BytesIO();image.save(buffer, format="JPEG")
            plain = buffer.getvalue()
            padded = plain[:2] + (b"\xff\xe2" + struct.pack(">H", 60002) + b"\x00" * 60000) * 6 + plain[2:]
            checked = page.evaluate("""async encoded => {const raw=atob(encoded),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));return inspectImageHeader(new File([bytes],'metadata.jpg'));}""", base64.b64encode(padded).decode())
            assert (checked["width"], checked["height"]) == (96, 64)
            page.locator("#source-file").set_input_files({"name": "metadata.jpg", "mimeType": "image/jpeg", "buffer": padded})
            wait_ready(page)

        with case("reference vocabulary restriction and actual frequency metadata"):
            reference = b"\x1b[1;36;40m" + bytes([32, 176, 177, 178, 179, 196, 196, 196, 218, 191, 192, 217]) + b"\x1b[0m"
            page.locator("#reference-files").set_input_files({"name": "shapes.ans", "mimeType": "application/octet-stream", "buffer": reference})
            wait_ready(page)
            assert page.evaluate("window.__PNG2ANSI_TEST__.references") == 1
            output_bytes = download(page, "#download-ansi", output / "reference-restricted.ans")
            allowed = {32, 176, 177, 178, 179, 196, 218, 191, 192, 217}
            assert {code for code, _, _ in parse_ansi(output_bytes, 32, 16)} <= allowed

        with case("clearing references fences a pending asynchronous reference import"):
            result = page.evaluate("""async () => {
              const api=window.__PNG2ANSI_TEST__;let release;
              const pending=api.loadReferences([{name:'late.ans',size:2,arrayBuffer:()=>new Promise(resolve=>release=resolve)}]);
              api.clearReferences();release(new Uint8Array([65,66]).buffer);await pending;return api.references;
            }""")
            assert result == 0
            wait_ready(page)

        with case("comparison sum is rejected even when each component is individually allowed"):
            page.locator("#compare-legacy").check()
            wait_ready(page)
            units = page.evaluate("""() => {const c=window.__PNG2ANSI_TEST__.config,n=PNG2ANSI.vocabularies()[c.vocabulary].length;return PNG2ANSI.workloadUnits(c,n)+PNG2ANSI.workloadUnits(PNG2ANSI.legacyConfig(c),n)}""")
            old_started = page.evaluate("window.__PNG2ANSI_TEST__.workerStats.started")
            page.locator("#max-work-units").fill(str(units - 1));page.locator("#max-work-units").press("Enter")
            assert page.locator("#status-dot").get_attribute("class").endswith("error")
            assert "Comparison requires" in page.locator("#status").text_content()
            assert page.evaluate("window.__PNG2ANSI_TEST__.workerStats.started") == old_started
            page.locator("#compare-legacy").uncheck()
            page.locator("#max-work-units").fill("125000000");page.locator("#max-work-units").press("Enter")
            wait_ready(page)

        with case("maximum canvas cannot bypass the independent memory guard"):
            saved = page.evaluate("window.__PNG2ANSI_TEST__.config")
            oversized = json.loads(json.dumps(saved))
            oversized["canvas"].update(columns=512, rows=512, cell_width=32, cell_height=64, sample_width=16, sample_height=32)
            old_started = page.evaluate("window.__PNG2ANSI_TEST__.workerStats.started")
            upload_profile(page, oversized)
            wait_condition(page, "document.querySelector('#status-dot').classList.contains('error')")
            page.locator("#override-go").click()
            assert "memory" in page.locator("#status").text_content().lower()
            assert page.evaluate("window.__PNG2ANSI_TEST__.workerStats.started") == old_started
            upload_profile(page, saved)
            wait_ready(page)

        with case("cancellation immediately stops expensive fitting and prevents late publication") as entry:
            saved = page.evaluate("window.__PNG2ANSI_TEST__.config")
            heavy = json.loads(json.dumps(saved))
            heavy["canvas"].update(columns=64, rows=32, sample_width=16, sample_height=32)
            heavy["synthesis"].update(passes=6, candidates=12)
            page.locator("#max-work-units").fill("9007199254740991");page.locator("#max-work-units").press("Enter")
            upload_profile(page, heavy)
            wait_condition(page, "window.__PNG2ANSI_TEST__.workerStats.phase==='fit'", timeout=60000, polling=5)
            old_completed = page.evaluate("window.__PNG2ANSI_TEST__.workerStats.completed")
            page.locator("#cancel-conversion").evaluate("button=>button.click()")
            assert page.evaluate("window.__PNG2ANSI_TEST__.workerStats.active") == 0
            assert page.evaluate("window.__PNG2ANSI_TEST__.result") is None
            page.wait_for_timeout(400)
            assert page.evaluate("window.__PNG2ANSI_TEST__.workerStats.completed") == old_completed
            entry["worker_stats"] = page.evaluate("window.__PNG2ANSI_TEST__.workerStats")
            page.locator("#max-work-units").fill("125000000");page.locator("#max-work-units").press("Enter")
            upload_profile(page, saved)
            wait_ready(page)

        with case("repeated cancellation during native preparation retires safely without overlap") as entry:
            saved = page.evaluate("window.__PNG2ANSI_TEST__.config")
            heavy = json.loads(json.dumps(saved))
            heavy["canvas"].update(columns=64, rows=32, sample_width=16, sample_height=32)
            heavy["synthesis"].update(passes=6, candidates=12)
            page.locator("#max-work-units").fill("9007199254740991");page.locator("#max-work-units").press("Enter")
            upload_profile(page, heavy)
            entry["retirements"] = []
            before_completed = page.evaluate("window.__PNG2ANSI_TEST__.workerStats.completed")
            before_retired = page.evaluate("window.__PNG2ANSI_TEST__.workerStats.retired")
            for iteration in range(12):
                if iteration:
                    page.locator("#run-conversion").click()
                stats = wait_condition(page, """() => {
                  const api=window.__PNG2ANSI_TEST__;
                  if(api.workerStats.phase!=='prepare')return null;
                  document.querySelector('#cancel-conversion').click();return api.workerStats;
                }""", timeout=60000, polling=5)
                assert stats["active"] == 1 and stats["retiring"] == 1
                assert page.locator("#cancel-conversion").is_disabled()
                assert page.evaluate("window.__PNG2ANSI_TEST__.result") is None
                start = time.perf_counter()
                wait_condition(page, "window.__PNG2ANSI_TEST__.workerStats.active===0", timeout=60000, polling=10)
                entry["retirements"].append({"iteration": iteration, "milliseconds": round((time.perf_counter()-start)*1000, 2)})
                assert page.evaluate("window.__PNG2ANSI_TEST__.workerStats.completed") == before_completed
                assert page.evaluate("window.__PNG2ANSI_TEST__.workerStats.retired") == before_retired + iteration + 1
            stats = page.evaluate("window.__PNG2ANSI_TEST__.workerStats")
            assert stats["maxActive"] == 1 and stats["created"] == stats["terminated"]
            entry["worker_stats"] = stats
            page.locator("#max-work-units").fill("125000000");page.locator("#max-work-units").press("Enter")
            upload_profile(page, saved)
            wait_ready(page)

        with case("rapid control changes coalesce to one latest job"):
            before = page.evaluate("window.__PNG2ANSI_TEST__.workerStats.started")
            page.evaluate("""() => {const e=document.querySelector('#field-image-gamma');for(const v of [1.1,1.2,1.4,1.5]){e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}}""")
            wait_ready(page)
            assert page.evaluate("window.__PNG2ANSI_TEST__.result.config.image.gamma") == 1.5
            assert page.evaluate("window.__PNG2ANSI_TEST__.workerStats.started") == before + 1

        with case("obsolete worker messages cannot replace current results"):
            result = page.evaluate("""() => {
              const api=window.__PNG2ANSI_TEST__,before=document.querySelector('#ansi-preview').src,status=document.querySelector('#status').textContent;
              handleWorkerMessage({data:{id:api.job-1,type:'error',message:'STALE SHOULD NOT DISPLAY'}});
              handleWorkerMessage({data:{id:api.job-1,type:'result',ansi:new ArrayBuffer(1),png:new ArrayBuffer(1)}});
              return before===document.querySelector('#ansi-preview').src && status===document.querySelector('#status').textContent;
            }""")
            assert result is True

        with case("repeated worker lifecycle stays at one worker and releases each completed worker") as entry:
            for _ in range(3):
                page.locator("#run-conversion").click();wait_ready(page)
            entry["worker_stats"] = page.evaluate("window.__PNG2ANSI_TEST__.workerStats")
            assert entry["worker_stats"]["maxActive"] == 1
            assert entry["worker_stats"]["active"] == 0
            assert entry["worker_stats"]["created"] == entry["worker_stats"]["terminated"]

        with case("responsive layout, themes and native-scale inspection remain accessible"):
            page.locator("#preview-scale").select_option("fit")
            page.set_viewport_size({"width": 430, "height": 932})
            page.screenshot(path=str(output / "mobile-workspace.png"), full_page=True)
            assert page.locator("#engine-select").is_visible()
            assert page.locator("#field-synthesis-structure-value").is_visible()
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+3"), "Mobile page overflows horizontally"
            page.set_viewport_size({"width": 1600, "height": 1100})
            for theme in ("industrial-chase", "magical-forest", "spectral-gremlin", "cyber-fab", "basic-bios"):
                page.locator("#theme-select").select_option(theme)
                assert page.evaluate("window.__PNG2ANSI_TEST__.theme") == theme
            page.locator("#theme-select").select_option("cyber-fab")
            page.screenshot(path=str(output / "final-workspace.png"), full_page=True)

        with case("legacy engine restores portable v2 exports without experimental keys"):
            page.locator("#engine-select").select_option("legacy")
            wait_ready(page)
            profile = json.loads(download(page, "#download-config", output / "restored-v2.profile.json"))
            assert profile["schema_version"] == 2 and "synthesis" not in profile
            assert page.locator("#compare-legacy").is_disabled()
            assert page.locator("label[for='field-style']").text_content() == "Style"

        with case("no application network requests or unhandled script errors"):
            assert not report["network_requests"], report["network_requests"]
            assert not report["page_errors"], report["page_errors"]
        report["status"] = "PASS"
    except Exception as exc:
        report["status"] = "FAIL"
        report["error"] = str(exc)
        report["traceback"] = traceback.format_exc()
    finally:
        if browser:
            try:
                browser.close()
            except Exception:
                pass
        (output / "report.json").write_text(json.dumps(report, indent=2) + "\n")
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifact", type=Path, default=Path("PNG2ANSI-web.html"))
    parser.add_argument("--out", type=Path, default=Path("artifacts/browser"))
    parser.add_argument("--browser", choices=("both", "chromium", "firefox"), default="both")
    parser.add_argument("--chromium", help="Optional explicit Chromium executable")
    parser.add_argument("--firefox", help="Optional explicit Firefox executable")
    args = parser.parse_args()
    artifact = args.artifact.resolve()
    args.out.mkdir(parents=True, exist_ok=True)
    reports = []
    with sync_playwright() as playwright:
        for name in (["chromium", "firefox"] if args.browser == "both" else [args.browser]):
            reports.append(run_browser(playwright, name, getattr(args, name), artifact, args.out / name))
    result = {"artifact": artifact.name, "artifact_sha256": digest(artifact.read_bytes()), "status": "PASS" if all(report["status"] == "PASS" for report in reports) else "FAIL", "browsers": reports}
    (args.out / "report.json").write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps({"status": result["status"], "cases": {report["browser"]: len(report["cases"]) for report in reports}}, indent=2), flush=True)
    return 0 if result["status"] == "PASS" else 1


if __name__ == "__main__":
    sys.exit(main())
