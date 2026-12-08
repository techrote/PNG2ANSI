import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {test} from "node:test";
import vm from "node:vm";

const scope={console,performance};scope.globalThis=scope;vm.createContext(scope);
for(const name of ["structure","synthesis","core"])vm.runInContext(await readFile(new URL(`../src/${name}.js`,import.meta.url),"utf8"),scope,{filename:`${name}.js`});
const app=scope.PNG2ANSI,api=scope.PNG2ANSISynthesis;
function configuration(mode,passes=2,continuity=.65){return app.configFrom({schema_version:3,canvas:{columns:16,rows:8,cell_width:4,cell_height:8,sample_width:4,sample_height:8,font_size:8},synthesis:{mode,passes,continuity,palette_size:16}});}
function fixture(config){
  const shapes=[()=>0,()=>1,(x,y)=>+(x===1),(x,y)=>+(y===3),(x,y)=>+(x===1||y===3),(x,y)=>+(x===Math.floor(y/2)),(x,y)=>+(x===3-Math.floor(y/2)),(x,y)=>+(x===1&&y<7),(x,y)=>+(x===1||y===1&&x>1||y===3&&x>1),x=>+(x<2)];
  const hi=shapes.map(fn=>Float32Array.from({length:32},(_,i)=>fn(i%4,Math.floor(i/4))));
  const masks={codes:[32,219,179,196,197,92,47,91,70,221],hi,low:hi.map(m=>new Float32Array(m))};
  const width=config.canvas.columns*4,height=config.canvas.rows*8,pixels=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const line=x%13===1||y%17===3||Math.abs(y-.65*x-7)<1.4,rgb=line?[224,216,198]:[17,23,29],i=(y*width+x)*4;
    pixels.set([...rgb,255],i);
  }
  return{masks,source:{width,height,pixels}};
}
const signature=r=>[...r.chosen,...r.fg,...r.bg].join(",");

test("ink candidate colour-pair cardinality is at most two per shortlisted glyph",()=>{
  for(const mode of ["mechanical-ink","architecture"]){
    const config=configuration(mode),{masks,source}=fixture(config),result=api.fit(source,masks,config,null,{palette:app.PALETTE});
    const cells=config.canvas.columns*config.canvas.rows,shortlist=Math.min(api.SHORTLIST,masks.codes.length);
    assert.ok(result.diagnostics.evaluatedCandidates>cells*shortlist,"Fixture must exercise two-colour alternatives");
    assert.ok(result.diagnostics.evaluatedCandidates<=cells*shortlist*2,"A third pair would invalidate the reduced ink estimator");
    assert.ok([...result.bg].every(index=>index===0),"Ink pair bound requires exactly one legal background");
  }
});

test("endpoint initialisation and complete shared-port objective are deterministic and monotone",()=>{
  for(const mode of ["mechanical-ink","architecture"]){
    const config=configuration(mode),zero=configuration(mode,0),{masks,source}=fixture(config);
    const run=c=>api.fit(source,masks,c,null,{palette:app.PALETTE});
    const initial=run(zero),repeat=run(zero),refined=run(config);
    assert.equal(signature(initial),signature(repeat));
    assert.equal(initial.diagnostics.initialEnergy,refined.diagnostics.initialEnergy);
    assert.equal(initial.diagnostics.endpointInitialSelections,refined.diagnostics.endpointInitialSelections);
    for(let i=1;i<refined.diagnostics.energy.length;i++)assert.ok(refined.diagnostics.energy[i]<=refined.diagnostics.energy[i-1]+1e-9);
    assert.ok(refined.diagnostics.finalEnergy<=initial.diagnostics.finalEnergy+1e-9);
    const disabled=run(configuration(mode,0,0));assert.equal(disabled.diagnostics.endpointInitialSelections,0);
  }
});

test("ink-only port preparation is charged and full default conversions remain within 125M",()=>{
  const ordinary=app.configFrom({schema_version:3,synthesis:{mode:"structural"}}),volume=api.estimate(ordinary,224);
  assert.equal(volume.breakdown.sharedPorts,0);assert.equal(volume.breakdown.sharedPortEndpoints,0);
  for(const mode of ["mechanical-ink","architecture"]){
    const config=app.configFrom({schema_version:3,synthesis:{mode}}),bound=api.estimate(config,224);
    assert.ok(bound.breakdown.sharedPorts>0);assert.ok(bound.breakdown.sharedPortEndpoints>0);
    assert.ok(bound.memoryBytes>volume.memoryBytes,"Target and candidate face-ink buffers must be budgeted");
    assert.ok(app.workloadUnits(config,224)<=app.MAX_WORK_UNITS,"Full pipeline, including enabled NL filtering, must fit the default ceiling");
    const deeper=app.configFrom({schema_version:3,synthesis:{mode,passes:6,candidates:12}});
    assert.ok(api.estimate(deeper,224).workUnits>bound.workUnits);
    assert.ok(api.estimate(deeper,224).memoryBytes>bound.memoryBytes);
  }
});
