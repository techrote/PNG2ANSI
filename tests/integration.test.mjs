import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {test} from "node:test";
import vm from "node:vm";
const context={console};context.globalThis=context;
for(const name of ["structure","synthesis","core"])vm.runInNewContext(await readFile(new URL("../src/"+name+".js",import.meta.url),"utf8"),context);
const api=context.PNG2ANSI;
const plain=v=>JSON.parse(JSON.stringify(v));
test("v3 is explicit, v1/v2 remain portable, unknown experimental settings fail",()=>{
 const old=api.configFrom({schema_version:1,image:{gamma:1.4}});
 assert.equal(old.schema_version,2);assert.equal(old.image.gamma,1.4);assert.equal("synthesis" in old,false);
 for(const version of [1,2])assert.throws(()=>api.configFrom({schema_version:version,synthesis:{mode:"structural"}}),/explicit.*3/);
 assert.throws(()=>api.configFrom({synthesis:{mode:"structural"}}),/explicit.*3/);
 assert.throws(()=>api.configFrom({schema_version:4}),/schema_version/);
 assert.throws(()=>api.configFrom({schema_version:3,synthesis:{future_knob:1}}),/unknown configuration key/);
 assert.throws(()=>api.configFrom({schema_version:3,synthesis:{mode:"unimplemented"}}),/mode/);
 assert.throws(()=>api.configFrom(JSON.parse('{"__proto__":{"polluted":true}}')),/unknown configuration key/);
 for(const bad of ['{"canvas":{"constructor":1}}','{"synthesis":{"toString":1},"schema_version":3}','{"synthesis":{"__proto__":{"polluted":true}},"schema_version":3}'])assert.throws(()=>api.configFrom(JSON.parse(bad)),/unknown configuration key/);
 assert.equal({}.polluted,undefined);
 const experimental=api.experimentalConfig(old);assert.equal(experimental.schema_version,3);
 assert.deepEqual(plain(api.legacyConfig(experimental)),plain(old));
 for(const [path,[lo,hi,integer]]of Object.entries(api.SYNTHESIS_LIMITS)){
  const key=path.split(".")[1];
  for(const bad of [lo-1,hi+1,null,"1",...(integer?[lo+.5]:[])]){
   assert.throws(()=>api.configFrom({schema_version:3,synthesis:{[key]:bad}}),new RegExp(key));
  }
 }
});
test("complete synthesis estimate retains 125M ceiling, adds preparation, and independently bounds memory",()=>{
 const value=api.experimentalConfig(),G=224;
 assert.equal(api.MAX_WORK_UNITS,125000000);
 assert.ok(api.workloadUnits(value,G)>context.PNG2ANSISynthesis.estimate(value,G).workUnits);
 assert.ok(api.workloadUnits(value,G)<=api.MAX_WORK_UNITS);
 assert.doesNotThrow(()=>api.validateWorkload(value,G));
 assert.ok(api.memoryEstimate(value,G)<api.MAX_MEMORY_BYTES);
 const deep=api.experimentalConfig({synthesis:{passes:6,candidates:12}});
 assert.ok(api.workloadUnits(deep,G)>api.workloadUnits(value,G));
 const huge=api.experimentalConfig({canvas:{columns:512,rows:512,cell_width:32,cell_height:64,sample_width:16,sample_height:32}});
 assert.throws(()=>api.validateMemory(huge,G),/fixed.*bound/);
 assert.throws(()=>api.validateWorkload(huge,G),/current limit/);
 assert.equal(api.validateWorkload(value,G,api.workloadUnits(value,G)),api.workloadUnits(value,G));
 assert.throws(()=>api.validateWorkload(value,G,api.workloadUnits(value,G)-1),/current limit/);
});
test("memory and source bounds run before font/canvas allocation, including override",async()=>{
 const huge=api.experimentalConfig({canvas:{columns:512,rows:512,cell_width:32,cell_height:64,sample_width:16,sample_height:32}});
 await assert.rejects(api.convert({width:640,height:640},huge,[32,219],null,{overrideWorkLimit:true}),/fixed.*bound/);
 await assert.rejects(api.convert({width:8192,height:8192},api.configFrom(),[32]),/Source image/);
 await assert.rejects(api.convert({width:0,height:5},api.configFrom(),[32]),/Source image/);
});
test("reference statistics preserve legacy union ordering and honest counts",()=>{
 const input=[Uint8Array.from([27,91,51,49,109,65,65,65,176,66]),Uint8Array.from([66,66,178])];
 const stats=api.referenceStatistics(input);
 assert.deepEqual(plain(stats.codes),plain(api.referenceVocabulary(input)));
 assert.equal(stats.counts[65],3);assert.equal(stats.counts[66],3);
 assert.equal(stats.counts[27],undefined);assert.equal(stats.codes[0],32);
});
test("font-edge diagnostics measure actual raster occupancy rather than character names",()=>{
 const c={cell_width:4,cell_height:4,font_size:4},blank=new Float32Array(16),vertical=new Float32Array(16),horizontal=new Float32Array(16);
 for(let y=0;y<4;y++)vertical[y*4+1]=.5;
 for(let x=0;x<4;x++)horizontal[4+x]=.25;
 assert.deepEqual(plain(api.maskBoundarySupport({hi:[blank,vertical,horizontal]},c)),{glyphCount:3,left:1,right:1,top:1,bottom:1,cellWidth:4,cellHeight:4,fontSize:4});
 vertical[13]=0;assert.equal(api.maskBoundarySupport({hi:[blank,vertical,horizontal]},c).bottom,0);
});
test("legacy arithmetic and ANSI identities match frozen original core fixtures",async()=>{
 const fixture=JSON.parse(await readFile(new URL("fixtures/legacy-fit-identities.json",import.meta.url),"utf8"));
 for(const item of fixture.cases){
  const cfg=api.configFrom(item.config),c=cfg.canvas,w=c.columns*c.sample_width,h=c.rows*c.sample_height,pixels=new Uint8ClampedArray(w*h*4);let seed=437002;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const i=(y*w+x)*4;pixels[i]=(x*7+y*3+(seed>>>27))%256;pixels[i+1]=y<h/2?(x*5)%256:210;pixels[i+2]=((x>>2)^(y>>2))&1?180:35;pixels[i+3]=255;}
  const codes=[32,219,176,177,178,196,179,47],low=codes.map((_,g)=>Float32Array.from({length:c.sample_width*c.sample_height},(_,i)=>{const x=i%c.sample_width,y=Math.floor(i/c.sample_width);return[0,1,.25,.5,.75,y===Math.floor(c.sample_height/2)?1:0,x===Math.floor(c.sample_width/2)?1:0,Math.abs(x/c.sample_width+y/c.sample_height-1)<.2?1:0][g];}));
  const source={pixels,width:w,height:h},masks={codes,low},result=api[cfg.style==="industrial"?"industrialFit":"photoFit"](source,masks,cfg);
  assert.equal(Buffer.from(api.ansiBytes(masks,result,cfg)).toString("hex"),item.ansiHex,item.name);
 }
});

