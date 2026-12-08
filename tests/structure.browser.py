"""Optional actual-font descriptor checks in a real offline browser worker.

Requires Python Playwright and an installed browser. No browser download and no
network requests are performed. The shipping core's glyphMasks implementation
loads the bundled font inside the same WorkerGlobalScope used by the app.
"""
from __future__ import annotations

import argparse
import base64
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--browser", choices=("firefox", "chromium"), default="firefox")
parser.add_argument("--executable", type=Path, help="Explicit installed browser executable")
parser.add_argument("--output", type=Path, help="Optional JSON evidence destination")
parser.add_argument("--core-root", type=Path, default=ROOT, help="Core checkout for isolated specialist integration")
args = parser.parse_args()
font = base64.b64encode((args.core_root / "assets/DejaVuSansMono.ttf").read_bytes()).decode()
core = (args.core_root / "src/core.js").read_text().replace("__FONT_BASE64__", font)
structure = (ROOT / "src/structure.js").read_text()
worker = structure + "\n" + core + r"""
self.onmessage = async () => {
  try {
    const assert = (condition, message) => { if (!condition) throw new Error(message); };
    assert(typeof PNG2ANSI.glyphMasks === "function", "Integration core must expose production glyphMasks");
    const cases = [];
    for (const dimensions of [[8,16,4,8,14], [8,8,4,4,8], [12,24,6,12,20], [4,8,1,1,7]]) {
      const [cell_width,cell_height,sample_width,sample_height,font_size] = dimensions;
      const canvas = {columns:80, rows:40, cell_width, cell_height, sample_width, sample_height, font_size};
      const masks = await PNG2ANSI.glyphMasks(PNG2ANSI.vocabularies()["full-cp437"], canvas);
      const descriptor = PNG2ANSIStructure.describeGlyphs(masks, canvas);
      let numericFields = 0;
      for (const [name, values] of Object.entries(descriptor)) if (ArrayBuffer.isView(values)) {
        numericFields++;
        for (const value of values) assert(Number.isFinite(value), `${name} contains nonfinite data`);
      }
      const named = {};
      for (const char of ["─", "│", "/", "\\", "┌", "┼", "█", "▄", "▀", "░", "▒", "▓"]) {
        const index = masks.codes.indexOf(PNG2ANSI.CP437.indexOf(char));
        assert(index >= 0, `missing ${char} at ${dimensions}`);
        named[char] = { code:masks.codes[index], coverage:descriptor.coverage[index],
          orientation:Array.from(descriptor.orientation.slice(index*2,index*2+2)),
          coherence:descriptor.coherence[index], complexity:descriptor.complexity[index],
          components:descriptor.components[index], holes:descriptor.holes[index] };
      }
      assert(named["─"].orientation[0] > .9, "Raster horizontal orientation");
      assert(named["│"].orientation[0] < -.9, "Raster vertical orientation");
      assert(named["/"].orientation[1] < -.5, "Raster slash orientation");
      assert(named["\\"].orientation[1] > .5, "Raster backslash orientation");
      const indices = [5, 20, 35], subset = {codes:indices.map(i=>masks.codes[i]), hi:indices.map(i=>masks.hi[i]), low:indices.map(i=>masks.low[i])};
      const sub = PNG2ANSIStructure.describeGlyphs(subset, canvas);
      for (let g=0;g<indices.length;g++) {
        assert(sub.mean[g] === descriptor.mean[indices[g]], "Restricted vocabulary coverage changed");
        for(let j=0;j<16;j++)assert(sub.edges[g*16+j]===descriptor.edges[indices[g]*16+j], "Restricted vocabulary edges changed");
      }
      cases.push({dimensions, glyphCount:masks.codes.length, numericFields, referenceSubset:subset.codes, named});
    }
    self.postMessage({ok:true,cases});
  } catch(error) { self.postMessage({ok:false,error:error.message,stack:error.stack}); }
};
"""
with sync_playwright() as playwright:
    browser_type = getattr(playwright, args.browser)
    options = {"headless": True}
    if args.executable:
        options["executable_path"] = str(args.executable)
    browser = browser_type.launch(**options)
    page = browser.new_page()
    requests = []
    page.on("request", lambda request: requests.append(request.url))
    result = page.evaluate("""script => new Promise((resolve,reject) => {
      const url=URL.createObjectURL(new Blob([script],{type:'text/javascript'}));
      const worker=new Worker(url); URL.revokeObjectURL(url);
      worker.onmessage=event=>{worker.terminate();resolve(event.data)};
      worker.onerror=event=>{worker.terminate();reject(new Error(event.message))};
      worker.postMessage({});
    })""", worker)
    result.update(browser=args.browser, browser_version=browser.version,
                  network_requests=[url for url in requests if url.startswith(("http:", "https:"))])
    browser.close()
if result["network_requests"]:
    result.update(ok=False, error="Unexpected network requests")
encoded = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
if args.output:
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(encoded)
print(encoded)
raise SystemExit(0 if result.get("ok") else 1)
