#!/usr/bin/env python3
"""Add a small precomputed endpoint unary term to a shared-port snapshot."""
import argparse
import hashlib
import json
from pathlib import Path

from probe_shared_port_cost import replace_once


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--gain", type=float, default=.25)
    args = parser.parse_args()
    if not 0 < args.gain <= 1 or args.output.exists():
        raise ValueError("Choose a new output directory and endpoint gain in (0,1]")
    paths = ["src/structure.js", "src/synthesis.js", "src/core.js", "tests/synthesis-ir-replay.mjs"]
    originals = {path: (args.snapshot / path).read_bytes() for path in paths}
    source = originals["src/synthesis.js"].decode()
    source = replace_once(source, "      structure:structure.workUnits,",
                          '      structure:structure.workUnits,\n      sharedPortEndpoints:["mechanical-ink","architecture"].includes(s.mode)?C*2*32+C*K*16*6+C*K*2:0,')
    # Frozen B77bc6ca: ink backgrounds are exactly [0], so at most two
    # foreground/background pairs can be evaluated per shortlisted glyph.
    # This tightens loop cardinality, not the cost assigned to one evaluation.
    pair_work = 52 if "s.palette_size*15+2*12+4*52+K*3" in source else 48
    source = replace_once(source, f"s.palette_size*15+2*12+4*{pair_work}+K*3",
                          f"s.palette_size*15+2*12+(colourSynthesis?4:2)*{pair_work}+K*3")
    endpoint = f"""    let endpointInitialSelections=0;
    if(outlinePairs){{
      const endpointGain={args.gain:.12g};
      for(let cell=0;cell<C;cell++)for(let axis=0;axis<2;axis++){{
        if(axis===0?cell%c.columns+1>=c.columns:cell+c.columns>=C)continue;
        const other=cell+(axis===0?1:c.columns),leftSide=axis===0?1:3,rightSide=axis===0?0:2;
        const alignment=clamp((1+analysis.orientation[cell*2]*analysis.orientation[other*2]+analysis.orientation[cell*2+1]*analysis.orientation[other*2+1])*.5);
        const tangentX=(analysis.orientation[cell*2]+analysis.orientation[other*2])*.5,crossing=axis===0?(1+tangentX)*.5:(1-tangentX)*.5;
        const weight=sharedPortGain*endpointGain*Math.min(analysis.coherence[cell],analysis.coherence[other])*alignment*clamp((crossing-.25)/.75);
        if(!weight)continue;
        for(let endpoint=0;endpoint<2;endpoint++){{
          const owner=endpoint===0?cell:other,side=endpoint===0?leftSide:rightSide;
          for(let slot=0;slot<count[owner];slot++){{
            const at=owner*K+slot;let missingCost=0;
            for(let bin=0;bin<4;bin++){{
              const wanted=Math.min(targetInk[cell*16+leftSide*4+bin],targetInk[other*16+rightSide*4+bin]);
              const missing=Math.max(0,wanted-candidateInk[at*16+side*4+bin]);missingCost+=missing*missing;
            }}
            unary[at]+=weight*missingCost*.25;
          }}
        }}
      }}
      // Candidate ordering was established before this additional unary term.
      // Start coordinate descent from the new unary minimum, deterministically.
      for(let cell=0;cell<C;cell++){{
        let best=0;for(let slot=1;slot<count[cell];slot++)if(unary[cell*K+slot]<unary[cell*K+best]-1e-12)best=slot;
        selected[cell]=best;if(best)endpointInitialSelections++;
      }}
    }}
"""
    source = replace_once(source, "    const pair=(cell,a,other,b,axis)=>{", endpoint + "    const pair=(cell,a,other,b,axis)=>{")
    source = replace_once(source, "diagnostics:{mode:s.mode,", "diagnostics:{mode:s.mode,endpointInitialSelections,")
    changed = dict(originals)
    changed["src/synthesis.js"] = source.encode()
    for path, raw in changed.items():
        target = args.output / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(raw)
    digest = lambda raw: hashlib.sha256(raw).hexdigest()
    manifest = dict(
        note="Research-only endpoint unary preparation added to an existing shared-port objective; actual masks unchanged.",
        endpointGain=args.gain,
        colourPairEvaluationUnits=pair_work,
        definition="Source-conditioned squared per-endpoint ink deficit, summed once into candidate unary; actual initial selection is recomputed for this objective.",
        additionalWork="Ink modes only: C*2*32+C*K*16*6+C*K*2; no extra persistent arrays",
        cardinalityCorrection="Ink/architecture evaluate at most2 colour pairs per shortlisted glyph because their background set is[0]; colour modes remain bounded by4.",
        originals={path: digest(raw) for path, raw in originals.items()},
        files={path: digest(raw) for path, raw in changed.items()},
    )
    (args.output / "source-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(json.dumps(dict(snapshot=str(args.output), synthesisSHA256=manifest["files"]["src/synthesis.js"], gain=args.gain)))


if __name__ == "__main__":
    main()
