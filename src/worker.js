/*__CORE__*/
"use strict";
let latest=0,checkpointToken=0;
const checkpoints=new Map();
class CancelledConversion extends Error{}

// Acknowledgements let the UI terminate pure fitting immediately while allowing
// native FontFace/Canvas work to reach a safe boundary before a worker is retired.
function checkpoint(id,phase){
  return new Promise((resolve,reject)=>{
    const token=++checkpointToken;checkpoints.set(token,{id,phase,resolve,reject});
    self.postMessage({id,type:"checkpoint",phase,token});
  });
}

function transferableBuffers(value,seen=new Set()){
  if(value instanceof ArrayBuffer){seen.add(value);return seen;}
  if(ArrayBuffer.isView(value)){seen.add(value.buffer);return seen;}
  if(value&&typeof value==="object")for(const child of Object.values(value))transferableBuffers(child,seen);
  return seen;
}
async function resultMessage(result,metadata){
  const png=await result.png.arrayBuffer(),inspection={};
  for(const [name,blob] of Object.entries(result.inspection||{}))if(blob&&typeof blob.arrayBuffer==="function")inspection[name]=await blob.arrayBuffer();
  return{...metadata,type:"result",ansi:result.ansi.buffer,png,width:result.width,height:result.height,glyphCount:result.glyphCount,workUnits:result.workUnits,
    cells:result.cells,diagnostics:result.diagnostics,timing:result.timing,memoryBytes:result.memoryBytes,inspection};
}
self.onmessage=async event=>{
  if(event.data.type==="continue"||event.data.type==="abort"){
    const {id,token,phase}=event.data,pending=checkpoints.get(token);
    if(pending&&pending.id===id&&pending.phase===phase){
      checkpoints.delete(token);
      if(event.data.type==="abort")pending.reject(new CancelledConversion("Cancelled at a safe graphics boundary"));else pending.resolve();
    }
    return;
  }
  const {id,bitmap,config,codes,maxWorkUnits,overrideWorkLimit,compareLegacy,referenceCounts}=event.data;latest=Math.max(latest,id);
  const started=performance.now();let closed=false;
  const closeBitmap=()=>{if(!closed){closed=true;bitmap?.close();}};
  try{
    if(id!==latest)return;
    const current=PNG2ANSI.configFrom(config),legacy=compareLegacy&&current.schema_version===3?PNG2ANSI.legacyConfig(current):null;
    const primaryUnits=PNG2ANSI.workloadUnits(current,codes.length),legacyUnits=legacy?PNG2ANSI.workloadUnits(legacy,codes.length):0,totalUnits=primaryUnits+legacyUnits;
    if(!Number.isSafeInteger(maxWorkUnits)||maxWorkUnits<1)throw new Error("Max work units must be a positive safe integer");
    if(!overrideWorkLimit&&totalUnits>maxWorkUnits)throw new Error(`Estimated total workload ${totalUnits.toLocaleString("en-US")} exceeds the current limit ${maxWorkUnits.toLocaleString("en-US")}; reduce settings or disable comparison.`);
    if(PNG2ANSI.validateMemory){
      const primaryMemory=PNG2ANSI.validateMemory(current,codes.length),legacyMemory=legacy?PNG2ANSI.validateMemory(legacy,codes.length):0,c=current.canvas;
      const retainedBytes=legacy?c.columns*c.rows*(c.cell_width*c.cell_height*8+32):0;
      if(Math.max(primaryMemory,legacyMemory)+retainedBytes>PNG2ANSI.MAX_MEMORY_BYTES)throw new Error("Comparison exceeds the fixed memory bound. Reduce canvas or sample dimensions, or disable comparison.");
    }
    const workPolicy={maxWorkUnits,overrideWorkLimit,checkpoint:phase=>checkpoint(id,phase)};
    if(referenceCounts)workPolicy.referenceCounts=referenceCounts;
    workPolicy.inspect=current.schema_version===3;
    const primaryStart=performance.now();
    let result=await PNG2ANSI.convert(bitmap,current,codes,value=>{
      const fraction=typeof value==="number"?value:value?.fraction||0;
      if(id===latest)self.postMessage({id,type:"progress",stage:current.schema_version===3?"Synthesising structure":"Fitting legacy cells",value:fraction*(primaryUnits/Math.max(totalUnits,1))});
    },workPolicy);
    if(id!==latest)return;
    let message=await resultMessage(result,{id,role:"primary",final:!legacy,elapsedMs:performance.now()-primaryStart,totalElapsedMs:performance.now()-started});
    if(id!==latest)return;
    if(!legacy)closeBitmap();
    self.postMessage(message,[...transferableBuffers(message)]);result=null;message=null;
    if(legacy){
      const legacyStart=performance.now();
      let baseline=await PNG2ANSI.convert(bitmap,legacy,codes,value=>{
        const fraction=typeof value==="number"?value:value?.fraction||0;
        if(id===latest)self.postMessage({id,type:"progress",stage:"Fitting matched legacy",value:(primaryUnits+fraction*legacyUnits)/Math.max(totalUnits,1)});
      },{...workPolicy,inspect:false});
      if(id!==latest)return;
      let baselineMessage=await resultMessage(baseline,{id,role:"legacy",final:true,elapsedMs:performance.now()-legacyStart,totalElapsedMs:performance.now()-started});
      if(id!==latest)return;
      closeBitmap();self.postMessage(baselineMessage,[...transferableBuffers(baselineMessage)]);baseline=null;baselineMessage=null;
    }
  }catch(error){
    closeBitmap();
    if(error instanceof CancelledConversion)self.postMessage({id,type:"retired"});
    else if(id===latest)self.postMessage({id,type:"error",message:error?.message||String(error)});
  }
  finally{closeBitmap();}
};
