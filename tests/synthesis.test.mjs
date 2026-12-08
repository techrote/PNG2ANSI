import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {test} from "node:test";
import vm from "node:vm";
const box={console};box.globalThis=box;vm.createContext(box);
for(const name of ["structure","synthesis"])vm.runInContext(await readFile(new URL(`../src/${name}.js`,import.meta.url),"utf8"),box,{filename:`${name}.js`});
(function({api,assert,test}) {
  const palette=[[12,12,12],[197,15,31],[19,161,14],[193,156,0],[0,55,218],[136,23,152],[58,150,221],[204,204,204],[118,118,118],[231,72,86],[22,198,12],[249,241,165],[59,120,255],[180,0,158],[97,214,214],[242,242,242]];
  function config(change={}){return{schema_version:3,canvas:{columns:16,rows:8,cell_width:4,cell_height:8,sample_width:4,sample_height:8},synthesis:{...api.DEFAULTS,...change}};}
  function masks(){const functions=[()=>0,()=>1,(x,y)=>y===3?1:0,x=>x===1?1:0,(x,y)=>x===1||y===3?1:0,(x,y)=>x===Math.floor(y/2)?1:0,(x,y)=>x===3-Math.floor(y/2)?1:0,(x,y)=>(x+y)%2?.5:0,x=>x<2?1:0,(x,y)=>y<4?1:0,(x,y)=>x===0||y===0?1:0];
    const hi=functions.map(fn=>Float32Array.from({length:32},(_,i)=>fn(i%4,Math.floor(i/4))));return{codes:[32,219,196,179,197,92,47,177,221,223,218],low:hi.map(x=>new Float32Array(x)),hi};}
  function source(c,fn){const width=c.canvas.columns*c.canvas.sample_width,height=c.canvas.rows*c.canvas.sample_height,pixels=new Uint8ClampedArray(width*height*4);for(let y=0;y<height;y++)for(let x=0;x<width;x++){const rgb=fn(x,y),at=(y*width+x)*4;for(let k=0;k<3;k++)pixels[at+k]=rgb[k];pixels[at+3]=255;}return{width,height,pixels};}
  function run(src,m,c,extra={}){return api.fit(src,m,c,null,{palette,...extra});}
  function render(result,m,c){const out=new Uint8ClampedArray(c.canvas.columns*4*c.canvas.rows*8*4),width=c.canvas.columns*4;for(let cell=0;cell<result.chosen.length;cell++){const mask=m.hi[result.chosen[cell]],f=palette[result.fg[cell]],b=palette[result.bg[cell]];for(let y=0;y<8;y++)for(let x=0;x<4;x++){const p=((Math.floor(cell/c.canvas.columns)*8+y)*width+(cell%c.canvas.columns)*4+x)*4;for(let k=0;k<3;k++)out[p+k]=Math.round(b[k]+mask[y*4+x]*(f[k]-b[k]));out[p+3]=255;}}return out;}
  function fixture(c){return source(c,(x,y)=>{const line=x%17===0||y%23===0||Math.abs(y-(x*.7+8))<1.8,light=(Math.floor(x/12)+Math.floor(y/10))%3,noise=((x*19+y*31)%11)-5;return line?[220,224,194]:[24+light*27+noise,39+light*33+noise,65+light*18+noise];});}
  function sampledMasks(){
    const shapes=[()=>0,()=>1,(x,y)=>y===14?1:0,(x,y)=>y===3+(x%3)?1:0,(x,y)=>x%2===0&&y%2===0?1:0,(x,y)=>(x+y)%2,(x,y)=>x%2===0&&y%2===0?0:1,(x,y)=>y<8?1:0,(x,y)=>x<4?1:0,(x,y)=>((x>=1&&x<=2&&y>=2&&y<14)||((y===2||y===3||y===7||y===8)&&x>=1&&x<=6))?1:0,(x,y)=>((x>=4&&x<=5&&y>=5&&y<14)||(y>=12&&y<14&&x>=1&&x<=5)||(y===2&&x>=4&&x<=5))?1:0];
    const hi=shapes.map(fn=>Float32Array.from({length:128},(_,i)=>fn(i%8,Math.floor(i/8)))),low=hi.map(mask=>Float32Array.from({length:32},(_,i)=>{const x=i%4*2,y=Math.floor(i/4)*2;return(mask[y*8+x]+mask[y*8+x+1]+mask[(y+1)*8+x]+mask[(y+1)*8+x+1])/4;}));
    return{codes:[32,219,95,126,176,177,178,223,221,70,106],hi,low};
  }
  function averageCell(result,m,cell){const mask=m.hi[result.chosen[cell]],coverage=mask.reduce((sum,v)=>sum+v,0)/mask.length;return palette[result.bg[cell]].map((v,k)=>v+coverage*(palette[result.fg[cell]][k]-v));}
  const key=result=>[...result.chosen,...result.fg,...result.bg].join(",");
  test("default synthesis budget reserves pipeline headroom below 125M; deeper work is charged",()=>{
    const c=config();Object.assign(c.canvas,{columns:80,rows:40,cell_width:8,cell_height:16});const d=api.estimate(c,224);
    assert.ok(d.workUnits<116000000);assert.ok(d.memoryBytes>0);assert.equal(d.workUnits,Object.values(d.breakdown).reduce((a,b)=>a+b,0));
    for(const change of [{passes:6},{candidates:12},{palette_size:16},{detail:2}])assert.ok(api.estimate({...c,synthesis:{...c.synthesis,...change}},224).workUnits>d.workUnits);
    const huge={...c,canvas:{...c.canvas,columns:512,rows:512,sample_width:16,sample_height:32}};assert.ok(api.estimate(huge,224).memoryBytes>256*1024*1024);assert.throws(()=>run({},masks(),huge),/independent memory bound/);
  });
  test("exact legal-cell fixture reconstructs with stylistic terms off",()=>{
    const c=config({structure:0,continuity:0,coherence:0,abstraction:0,texture:1,palette_size:16,passes:0,reference_bias:0}),m=masks(),expected={chosen:new Uint16Array(128),fg:new Uint8Array(128),bg:new Uint8Array(128)};
    for(let i=0;i<128;i++){expected.chosen[i]=i%m.codes.length;expected.fg[i]=i%2?14:15;expected.bg[i]=i%3?0:4;}
    const pixels=render(expected,m,c),got=run({pixels,width:64,height:64},m,c),actual=render(got,m,c);let error=0;for(let i=0;i<pixels.length;i++)error+=Math.abs(actual[i]-pixels[i]);assert.ok(error/pixels.length<.02,`mean byte error ${error/pixels.length}`);
  });
  test("flat bright regions retain dense-mask geometry despite tied continuous fits",()=>{
    const c=config({structure:0,continuity:0,coherence:0,abstraction:0,texture:1,palette_size:16,passes:0}),m=masks(),r=run(source(c,()=>palette[15]),m,c);
    assert.ok([...r.chosen].every(i=>m.codes[i]===219));assert.deepEqual([...r.fg],Array(128).fill(15));
  });
  test("reference vocabulary and regional classic-colour budgets cannot be escaped",()=>{
    const c=config({palette_size:3,passes:3}),all=masks(),subset={codes:[all.codes[5],all.codes[8]],low:[all.low[5],all.low[8]],hi:[all.hi[5],all.hi[8]]},r=run(fixture(c),subset,c,{inspect:true});
    assert.ok([...r.chosen].every(i=>i===0||i===1));assert.ok([...r.fg].every(i=>i<16));assert.ok([...r.bg].every(i=>i<8));
    for(let cell=0;cell<128;cell++){const allowed=r.diagnostics.regionPalettes[r.inspection.regionIndex[cell]];assert.ok(allowed.length>=1&&allowed.length<=3);assert.ok(allowed.includes(r.fg[cell]));assert.ok(allowed.includes(r.bg[cell]));}
  });
  test("coordinate descent lowers one fixed objective and reproduces exactly",()=>{
    const c=config({passes:6,coherence:1.7,continuity:1.5,texture:.1}),m=masks(),s=fixture(c),a=run(s,m,c,{inspect:true}),b=run(s,m,c);
    assert.equal(key(a),key(b));assert.deepEqual([...a.diagnostics.energy],[...b.diagnostics.energy]);assert.ok(a.diagnostics.changed.some(x=>x>0));
    for(let i=1;i<a.diagnostics.energy.length;i++)assert.ok(a.diagnostics.energy[i]<=a.diagnostics.energy[i-1]+1e-9);
    assert.ok(a.diagnostics.finalEnergy<a.diagnostics.initialEnergy);assert.ok(a.inspection.changes.some(x=>x===1));assert.ok(a.diagnostics.storedCandidates<=128*c.synthesis.candidates);assert.ok(a.diagnostics.passesCompleted<=6);
  });
  test("artistic modes have distinct objective configurations and cell arrangements",()=>{
    const c=config(),m=masks(),s=fixture(c),outputs=new Set();for(const mode of Object.keys(api.MODES)){const r=run(s,m,{...c,synthesis:{...c.synthesis,mode}});outputs.add(key(r));
      if(mode==="architecture"||mode==="mechanical-ink")assert.ok([...r.bg].every(x=>x===0));
      if(mode==="silhouette")assert.ok(r.diagnostics.silhouetteThreshold>0&&r.diagnostics.silhouetteThreshold<1);
    }assert.ok(outputs.size>=7,`${outputs.size} different mode outputs`);
  });
  test("reference bias is inert without real reference counts and rejects malformed weights",()=>{
    const c=config({reference_bias:1}),m=masks(),s=fixture(c),a=run(s,m,c),b=run(s,m,{...c,synthesis:{...c.synthesis,reference_bias:0}});
    assert.equal(key(a),key(b));const weights=m.codes.map(code=>code===196?999:1),d=run(s,m,c,{referenceWeights:weights});assert.ok([...d.chosen].every(g=>g<m.codes.length));assert.ok(d.diagnostics.finalEnergy<=d.diagnostics.initialEnergy+1e-9);
    assert.throws(()=>run(s,m,c,{referenceWeights:m.codes.map(()=>Infinity)}),/Reference weights/);
  });
  test("malformed source, palette, settings and mask shapes fail before fitting",()=>{
    const c=config(),m=masks(),s=fixture(c);assert.throws(()=>run({...s,width:s.width+1},m,c),/sample grid/);assert.throws(()=>run(s,{...m,codes:[27,...m.codes.slice(1)]},c),/glyph masks/);
    assert.throws(()=>run(s,m,{...c,synthesis:{passes:100}}),/passes/);assert.throws(()=>run(s,m,c,{palette:[[0,0,0]]}),/sixteen-colour/);assert.throws(()=>api.estimate(c,225),/Glyph count/);
  });
  test("multiscale search enforces its exact full-search quota and reduces actual RGB dot work",()=>{
    const c=config({structure:0,continuity:.5,coherence:.5,abstraction:0,texture:1,palette_size:16,passes:2}),base=masks();
    let seed=816031;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const hi=Array.from({length:96},(_,g)=>g<base.hi.length?base.hi[g]:Float32Array.from({length:32},()=>random()<.45?1:0)),m={codes:Array.from({length:96},(_,g)=>32+g),low:hi.map(x=>new Float32Array(x)),hi};
    const s=fixture(c),a=run(s,m,c),b=run(s,m,c);assert.equal(key(a),key(b));assert.equal(a.diagnostics.fullSearchQuota,32);assert.ok(a.diagnostics.fullSearchCells<=32);assert.ok(a.diagnostics.sampleDotProducts<128*96*32*3);assert.ok(a.diagnostics.finalEnergy<=a.diagnostics.initialEnergy+1e-9);
    const none=run(s,m,{...c,synthesis:{...c.synthesis,detail:0}});assert.equal(none.diagnostics.fullSearchQuota,0);assert.equal(none.diagnostics.fullSearchCells,0);
  });
  test("tiny sample grids estimate the dearer of optional coarse and full search",()=>{
    const c=config();Object.assign(c.canvas,{sample_width:1,sample_height:1});const estimate=api.estimate(c,224),coarsePerCell=224*(3+12+2*Math.ceil(Math.log2(48)))+48*(3+16+12);
    assert.ok(estimate.breakdown.search>=128*coarsePerCell);
  });
  test("ink modes reject smooth ramps and restrained checker texture while retaining a hard edge",()=>{
    const m=masks();
    for(const mode of ["mechanical-ink","architecture"]){
      const c=config({mode}),ramp=run(source(c,(x)=>[x*255/63,x*255/63,x*255/63]),m,c),checker=run(source(c,(x,y)=>{const v=(x+y)%2?255:0;return[v,v,v];}),m,c),edge=run(source(c,(x)=>{const v=x<32?0:255;return[v,v,v];}),m,c);
      const mean=r=>{const p=render(r,m,c);let total=0;for(let i=0;i<p.length;i+=4)total+=(p[i]+p[i+1]+p[i+2])/(3*255);return total/(p.length/4);};
      assert.ok(mean(ramp)<.2,`${mode} ramp mean ${mean(ramp)}`);
      assert.ok(mean(checker)<.3,`${mode} checker mean ${mean(checker)}`);
      assert.ok(render(edge,m,c).some((v,i)=>i%4!==3&&v>100),`${mode} must retain the hard edge`);
    }
  });
  test("structural fitting remains active for nearly isoluminant classic red and blue",()=>{
    const hi=Float32Array.from({length:32},(_,i)=>i%4<Math.floor(i/4)/2?1:0),m={codes:[47],hi:[hi],low:[hi]},c=config({structure:0,continuity:0,coherence:0,abstraction:0,texture:1,palette_size:2,passes:0,reference_bias:0});
    const s=source(c,(x)=>palette[x%4<2?1:4]),unweighted=run(s,m,c),weighted=run(s,m,{...c,synthesis:{...c.synthesis,structure:2}});
    // The only allowed diagonal does not match vertical source bands. A visible
    // chromatic structural mismatch must cost something despite tiny luma contrast.
    assert.ok(weighted.diagnostics.finalEnergy-unweighted.diagnostics.finalEnergy>.01);
  });

  test("permuting a vocabulary cannot become an unrequested reference-frequency prior",()=>{
    for(let caseNo=0;caseNo<2;caseNo++){
      let seed=921+caseNo;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
      const hi=Array.from({length:96},(_,g)=>Float32Array.from({length:32},(_,i)=>g<12?(i%4<g%4||Math.floor(i/4)%4===Math.floor(g/4)?1:0):random()<.4?1:0)),m={codes:Array.from({length:96},(_,g)=>32+g),hi,low:hi.map(x=>new Float32Array(x))};
      const order=Array.from({length:96},(_,i)=>95-i),reverse={codes:order.map(i=>m.codes[i]),hi:order.map(i=>m.hi[i]),low:order.map(i=>m.low[i])},c=config({mode:caseNo?"structural":"restrained-photo",abstraction:.1,passes:2});
      const s=source(c,(x,y)=>{const fg=palette[((Math.floor(x/13)+Math.floor(y/11)+caseNo)%3)*3+1];return fg.map(v=>v*(.2+.8*(x%9<3||y%11<3?1:.1))+random()*15);}),a=run(s,m,c),b=run(s,reverse,c);
      assert.deepEqual([...a.chosen].map(g=>m.codes[g]),[...b.chosen].map(g=>reverse.codes[g]));
      assert.deepEqual([...a.fg],[...b.fg]);assert.deepEqual([...a.bg],[...b.bg]);
    }
  });

  test("high-resolution boundary bins preserve exact fine contrast across cells",()=>{
    const hi=Array.from({length:5},(_,g)=>Float32Array.from({length:128},(_,i)=>{const x=i%8,y=Math.floor(i/8);return g===0?0:g===1?1:(x===0||x===7)?g===2?[1,0,0,1][y%4]:g===3?[0,1,1,0][y%4]:1:0;})),m={codes:[32,219,65,66,179],hi,low:hi.map(x=>new Float32Array(x))};
    const c=config({structure:0,coherence:0,continuity:2,abstraction:0,texture:1,palette_size:16,passes:4,reference_bias:0});
    Object.assign(c.canvas,{cell_width:8,cell_height:16,sample_width:8,sample_height:16});
    const s=source(c,(x,y)=>{const g=2+Math.floor(x/8)%2,mask=hi[g][(y%16)*8+x%8];return palette[0].map((v,k)=>v+mask*(palette[15][k]-v));}),result=run(s,m,c);
    assert.deepEqual([...result.chosen],Array.from({length:128},(_,i)=>2+i%2));
    assert.ok([...result.fg].every(x=>x===15));assert.ok([...result.bg].every(x=>x===0));
    assert.ok(result.diagnostics.energy.every(x=>x<1e-10));
  });

  test("regional palette cap does not invent unsupported hues in quiet dark fields",()=>{
    const c=config({palette_size:8}),m=masks(),flat=run(source(c,()=>[23,26,32]),m,c);
    assert.ok(flat.diagnostics.regionPalettes.every(p=>p.length===1&&p[0]===0));
    assert.ok([...flat.fg].every(v=>v===0)&&[...flat.bg].every(v=>v===0));
    const line=run(source(c,(x)=>x===17?palette[14]:[23,26,32]),m,c);
    assert.ok([...line.fg].some(v=>v===6||v===14),"A real saturated line must still gain a regional colour");
    assert.ok(line.diagnostics.regionPalettes.every(p=>p.length<=8));
  });
  test("native mask variance suppresses unsupported thin-mark texture in quiet regions",()=>{
    const c=config({abstraction:.3}),m=sampledMasks();Object.assign(c.canvas,{cell_width:8,cell_height:16});
    const src=source(c,(x)=>x<4?[118,118,118]:[38,38,38]),r=run(src,m,c);let count=0;
    for(let cell=0;cell<128;cell++)if(cell%16>=3){const code=m.codes[r.chosen[cell]];if((code===95||code===126)&&r.fg[cell]!==r.bg[cell])count++;}
    assert.equal(count,0,"A flat dark field must not be encoded as bright repeated underscores or tildes");
    assert.ok([...r.fg].some((v,i)=>v!==r.bg[i]),"The real bright source boundary remains represented");
  });
  test("mixture-aware regional support and tonal anchors preserve muted real hues",()=>{
    const c=config({mode:"organic",palette_size:8}),m=sampledMasks();Object.assign(c.canvas,{cell_width:8,cell_height:16});
    for(const rgb of [[92,135,93],[190,128,99],[25,55,51]]){
      const r=run(source(c,()=>rgb),m,c),mean=[0,0,0];for(let cell=0;cell<128;cell++){const v=averageCell(r,m,cell);for(let k=0;k<3;k++)mean[k]+=v[k]/128;}
      if(rgb[1]>rgb[0]&&Math.abs(rgb[1]-rgb[2])<10)assert.ok(mean[1]>mean[0]+15&&mean[2]>mean[0]+15,`Dark teal became a neutral cloud: ${mean}`);
      else if(rgb[1]>rgb[0])assert.ok(mean[1]>mean[0]+15&&mean[1]>mean[2]+15,`Green volume lost its hue: ${mean}`);
      else assert.ok(mean[0]>mean[1]+20&&mean[0]>mean[2]+20&&mean[1]>=mean[2]-12,`Warm volume lost its hue: ${mean}`);
      assert.ok(r.diagnostics.regionPalettes.every(p=>p.length<=8));
    }
  });
  test("distributed tone anchors distinguish stationary shades from letter-shaped masks",()=>{
    const c=config({mode:"organic"}),m=sampledMasks();Object.assign(c.canvas,{cell_width:8,cell_height:16});
    const r=run(source(c,()=>[25,55,51]),m,c);
    assert.ok(r.diagnostics.toneAnchors.includes(176));assert.ok(r.diagnostics.toneAnchors.includes(177));
    assert.ok(!r.diagnostics.toneAnchors.includes(70)&&!r.diagnostics.toneAnchors.includes(106),"F/j geometry must not acquire the tonal variance exemption");
  });
})({api:box.PNG2ANSISynthesis,assert,test});
