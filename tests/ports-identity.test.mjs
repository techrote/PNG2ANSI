import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {gunzipSync} from "node:zlib";
import {test} from "node:test";
import vm from "node:vm";

const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const scope={console,performance};scope.globalThis=scope;vm.createContext(scope);
for(const name of ["structure","synthesis","core"])vm.runInContext(await readFile(new URL(`../src/${name}.js`,import.meta.url),"utf8"),scope,{filename:`${name}.js`});
const app=scope.PNG2ANSI,api=scope.PNG2ANSISynthesis,fixtureRoot=new URL("./fixtures/port-scope/",import.meta.url);
const manifest=JSON.parse(await readFile(new URL("manifest.json",fixtureRoot),"utf8"));
for(const record of manifest.cases)test(`actual browser identity: ${record.id} (${record.expectation})`,async()=>{
  const info=manifest.inputs[record.fixture],compressed=await readFile(new URL(info.path,fixtureRoot));
  assert.equal(sha(compressed),info.compressedSHA256);
  const raw=gunzipSync(compressed);assert.equal(sha(raw),info.rawIRSHA256);
  const ir=JSON.parse(raw),config=app.configFrom({...ir.config,synthesis:{...ir.config.synthesis,mode:record.mode}});
  assert.equal(sha(Buffer.from(JSON.stringify(config,null,2)+"\n")),record.expectedProfileSHA256,"The matched profile must not drift");
  assert.equal(ir.sourceSHA256,record.expectedSourcePNGSHA256);
  const unpack=(text,size)=>{const bytes=Buffer.from(text,"base64"),values=new Float32Array(bytes.length/4);for(let i=0;i<values.length;i++)values[i]=bytes.readFloatLE(i*4);assert.equal(values.length,ir.masks.codes.length*size);return ir.masks.codes.map((_,i)=>values.subarray(i*size,(i+1)*size));};
  const masks={codes:ir.masks.codes,hi:unpack(ir.masks.data,ir.masks.size),low:unpack(ir.masks.lowData,ir.masks.lowSize)};
  const source={width:ir.source.width,height:ir.source.height,pixels:new Uint8ClampedArray(Buffer.from(ir.source.pixelsBase64,"base64"))};
  app.validateWorkload(config,masks.codes.length);app.validateMemory(config,masks.codes.length);
  const result=api.fit(source,masks,config,null,{palette:ir.palette});
  assert.equal(sha(app.ansiBytes(masks,result,config)),record.expectedANSISHA256);
  if(record.mode==="mechanical-ink")assert.equal(result.diagnostics.endpointInitialSelections,0);
  for(let i=1;i<result.diagnostics.energy.length;i++)assert.ok(result.diagnostics.energy[i]<=result.diagnostics.energy[i-1]+1e-9);
});
