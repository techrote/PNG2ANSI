// Reproducible bounded-search comparison. This is an offline research harness,
// never a UI option or an unestimated production fallback.
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {createHash} from "node:crypto";
import vm from "node:vm";

const structure=await readFile(new URL("../src/structure.js",import.meta.url),"utf8"),source=await readFile(new URL("../src/synthesis.js",import.meta.url),"utf8");
const anchor="if(scale.full[cell]||G<=COARSE_SHORTLIST)candidates=";
if(!source.includes(anchor))throw new Error("Full-search research transformation needs review after source changes");
const reference=source.replace(anchor,"if(true)candidates=");
const fast={console},full={console};
for(const [box,code] of [[fast,source],[full,reference]]){box.globalThis=box;vm.createContext(box);vm.runInContext(structure,box);vm.runInContext(code,box);}
const palette=[[12,12,12],[197,15,31],[19,161,14],[193,156,0],[0,55,218],[136,23,152],[58,150,221],[204,204,204],[118,118,118],[231,72,86],[22,198,12],[249,241,165],[59,120,255],[180,0,158],[97,214,214],[242,242,242]],weights=[.26,.55,.19],results=[];
for(let seedNo=0;seedNo<10;seedNo++){
  let seed=seedNo+99149;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const G=96,hi=Array.from({length:G},(_,g)=>Float32Array.from({length:32},(_,i)=>g===0?0:g===1?1:g<10?(i%4===(g%4)||Math.floor(i/4)===(g%8)?1:0):(random()<(.15+(g%5)*.13)?1:0))),masks={codes:Array.from({length:G},(_,i)=>i+32),hi,low:hi.map(x=>new Float32Array(x))};
  const config={canvas:{columns:16,rows:8,cell_width:4,cell_height:8,sample_width:4,sample_height:8},synthesis:{...fast.PNG2ANSISynthesis.DEFAULTS,structure:0,continuity:0,coherence:0,abstraction:0,texture:1,palette_size:16,passes:0}},pixels=new Uint8ClampedArray(64*64*4);
  for(let cy=0;cy<8;cy++)for(let cx=0;cx<16;cx++){
    const glyph=Math.floor(random()*G),fg=[7,11,14,15][(cx+cy+seedNo)%4],bg=[0,4,5][(cx*2+cy+seedNo)%3];
    for(let y=0;y<8;y++)for(let x=0;x<4;x++){const at=((cy*8+y)*64+cx*4+x)*4,mask=hi[glyph][y*4+x];for(let k=0;k<3;k++)pixels[at+k]=Math.round(palette[bg][k]+mask*(palette[fg][k]-palette[bg][k])+(seedNo%2?random()*8-4:0));pixels[at+3]=255;}
  }
  const input={width:64,height:64,pixels},a=fast.PNG2ANSISynthesis.fit(input,masks,config,null,{palette}),b=full.PNG2ANSISynthesis.fit(input,masks,config,null,{palette});
  const error=result=>{let total=0;for(let cell=0;cell<128;cell++)for(let y=0;y<8;y++)for(let x=0;x<4;x++){const at=((Math.floor(cell/16)*8+y)*64+cell%16*4+x)*4,mask=masks.low[result.chosen[cell]][y*4+x];for(let k=0;k<3;k++){const predicted=palette[result.bg[cell]][k]+mask*(palette[result.fg[cell]][k]-palette[result.bg[cell]][k]);total+=weights[k]*((predicted-pixels[at+k])/255)**2;}}return total/(128*32);};
  let different=0;for(let cell=0;cell<128;cell++)if(a.chosen[cell]!==b.chosen[cell]||a.fg[cell]!==b.fg[cell]||a.bg[cell]!==b.bg[cell])different++;
  results.push({seed:seedNo+99149,cells:128,differentCells:different,fastError:error(a),fullError:error(b),fastSampleDotProducts:a.diagnostics.sampleDotProducts,fullSampleDotProducts:b.diagnostics.sampleDotProducts,fullSearchCells:a.diagnostics.fullSearchCells});
}
const report={environment:`Node ${process.version}, pure JS; no browser rasterizer`,sourceSha256:createHash("sha256").update(source).digest("hex"),structureSha256:createHash("sha256").update(structure).digest("hex"),reference:"Identical synthesis source with only per-cell coarse-candidate selection bypassed; full-resolution geometry enumeration on every cell. Research comparison; not shipped as an unestimated UI option.",masks:"96 self-authored deterministic raster masks, 4x8; 128 cells/case; ten seeds; alternate exact and small-noise legal-cell rasters",results,summary:{totalCells:1280,differentCells:results.reduce((a,b)=>a+b.differentCells,0),meanWeightedRgbError:results.reduce((a,b)=>a+b.fastError,0)/10,fullMeanWeightedRgbError:results.reduce((a,b)=>a+b.fullError,0)/10,dotWorkRatio:results.reduce((a,b)=>a+b.fastSampleDotProducts,0)/results.reduce((a,b)=>a+b.fullSampleDotProducts,0)}};
await mkdir(new URL("../evidence/",import.meta.url),{recursive:true});
await writeFile(new URL("../evidence/synthesis-candidate-comparison.json",import.meta.url),JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify(report.summary,null,2));
