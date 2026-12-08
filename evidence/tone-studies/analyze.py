#!/usr/bin/env python3
"""Recompute tone-study colour diagnostics from archived pixels, without fitting.

Pixel error compares PNG RGB to the captured sample raster expanded with nearest
neighbours. Cell-mean error measures low-frequency colour separately from glyph
texture. Neither measurement is a scalar assessment of artistic quality.
"""
import base64
import gzip
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent


def srgb_lab(rgb):
    a = np.asarray(rgb, dtype=np.float64) / 255
    linear = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
    xyz = linear @ np.array([
        [.4124564, .3575761, .1804375],
        [.2126729, .7151522, .0721750],
        [.0193339, .1191920, .9503041],
    ]).T
    xyz /= np.array([.95047, 1, 1.08883])
    f = np.where(xyz > 216 / 24389, np.cbrt(xyz), (24389 / 27 * xyz + 16) / 116)
    return np.stack((116 * f[..., 1] - 16,
                     500 * (f[..., 0] - f[..., 1]),
                     200 * (f[..., 1] - f[..., 2])), axis=-1)


def errors(source, output):
    return {
        "rgbRMSE": float(np.sqrt(np.mean((source - output) ** 2))),
        "meanDeltaE76": float(np.linalg.norm(srgb_lab(source) - srgb_lab(output), axis=-1).mean()),
    }


def main():
    manifest = json.loads((ROOT / "manifest.json").read_text())
    captures = json.loads((ROOT / "captures/manifest.json").read_text())
    for case, record in manifest.items():
        raw = gzip.decompress((ROOT / "captures" / (record["capture"] + ".json.gz")).read_bytes())
        if hashlib.sha256(raw).hexdigest() != captures[record["capture"]]["sha256"]:
            raise ValueError(f"Capture hash mismatch: {case}")
        ir = json.loads(raw)
        c = ir["config"]["canvas"]
        sw, sh = c["sample_width"], c["sample_height"]
        cw, ch = c["cell_width"], c["cell_height"]
        columns, rows = c["columns"], c["rows"]
        if cw % sw or ch % sh:
            raise ValueError("This archived metric requires an integer sample-to-native expansion")
        sampled = np.frombuffer(base64.b64decode(ir["source"]["pixelsBase64"]), dtype=np.uint8)
        sampled = sampled.reshape(rows * sh, columns * sw, 4)[..., :3].astype(np.float64)
        expanded = np.repeat(np.repeat(sampled, ch // sh, axis=0), cw // sw, axis=1)
        path = ROOT / case / (record["fixture"] + ".png")
        output_bytes = np.asarray(Image.open(path).convert("RGB"), dtype=np.uint8)
        if hashlib.sha256(output_bytes.tobytes()).hexdigest() != record["rgbSHA256"]:
            raise ValueError(f"PNG RGB hash mismatch: {case}")
        output = output_bytes.astype(np.float64)
        source_cells = sampled.reshape(rows, sh, columns, sw, 3).mean(axis=(1, 3))
        output_cells = output.reshape(rows, ch, columns, cw, 3).mean(axis=(1, 3))
        record["metrics"] = {
            "pixelVsNearestExpandedCapture": errors(expanded, output),
            "cellMean": errors(source_cells, output_cells),
            "cellMeanDefinition": "Arithmetic sRGB mean per character cell, then RGB RMSE / D65 CIE76 Lab distance; source uses captured sample pixels and output uses actual native glyph pixels.",
        }
        x0, y0, x1, y1 = record["crop"]["xyxy"]
        source_mean = expanded[y0:y1, x0:x1].mean(axis=(0, 1))
        output_mean = output[y0:y1, x0:x1].mean(axis=(0, 1))
        record["crop"]["meanDeltaE76"] = float(np.linalg.norm(srgb_lab(source_mean) - srgb_lab(output_mean)))
        print(f"{case:15s} pixel RMSE {record['metrics']['pixelVsNearestExpandedCapture']['rgbRMSE']:.3f} "
              f"cell-mean RMSE {record['metrics']['cellMean']['rgbRMSE']:.3f} "
              f"cell-mean DeltaE76 {record['metrics']['cellMean']['meanDeltaE76']:.3f}")
    (ROOT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    main()
