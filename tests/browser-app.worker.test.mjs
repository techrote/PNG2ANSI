import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const source=(await readFile(new URL("../src/worker.js",import.meta.url),"utf8")).replace("/*__CORE__*/","");
const profile=()=>({schema_version:3,canvas:{columns:16,rows:8,cell_width:8,cell_height:16},synthesis:{mode:"structural"}});
const bitmap=()=>({closed:0,close(){this.closed++;}});
function output(){return{ansi:new Uint8Array([32]),png:new Blob([new Uint8Array([137,80,78,71])]),width:128,height:128,glyphCount:1,workUnits:80,
  cells:{codes:new Uint16Array([32]),chosen:new Uint16Array([0]),fg:new Uint8Array([7]),bg:new Uint8Array([0])},
  diagnostics:{energy:[2,1],changed:[1],regionPalettes:[[0,7]]},inspection:{edge:new Blob([new Uint8Array([137,80])])}};}
function harness({convert,memory=1024,maxMemory=10000000}={}){
  const calls=[],messages=[];
  const api={configFrom:c=>structuredClone(c),legacyConfig:c=>{const result=structuredClone(c);result.schema_version=2;delete result.synthesis;return result;},
    workloadUnits:c=>c.schema_version===3?80:40,validateMemory:()=>memory,MAX_MEMORY_BYTES:maxMemory,
    convert:async(image,config,codes,progress,policy)=>{calls.push({image,config,codes,policy});if(convert)return convert(image,config,codes,progress,policy);progress(.5);return output();}};
  const self={postMessage(message,transfers=[]){messages.push({message,transfers,sourceClosed:calls.at(-1)?.image?.closed});}};
  const context=vm.createContext({self,PNG2ANSI:api,ArrayBuffer,Uint8Array,Uint16Array,Blob,performance});
  vm.runInContext(source,context,{filename:"worker.js"});
  return{calls,messages,run:data=>self.onmessage({data})};
}
function request(image,extra={}){return{id:1,bitmap:image,config:profile(),codes:[32],maxWorkUnits:125,overrideWorkLimit:false,compareLegacy:false,...extra};}

test("comparison runs sequentially in one worker and transfers independently typed output",async()=>{
  const h=harness(),image=bitmap(),counts={32:4};
  await h.run(request(image,{compareLegacy:true,referenceCounts:counts}));
  assert.equal(h.calls.length,2);assert.deepEqual(h.calls.map(c=>c.config.schema_version),[3,2]);
  assert.equal(h.calls[0].policy.inspect,true);assert.equal(h.calls[1].policy.inspect,false);
  assert.deepEqual(h.calls[0].policy.referenceCounts,counts);assert.equal(image.closed,1);
  const results=h.messages.filter(x=>x.message.type==="result");assert.equal(results.length,2);
  assert.deepEqual(results.map(x=>[x.message.role,x.message.final]),[["primary",false],["legacy",true]]);
  for(const {message,transfers} of results){
    assert.ok(transfers.includes(message.ansi));assert.ok(transfers.includes(message.png));assert.ok(transfers.includes(message.inspection.edge));
    assert.ok(transfers.includes(message.cells.codes.buffer));assert.equal(new Set(transfers).size,transfers.length);
    assert.ok(transfers.every(value=>value instanceof ArrayBuffer));
  }
});

test("combined comparison work cannot pass merely because each conversion is below the ceiling",async()=>{
  const h=harness(),image=bitmap();await h.run(request(image,{compareLegacy:true,maxWorkUnits:100}));
  assert.equal(h.calls.length,0);assert.equal(image.closed,1);
  assert.equal(h.messages.length,1);assert.match(h.messages[0].message.message,/total workload 120 exceeds.*100/);
});

test("work override retains a hard combined memory bound",async()=>{
  const h=harness({memory:90000,maxMemory:100000}),image=bitmap();
  await h.run(request(image,{compareLegacy:true,maxWorkUnits:1,overrideWorkLimit:true}));
  assert.equal(h.calls.length,0);assert.equal(image.closed,1);assert.match(h.messages[0].message.message,/fixed memory bound/);
});

