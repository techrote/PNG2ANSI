#!/usr/bin/env python3
"""Reproduce the review crops from an extracted hosted campaign directory."""
import argparse
import hashlib
import json
from pathlib import Path

from PIL import Image

CASES = {
    "fern": ("06-fern", (176, 352, 496, 576), "organic"),
    "valley": ("05-valley", (160, 224, 416, 416), "restrained-photo"),
    "portrait": ("07-portrait", (208, 160, 464, 416), "restrained-photo"),
    "microforest": ("11-microforest", (96, 272, 352, 464), "organic"),
    "texture-regions": ("12-texture-regions", (256, 224, 512, 480), "structural"),
    "hopper": ("14-hopper-photo", (160, 176, 432, 448), "restrained-photo"),
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("gallery", type=Path, help="Directory containing SOURCE.json and chromium/")
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parent)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    source = json.loads((args.gallery / "SOURCE.json").read_text())
    manifest = {k: source[k] for k in (
        "sourceCommit", "sourceTree", "githubRunId", "commonCanvas", "sourceSHA256", "selectedGalleryBrowser"
    )}
    manifest["inspection"] = "Native 640x640 image plus nearest-neighbour 2x crops; source PNGs were inspected independently."
    manifest["cases"] = {}
    for name, (fixture, box, mode) in CASES.items():
        items = []
        for selected in ("legacy-photographic", mode):
            path = args.gallery / "chromium" / f"{fixture}--{selected}.png"
            target = args.output / f"{name}--{selected}--crop2x.png"
            image = Image.open(path).convert("RGB").crop(box)
            image.resize((image.width * 2, image.height * 2), Image.Resampling.NEAREST).save(target)
            items.append({"file": path.name, "pngSHA256": hashlib.sha256(path.read_bytes()).hexdigest(), "crop": target.name})
        manifest["cases"][name] = {"fixture": fixture, "box": list(box), "scale": 2, "outputs": items}
    (args.output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"Wrote {len(CASES) * 2} exact nearest-neighbour inspection crops")


if __name__ == "__main__":
    main()
