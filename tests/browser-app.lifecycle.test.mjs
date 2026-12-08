import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {test} from "node:test";
import vm from "node:vm";

const source=await readFile(new URL("../src/app.js",import.meta.url),"utf8");
const lifecycle=source.slice(source.indexOf("function publishWorkerHealth("),source.indexOf("function setBusy("));
const messages=source.slice(source.indexOf("function handleWorkerMessage("),source.indexOf("function toggleDownloads("));

function harness(phase){
  const sent=[],started=[],terminated=[],host={dataset:{}};
  const context=vm.createContext({queueMicrotask,$:()=>host,send:message=>sent.push(message),start:(id,override)=>started.push({id,override}),terminated});
  vm.runInContext(`
    let job=1,worker,workerState,pendingRun=null,decodingRun=null,activePlan=null;
    const workerStats={created:1,terminated:0,active:1,maxActive:1,retiring:0,retired:0,deferredCancellations:0,phase:${JSON.stringify(phase)},staleIgnored:0};
    worker={terminate(){terminated.push(job);},postMessage(message){send({...message,observedPhase:workerStats.phase});}};
    workerState={id:1,instance:worker,phase:${JSON.stringify(phase)},retiring:false};
    function convert(id,override){start(id,override);}
    ${lifecycle}
    ${messages}
    globalThis.api={
      cancel(){job++;stopWorker();},
      queue(id){job=id;activePlan={};pendingRun={id,override:false};startQueuedConversion();},
      receive(message){handleWorkerMessage({data:message});},
      stats(){return {...workerStats};}
    };
  `,context);
  return{api:context.api,sent,started,terminated};
}

for(const phase of ["prepare","render"]){
  test(`cancelling ${phase} fences output and coalesces replacement until the safe boundary`,async()=>{
    const h=harness(phase);h.api.cancel();
    assert.equal(h.terminated.length,0);assert.equal(h.api.stats().retiring,1);
    h.api.queue(3);h.api.queue(4);assert.equal(h.started.length,0);
    h.api.receive({id:1,type:"progress",value:.9});assert.equal(h.started.length,0);
    h.api.receive({id:1,type:"checkpoint",phase:phase==="prepare"?"fit":"complete",token:2});
    assert.equal(h.terminated.length,0,"native cancellation must wait for ownership cleanup acknowledgement");
    assert.equal(h.sent.length,1);assert.equal(h.sent[0].type,"abort");
    h.api.cancel();h.api.queue(6);
    assert.equal(h.terminated.length,0,"later cancellation must not bypass the pending cleanup");
    h.api.receive({id:1,type:"retired"});
    await Promise.resolve();
    assert.equal(h.terminated.length,1);assert.equal(h.sent.length,1,"retired native work must never enter another phase");
    assert.deepEqual(h.started,[{id:6,override:false}]);assert.equal(h.api.stats().active,0);assert.equal(h.api.stats().retired,1);
  });
}

test("pure fitting cancellation is immediate and late phase messages cannot resume it",()=>{
  const h=harness("fit");h.api.cancel();
  assert.equal(h.terminated.length,1);assert.equal(h.api.stats().active,0);
  h.api.receive({id:1,type:"checkpoint",phase:"render",token:3});
  assert.equal(h.sent.length,0);assert.equal(h.api.stats().staleIgnored,1);
});

test("the active phase changes before its acknowledgement is sent",()=>{
  const h=harness("paused");h.api.receive({id:1,type:"checkpoint",phase:"prepare",token:1});
  assert.equal(h.sent.length,1);assert.equal(h.sent[0].observedPhase,"prepare");
  assert.equal(h.sent[0].type,"continue");
  h.api.receive({id:99,type:"checkpoint",phase:"render",token:2});
  assert.equal(h.sent.length,1);assert.equal(h.api.stats().phase,"prepare");
});