test("late completion from an older request cannot post results after a newer request",async()=>{
  let release;
  const first=bitmap(),second=bitmap(),h=harness({convert:async(image)=>image===first?new Promise(resolve=>release=()=>resolve(output())):output()});
  const pending=h.run(request(first));await Promise.resolve();
  await h.run(request(second,{id:2}));release();await pending;
  const results=h.messages.filter(x=>x.message.type==="result");assert.equal(results.length,1);assert.equal(results[0].message.id,2);
  assert.equal(first.closed,1);assert.equal(second.closed,1);
});

test("conversion rejection closes source ownership and sends a visible current error",async()=>{
  const h=harness({convert:async()=>{throw new Error("synthetic decode rejection");}}),image=bitmap();
  await h.run(request(image));assert.equal(image.closed,1);assert.equal(h.messages.length,1);
  assert.equal(h.messages[0].message.type,"error");assert.match(h.messages[0].message.message,/decode rejection/);
});

test("non-finite or non-integral work ceilings are rejected even on override",async()=>{
  for(const maxWorkUnits of [NaN,Infinity,0,1.5]){
    const h=harness(),image=bitmap();await h.run(request(image,{maxWorkUnits,overrideWorkLimit:true}));
    assert.equal(h.calls.length,0);assert.equal(image.closed,1);assert.match(h.messages[0].message.message,/positive safe integer/);
  }
});

test("graphics and fitting phases wait for an exact main-thread acknowledgement",async()=>{
  const entered=[],image=bitmap(),h=harness({convert:async(_image,_config,_codes,_progress,policy)=>{
    for(const phase of ["prepare","fit","render","complete"]){await policy.checkpoint(phase);entered.push(phase);}
    return output();
  }});
  const pending=h.run(request(image));
  for(const phase of ["prepare","fit","render","complete"]){
    for(let i=0;i<8&&!h.messages.some(x=>x.message.type==="checkpoint"&&x.message.phase===phase);i++)await Promise.resolve();
    const message=h.messages.find(x=>x.message.type==="checkpoint"&&x.message.phase===phase)?.message;
    assert.ok(message,`missing ${phase} checkpoint`);assert.ok(!entered.includes(phase));
    await h.run({type:"continue",id:99,phase,token:message.token});
    await h.run({type:"continue",id:1,phase,token:message.token+100});
    await h.run({type:"continue",id:1,phase:"wrong",token:message.token});
    assert.ok(!entered.includes(phase),"stale or mismatched acknowledgements must not start a phase");
    await h.run({type:"continue",id:1,phase,token:message.token});
  }
  await pending;assert.deepEqual(entered,["prepare","fit","render","complete"]);
  assert.equal(h.calls.length,1);assert.equal(image.closed,1);
  assert.equal(h.messages.filter(x=>x.message.type==="result").length,1);
});

test("abort at a safe checkpoint unwinds conversion and closes source before retirement acknowledgement",async()=>{
  const trace=[],image=bitmap(),h=harness({convert:async(_image,_config,_codes,_progress,policy)=>{
    try{
      await policy.checkpoint("prepare");trace.push("native phase completed");
      await policy.checkpoint("fit");trace.push("fit must not run");return output();
    }finally{trace.push("convert unwound");}
  }});
  const pending=h.run(request(image));await Promise.resolve();
  const prepare=h.messages.find(x=>x.message.type==="checkpoint").message;
  await h.run({type:"continue",id:1,phase:"prepare",token:prepare.token});
  for(let i=0;i<8&&!h.messages.some(x=>x.message.phase==="fit");i++)await Promise.resolve();
  const fit=h.messages.find(x=>x.message.phase==="fit").message;
  await h.run({type:"abort",id:2,phase:"fit",token:fit.token});
  assert.equal(image.closed,0,"a mismatched abort must not cancel current work");
  await h.run({type:"abort",id:1,phase:"fit",token:fit.token});await pending;
  assert.deepEqual(trace,["native phase completed","convert unwound"]);
  assert.equal(image.closed,1);
  const retired=h.messages.filter(x=>x.message.type==="retired");assert.equal(retired.length,1);assert.equal(retired[0].sourceClosed,1);
  assert.equal(h.messages.filter(x=>x.message.type==="result"||x.message.type==="error").length,0);
});
