#!/usr/bin/env python3
"""Create an isolated ink-only shared-port-presence objective snapshot.

Research harness only: production source is never changed. Uses precomputed
four-bin face ink, source-conditioned tangent crossings and a nonseparable
missing-shared-support cost. Actual raster masks are retained unchanged.
"""
import argparse
import hashlib
import json
from pathlib import Path


def replace_once(source, old, new):
    if source.count(old) != 1:
        raise ValueError("Prototype expects exactly one source fragment: " + old[:120])
    return source.replace(old, new)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--gain", type=float, default=.3)
    args = parser.parse_args()
    if not 0 < args.gain <= 2:
        raise ValueError("Research shared-port gain must be in (0,2]")
    if args.snapshot.resolve() == args.output.resolve() or args.output.exists():
        raise ValueError("Choose a new output snapshot directory")
    paths = ["src/structure.js", "src/synthesis.js", "src/core.js", "tests/synthesis-ir-replay.mjs"]
    originals = {path: (args.snapshot / path).read_bytes() for path in paths}
    source = originals["src/synthesis.js"].decode()
    source = replace_once(source, "      structure:structure.workUnits,",
                          '      structure:structure.workUnits,\n      sharedPorts:["mechanical-ink","architecture"].includes(s.mode)?C*(K+1)*16*6+(C*K*4*s.passes+C*2*(s.passes+1))*16:0,')
    source = replace_once(source, "+131072);", '+(["mechanical-ink","architecture"].includes(s.mode)?C*(K+1)*16*4:0)+131072);')
    source = replace_once(source, "    progress?.(.15);",
                          '    const outlinePairs=model.target==="ink"||model.target==="linework",targetInk=outlinePairs?new Float32Array(C*16):null;\n'
                          '    if(outlinePairs)for(let i=0;i<C*16;i++)targetInk[i]=luma(features.edges[i*3],features.edges[i*3+1],features.edges[i*3+2]);\n'
                          '    progress?.(.15);')
    source = replace_once(source, "candidateMean=new Float32Array(C*K*3),",
                          "candidateMean=new Float32Array(C*K*3),candidateInk=outlinePairs?new Float32Array(C*K*16):null,")
    source = replace_once(source,
                          "for(let e=0;e<16;e++)for(let k=0;k<3;k++)candidateEdges[at*EDGE_VALUES+e*3+k]=b[k]+descriptors.edges[g*16+e]*(f[k]-b[k]);",
                          "for(let e=0;e<16;e++)for(let k=0;k<3;k++)candidateEdges[at*EDGE_VALUES+e*3+k]=b[k]+descriptors.edges[g*16+e]*(f[k]-b[k]);\n"
                          "        if(outlinePairs)for(let e=0;e<16;e++){const offset=at*EDGE_VALUES+e*3;candidateInk[at*16+e]=luma(candidateEdges[offset],candidateEdges[offset+1],candidateEdges[offset+2]);}")
    source = replace_once(source, "    const pair=(cell,a,other,b,axis)=>{",
                          f"    const sharedPortGain=s.continuity*model.link*{args.gain:.12g};\n    const pair=(cell,a,other,b,axis)=>{{")
    source = replace_once(source,
                          "      return link*seam+regionWeight*colour/(1+barrier*16)+directionWeight*directional;",
                          "      let sharedMissing=0;\n"
                          "      if(outlinePairs){\n"
                          "        for(let bin=0;bin<4;bin++){\n"
                          "          const wanted=Math.min(targetInk[cell*16+leftSide*4+bin],targetInk[other*16+rightSide*4+bin]);\n"
                          "          const present=Math.min(candidateInk[at*16+leftSide*4+bin],candidateInk[bt*16+rightSide*4+bin]);\n"
                          "          const missing=Math.max(0,wanted-present);sharedMissing+=missing*missing*.25;\n"
                          "        }\n"
                          "        const tangentX=(analysis.orientation[cell*2]+analysis.orientation[other*2])*.5,crossing=axis===0?(1+tangentX)*.5:(1-tangentX)*.5;\n"
                          "        const sourceGate=Math.min(analysis.coherence[cell],analysis.coherence[other])*alignment*clamp((crossing-.25)/.75);\n"
                          "        sharedMissing*=sharedPortGain*sourceGate;\n"
                          "      }\n"
                          "      return link*seam+regionWeight*colour/(1+barrier*16)+directionWeight*directional+sharedMissing;")
    changed = dict(originals)
    changed["src/synthesis.js"] = source.encode()
    for path, raw in changed.items():
        target = args.output / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(raw)
    digest = lambda raw: hashlib.sha256(raw).hexdigest()
    manifest = dict(
        note="Research-only ink/linework shared-port objective; production source and all glyph masks unchanged.",
        sharedPortGain=args.gain,
        definition="Mean four-bin squared positive deficit between min(source face ink) and min(candidate face ink), gated by source tangent crossing/coherence/alignment.",
        additionalWork="Ink modes only: C*(K+1)*16*6+(C*K*4*passes+C*2*(passes+1))*16 units",
        additionalMemory="Ink modes only: C*(K+1)*16*4 bytes for scalar target and candidate face-ink arrays",
        originals={path: digest(raw) for path, raw in originals.items()},
        files={path: digest(raw) for path, raw in changed.items()},
    )
    (args.output / "source-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(json.dumps(dict(snapshot=str(args.output), synthesisSHA256=manifest["files"]["src/synthesis.js"], gain=args.gain)))


if __name__ == "__main__":
    main()
