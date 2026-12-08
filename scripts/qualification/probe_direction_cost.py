#!/usr/bin/env python3
"""Create an isolated research snapshot with a source/glyph tensor cost.

This never edits production synthesis. It copies an immutable IR-replay source
snapshot, changes only the directional unary term and its explicit work bound,
and records exact source hashes. The resulting replay accepts the same actual
browser-captured source and mask IR as the unmodified snapshot.
"""
import argparse
import hashlib
import json
from pathlib import Path


def replace_once(source, old, new):
    if source.count(old) != 1:
        raise ValueError("Prototype expects exactly one source fragment: " + old[:100])
    return source.replace(old, new)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--gain", type=float, default=.016)
    args = parser.parse_args()
    if not 0 < args.gain <= .2:
        raise ValueError("Research direction gain must be in (0,.2]")
    if args.snapshot.resolve() == args.output.resolve() or args.output.exists():
        raise ValueError("Choose a new output snapshot directory")
    paths = ["src/structure.js", "src/synthesis.js", "src/core.js", "tests/synthesis-ir-replay.mjs"]
    originals = {path: (args.snapshot / path).read_bytes() for path in paths}
    source = originals["src/synthesis.js"].decode()
    source = replace_once(source, "      structure:structure.workUnits,",
                          "      structure:structure.workUnits,\n      directionConfidence:P*3+C*12,")
    source = replace_once(source, "sum=[0,0,0];let sumSquare=0,sumChromaSquare=0;",
                          "sum=[0,0,0];let sumSquare=0,sumChromaSquare=0,sourceGradientEnergy=0;")
    source = replace_once(source, "q=(y*c.sample_width+x)*3;for(let k=0;k<3;k++){const v=target.pixels[at+k]",
                          "q=(y*c.sample_width+x)*3;sourceGradientEnergy+=analysis.tensorXX[at/3]+analysis.tensorYY[at/3];for(let k=0;k<3;k++){const v=target.pixels[at+k]")
    source = replace_once(source, "      const shapeCost=g=>{",
                          "      // Source contrast, in sampling-pixel units, gates directional pressure.\n"
                          "      // Normalized salience alone can overstate a smooth low-contrast ramp.\n"
                          "      const directionConfidence=clamp((Math.sqrt(sourceGradientEnergy/N)*Math.sqrt(c.cell_width/c.sample_width*c.cell_height/c.sample_height)-.015)/.08);\n"
                          "      const shapeCost=g=>{")
    source = replace_once(source,
                          "const mismatch=clamp((1-(ox*descriptors.orientation[g*2]+oy*descriptors.orientation[g*2+1]))*.5);",
                          "const glyphCoherence=descriptors.coherence[g],alignment=ox*descriptors.orientation[g*2]+oy*descriptors.orientation[g*2+1];\n"
                          "        const mismatch=clamp((sourceCoherence*sourceCoherence+glyphCoherence*glyphCoherence-2*sourceCoherence*glyphCoherence*alignment)*.25);")
    source = replace_once(source,
                          "s.structure*model.shape*.016*sal*sourceCoherence*descriptors.coherence[g]*mismatch",
                          f"s.structure*model.shape*{args.gain:.12g}*sal*sourceCoherence*directionConfidence*mismatch")
    changed = dict(originals)
    changed["src/synthesis.js"] = source.encode()
    for path, raw in changed.items():
        target = args.output / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(raw)
    digest = lambda raw: hashlib.sha256(raw).hexdigest()
    manifest = dict(
        note="Research-only directional unary ablation; production source unchanged.",
        directionGain=args.gain,
        definition="Squared difference of source/glyph anisotropy-weighted doubled-angle vectors, divided by4; gated by raw source RGB/luma tensor contrast.",
        contrastGate=dict(low=.015, width=.08, units="sampling-pixel gradient contrast"),
        additionalWork="3*samplePixels+12*cells; no new persistent arrays",
        originals={path: digest(raw) for path, raw in originals.items()},
        files={path: digest(raw) for path, raw in changed.items()},
    )
    (args.output / "source-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(json.dumps(dict(snapshot=str(args.output), synthesisSHA256=manifest["files"]["src/synthesis.js"], gain=args.gain)))


if __name__ == "__main__":
    main()
