"use strict";
const WORKER_SOURCE = /*__WORKER_SOURCE__*/"";
const SAMPLE_IMAGE_BASE64 = /*__SAMPLE_IMAGE__*/"";
const $ = selector => document.querySelector(selector);
let worker=null,workerState=null,pendingRun=null,decodingRun=null,config=PNG2ANSI.configFrom(),sourceFile=null,sourceUrl=null,refs=[],job=0,timer=0,lastResult=null,lastBaseline=null,maxWorkUnits=PNG2ANSI.MAX_WORK_UNITS,forcedJob=0;
let activePlan=null,sourceRequest=0,profileRequest=0,referenceRequest=0,settingsVersion=0,sourceLoading=false,sourceSize=null,referenceInfo=null,pendingProfileReads=0;
let savedSynthesis=PNG2ANSI.SYNTHESIS_DEFAULTS?PNG2ANSI.clone(PNG2ANSI.SYNTHESIS_DEFAULTS):null;
const workerStats={created:0,terminated:0,active:0,maxActive:0,started:0,completed:0,cancelled:0,results:0,staleIgnored:0,retiring:0,retired:0,deferredCancellations:0,phase:"idle"};
const MAX_FILE_BYTES=64*1024*1024,MAX_REFERENCE_BYTES=32*1024*1024,MAX_SOURCE_PIXELS=16777216,MAX_SOURCE_SIDE=32768;
const basic=[
  {path:"style",label:"Style",type:"select",options:["photographic","industrial"]},
  {path:"vocabulary",label:"Vocabulary",type:"select",options:Object.keys(PNG2ANSI.vocabularies())},
  {path:"canvas.columns",label:"Columns",min:16,max:512,step:1,integer:true},
  {path:"canvas.rows",label:"Rows",min:8,max:512,step:1,integer:true},
  {path:"image.brightness",label:"Brightness",min:0,max:4,step:.01,range:true},
  {path:"image.contrast",label:"Contrast",min:0,max:4,step:.01,range:true},
  {path:"image.saturation",label:"Saturation",min:0,max:4,step:.01,range:true},
  {path:"image.gamma",label:"Gamma",min:.1,max:4,step:.01,range:true},
  {path:"image.sharpness",label:"Sharpness",min:0,max:4,step:.01,range:true},
  {path:"nl_filter.enabled",label:"Enable NL Filter",type:"checkbox",hint:"Runs before tonal controls; enabled by default."},
  {path:"nl_filter.mode",label:"NL mode",type:"select",options:["alpha-trimmed-mean","optimal-estimation","edge-enhancement"]},
  {path:"nl_filter.radius",label:"NL radius",min:.33,max:1,step:.01,hint:"0.33–1.00; controls the seven-sample neighbourhood reach."},
  {path:"nl_filter.alpha",label:"NL alpha",min:0,max:1,step:.01,hint:"Mode-dependent strength; default 0.90."},
  {path:"industrial.sparsity_threshold",label:"Sparsity",min:0,max:.99,step:.01,range:true}
];
const advanced=[
  {path:"derez.enabled",label:"Enable Derez",type:"checkbox",hint:"Exact intermediate resize; never enlarges past the source."},
  {path:"derez.width",label:"Derez width",min:16,max:2048,step:1,integer:true,hint:"16–2048 px; width × height ≤ 4,194,304."},
  {path:"derez.height",label:"Derez height",min:16,max:2048,step:1,integer:true,hint:"May intentionally change source aspect ratio."},
  {path:"canvas.cell_width",label:"Cell width",min:4,max:32,step:1,integer:true},{path:"canvas.cell_height",label:"Cell height",min:8,max:64,step:1,integer:true},
  {path:"canvas.sample_width",label:"Sample width",min:1,max:16,step:1,integer:true},{path:"canvas.sample_height",label:"Sample height",min:1,max:32,step:1,integer:true},
  {path:"canvas.font_size",label:"Font size",min:4,max:64,step:1,integer:true},{path:"canvas.resampler",label:"Resampler",type:"select",options:["nearest","bilinear","bicubic","lanczos"]},
  {path:"fit.foreground_candidates",label:"Foreground candidates",min:1,max:12,step:1,integer:true,hint:"Safe range 1–12; more colours increase fitting work."},
  {path:"fit.background_candidates",label:"Background candidates",min:1,max:8,step:1,integer:true,hint:"Safe range 1–8; classic ANSI has eight backgrounds."},
  {path:"industrial.structure_blur",label:"Structure blur",min:0,max:8,step:.01},{path:"industrial.texture_blur",label:"Texture blur",min:0,max:12,step:.01},
  {path:"industrial.edge_threshold",label:"Edge threshold",min:0,max:255,step:.1},{path:"industrial.edge_range",label:"Edge range",min:.001,max:255,step:.1},
  {path:"industrial.texture_threshold",label:"Texture threshold",min:0,max:255,step:.1},{path:"industrial.texture_range",label:"Texture range",min:.001,max:255,step:.1},
  {path:"industrial.highlight_threshold",label:"Highlight threshold",min:0,max:255,step:.1},{path:"industrial.highlight_range",label:"Highlight range",min:.001,max:255,step:.1},
  {path:"industrial.highlight_exponent",label:"Highlight exponent",min:.1,max:8,step:.01},{path:"industrial.accent_luminance_scale",label:"Accent luminance",min:1,max:255,step:.1},
  {path:"industrial.edge_weight",label:"Edge weight",min:0,max:4,step:.01},{path:"industrial.texture_weight",label:"Texture weight",min:0,max:4,step:.01},
  {path:"industrial.highlight_weight",label:"Highlight weight",min:0,max:4,step:.01},{path:"industrial.accent_weight",label:"Accent weight",min:0,max:4,step:.01},
  {path:"industrial.sparsity_range",label:"Sparsity range",min:.001,max:1,step:.001},{path:"industrial.ink_exponent",label:"Ink exponent",min:.1,max:8,step:.01},
  {path:"industrial.saturation_threshold",label:"Saturation threshold",min:0,max:1,step:.01},{path:"industrial.saturation_range",label:"Saturation range",min:.001,max:1,step:.001}
];
const modeDescriptions={
  structural:"Balances source shape with neighbouring glyph connections and regional colour consistency.",
  "mechanical-ink":"Concentrates sparse ink on machinery outlines and directional seams; texture remains independently adjustable.",
  architecture:"Emphasises strong directional boundaries, connected linework and quiet architectural surfaces.",
  "bbs-illustration":"Builds broad colour masses and deliberate shading, with controlled character texture for accents.",
  organic:"Retains curved boundaries and local detail while softening unnecessary directional rigidity.",
  silhouette:"Allocates detail to contours and favours continuous, simplified tonal masses.",
  "restrained-photo":"Keeps colour reconstruction prominent while discouraging isolated character and palette noise.",
  geometric:"Favours simplified regions and strong directional structure for graphic compositions."
};
const synthesisControls=[
  {path:"synthesis.mode",label:"Synthesis mode",type:"select",options:Object.keys(modeDescriptions)},
  {path:"synthesis.structure",label:"Structural strength",min:0,max:2,step:.01,range:true,hint:"Weights source direction and actual glyph shape signatures."},
  {path:"synthesis.coherence",label:"Neighbour coherence",min:0,max:2,step:.01,range:true,hint:"Couples adjacent colour and coverage choices during refinement."},
  {path:"synthesis.abstraction",label:"Abstraction",min:0,max:1,step:.01,range:true,hint:"Simplifies local variation before shape fitting."},
  {path:"synthesis.continuity",label:"Directional continuity",min:0,max:2,step:.01,range:true,hint:"Weights source-guided compatibility at glyph boundaries."},
  {path:"synthesis.palette_size",label:"Regional palette size",min:2,max:16,step:1,integer:true,range:true,hint:"Restrains the regional colour vocabulary; the classic output palette is unchanged."},
  {path:"synthesis.texture",label:"Texture density",min:0,max:1,step:.01,range:true,hint:"Allows fine character texture beyond major structural marks."},
  {path:"synthesis.detail",label:"Detail allocation",min:0,max:2,step:.01,range:true,hint:"Allocates fitting attention according to source salience."},
  {path:"synthesis.passes",label:"Refinement passes",min:0,max:6,step:1,integer:true,range:true,hint:"Zero keeps candidate selection; extra bounded passes improve neighbourhood agreement."},
  {path:"synthesis.candidates",label:"Candidates per cell",min:2,max:12,step:1,integer:true,range:true,hint:"Bounds the candidate pool retained for local refinement."},
  {path:"synthesis.region_size",label:"Palette region cells",min:2,max:16,step:1,integer:true,range:true,hint:"Width and height of the regions used for colour restraint."},
  {path:"synthesis.reference_bias",label:"Reference frequency bias",min:0,max:1,step:.01,range:true,hint:"Weak preference from actual imported ANSI frequencies. Inactive without references."}
];
const controls=[...basic,...advanced,...synthesisControls];
const THEMES=["industrial-chase","magical-forest","spectral-gremlin","cyber-fab","basic-bios"];
const getPath=(path,target=config)=>path.split(".").reduce((value,key)=>value[key],target);
const isExperimental=()=>config.schema_version===3;
const compareEnabled=()=>isExperimental()&&$("#compare-legacy").checked;
function assignPath(target,path,value){const bits=path.split("."),key=bits.pop(),parent=bits.reduce((current,part)=>current[part],target);parent[key]=value;}
const escapeHtml=text=>String(text).replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[ch]));
const formatUnits=value=>`${(value/1000000).toFixed(1)}M`;
const formatMemory=value=>`${(value/1048576).toFixed(1)} MiB`;

function controlMarkup(item){
  const value=getPath(item.path),id=`field-${item.path.replaceAll(".","-")}`,title=item.hint?` title="${escapeHtml(item.hint)}"`:"";
  if(item.type==="select")return `<div class="field select-field"${title}><label for="${id}">${item.label}</label><select id="${id}" data-path="${item.path}">${item.options.map(option=>`<option${option===value?" selected":""}>${option}</option>`).join("")}</select></div>`;
  if(item.type==="checkbox")return `<div class="field checkbox-field"${title}><label for="${id}"><span>${item.label}</span><input id="${id}" data-path="${item.path}" type="checkbox"${value?" checked":""}></label></div>`;
  if(item.range)return `<div class="field range-field"${title}><label for="${id}">${item.label}</label><div class="range-edit"><input id="${id}" data-path="${item.path}" type="range" min="${item.min}" max="${item.max}" step="${item.step}" value="${value}"><input id="${id}-value" class="range-number" data-path="${item.path}" aria-label="${item.label} value" type="number" min="${item.min}" max="${item.max}" step="${item.step}" value="${value}"></div></div>`;
  return `<div class="field number-field"${title}><label for="${id}">${item.label}</label><input id="${id}" data-path="${item.path}" type="number" min="${item.min}" max="${item.max}" step="${item.step}" value="${value}"></div>`;
}
function readControl(input,item){
  if(item.type==="select")return{value:input.value,clamped:false};
  if(item.type==="checkbox")return{value:input.checked,clamped:false};
  const parsed=Number(input.value);if(input.value.trim()===""||!Number.isFinite(parsed))throw new Error(`${item.label} must be a number`);
  let value=Math.max(item.min,Math.min(item.max,parsed));if(item.integer)value=Math.round(value);
  return{value,clamped:value!==parsed};
}
function syncControl(input,item,value){const peers=input.closest(".field")?.querySelectorAll("[data-path]")||[input];for(const peer of peers){if(peer.dataset.path!==item.path)continue;if(item.type==="checkbox")peer.checked=value;else peer.value=value;}}
function commitControl(input,item){
  const previous=getPath(item.path);let read;
  try{
    read=readControl(input,item);if(Object.is(previous,read.value)){syncControl(input,item,previous);return;}
    const candidate=PNG2ANSI.clone(config);assignPath(candidate,item.path,read.value);PNG2ANSI.validateConfig(candidate);config=candidate;
    settingsVersion++;if(isExperimental())savedSynthesis=PNG2ANSI.clone(config.synthesis);
    syncControl(input,item,read.value);updateVocabulary();updateGuidance();schedule(read.clamped?`${item.label} limited to ${read.value}. `:"");
  }catch(error){syncControl(input,item,previous);setStatus(`${item.label}: ${error.message}`,"error");}
}
function renderControls(){
  $("#basic-controls").innerHTML=basic.map(controlMarkup).join("");$("#advanced-controls").innerHTML=advanced.map(controlMarkup).join("");
  $("#synthesis-controls").innerHTML=isExperimental()?synthesisControls.map(controlMarkup).join(""):"";
  $("#synthesis-panel").hidden=!isExperimental();$("#engine-select").value=isExperimental()?"synthesis":"legacy";
  $("#compare-legacy").disabled=!isExperimental();if(!isExperimental())$("#compare-legacy").checked=false;
  document.querySelectorAll("[data-path]").forEach(input=>{
    const item=controls.find(control=>control.path===input.dataset.path),isSlider=input.type==="range",event=isSlider?"input":"change";
    input.addEventListener(event,()=>commitControl(input,item));
    if(!isSlider&&item.type!=="select"&&item.type!=="checkbox"){
      input.addEventListener("blur",()=>commitControl(input,item));input.addEventListener("keydown",event=>{if(event.key==="Enter")commitControl(input,item);});
      input.addEventListener("input",()=>{const value=Number(input.value);if(input.value!==""&&Number.isFinite(value)&&(value<item.min||value>item.max))commitControl(input,item);});
    }
  });
  updateComparisonLayout();updateVocabulary();updateGuidance();
}
function setEngine(value){
  try{
    if(value==="synthesis"&&!isExperimental()){
      const candidate=PNG2ANSI.experimentalConfig(config);if(savedSynthesis)candidate.synthesis=PNG2ANSI.clone(savedSynthesis);
      PNG2ANSI.validateConfig(candidate);config=candidate;
    }else if(value==="legacy"&&isExperimental()){
      savedSynthesis=PNG2ANSI.clone(config.synthesis);config=PNG2ANSI.legacyConfig(config);
    }else return;
    settingsVersion++;renderControls();schedule("Engine changed. ");
  }catch(error){$("#engine-select").value=isExperimental()?"synthesis":"legacy";setStatus(error.message,"error");}
}
function currentCodes(){return referenceInfo?referenceInfo.codes:PNG2ANSI.vocabularies()[config.vocabulary];}
function planConversion(){
  const main=PNG2ANSI.configFrom(config),codes=[...currentCodes()],legacy=compareEnabled()?PNG2ANSI.legacyConfig(main):null;
  const primaryUnits=PNG2ANSI.workloadUnits(main,codes.length),legacyUnits=legacy?PNG2ANSI.workloadUnits(legacy,codes.length):0;
  const mainMemory=PNG2ANSI.memoryEstimate?PNG2ANSI.memoryEstimate(main,codes.length):0;
  const legacyMemory=legacy&&PNG2ANSI.memoryEstimate?PNG2ANSI.memoryEstimate(legacy,codes.length):0;
  const c=main.canvas,retainedBytes=legacy?c.columns*c.rows*(c.cell_width*c.cell_height*8+32):0;
  return{main,legacy,codes,primaryUnits,legacyUnits,totalUnits:primaryUnits+legacyUnits,memoryBytes:Math.max(mainMemory,legacyMemory)+retainedBytes,
    referenceCounts:referenceInfo?{...referenceInfo.counts}:undefined};
}
function checkPlan(plan,override=false){
  if(!Number.isSafeInteger(maxWorkUnits)||maxWorkUnits<1)throw new Error("Max work units must be a positive safe integer");
  if(PNG2ANSI.validateMemory){PNG2ANSI.validateMemory(plan.main,plan.codes.length);if(plan.legacy)PNG2ANSI.validateMemory(plan.legacy,plan.codes.length);}
  if(PNG2ANSI.MAX_MEMORY_BYTES&&plan.memoryBytes>PNG2ANSI.MAX_MEMORY_BYTES)throw new Error(`Estimated peak ${formatMemory(plan.memoryBytes)} exceeds the fixed ${formatMemory(PNG2ANSI.MAX_MEMORY_BYTES)} memory bound. Reduce canvas or sample dimensions, or turn off comparison. The work override does not bypass this bound.`);
  if(!override){
    PNG2ANSI.validateWorkload(config,currentCodes().length,maxWorkUnits);
    if(plan.totalUnits>maxWorkUnits)throw new Error(`Comparison requires ${formatUnits(plan.primaryUnits)} synthesis + ${formatUnits(plan.legacyUnits)} legacy = ${formatUnits(plan.totalUnits)} work units; the current limit is ${formatUnits(maxWorkUnits)}. Reduce canvas, samples, vocabulary or refinement; turn off comparison; raise the limit; or use GO / OVERRIDE once.`);
  }
}
function workloadText(units){return `${formatUnits(units)} / ${formatUnits(maxWorkUnits)} work units`;}
function updateWorkload(){
  const plan=planConversion(),host=$("#workload-estimate"),over=plan.totalUnits>maxWorkUnits;
  host.textContent=workloadText(plan.totalUnits);host.classList.toggle("over-budget",over);$("#override-go").classList.toggle("required",over);
  $("#estimate-detail").textContent=plan.legacy?`${formatUnits(plan.primaryUnits)} synthesis + ${formatUnits(plan.legacyUnits)} legacy; sequential work is included in the ceiling.`:"One conversion. Comparison adds a separately estimated legacy fit.";
  $("#memory-estimate").textContent=plan.memoryBytes?`${formatMemory(plan.memoryBytes)} estimated peak / ${formatMemory(PNG2ANSI.MAX_MEMORY_BYTES)} fixed bound`:"";
  $("#memory-estimate").classList.toggle("over-budget",Boolean(PNG2ANSI.MAX_MEMORY_BYTES&&plan.memoryBytes>PNG2ANSI.MAX_MEMORY_BYTES));
  return plan.totalUnits;
}
function updateVocabulary(){
  const codes=currentCodes();$("#glyph-strip").textContent=PNG2ANSI.glyphStrip(codes);$("#glyph-count").textContent=`${codes.length} source glyphs${refs.length?" · references override preset":""}`;updateWorkload();
}
function updateGuidance(){
  $("#derez-guidance").textContent=config.derez.enabled?`Derez ${config.derez.width}×${config.derez.height}; each dimension is capped at the source size.`:"Derez off; source proceeds at the normal sampling stage.";
  const mode=config.nl_filter.mode,guidance=mode==="alpha-trimmed-mean"?"Alpha trims high and low outliers; useful for impulse noise.":mode==="optimal-estimation"?"Alpha estimates noise strength; useful for general smoothing.":"Alpha boosts the centre against its local mean; watch for halos.";
  $("#nl-guidance").textContent=config.nl_filter.enabled?`${mode}, radius ${config.nl_filter.radius}, alpha ${config.nl_filter.alpha}. ${guidance}`:`NL Filter off. ${guidance}`;
  $("#profile-boundary").textContent=isExperimental()?"Schema v3 · experimental web synthesis. pyANSI accepts v1/v2 only. Switching to legacy exports a v2 profile.":"Schema v2 · legacy conversion and portable pyANSI profile.";
  $("#synthesis-guidance").textContent=isExperimental()?`${modeDescriptions[config.synthesis.mode]||""} ${refs.length?"Imported reference frequencies are available.":"Reference frequency bias is inactive until an ANSI reference is added."}`:"";
  const styleField=$("#field-style");if(styleField){
    styleField.title=isExperimental()?"Legacy baseline style used when comparison is enabled. New synthesis is controlled separately.":"Legacy photographic or industrial fitting.";
    if(styleField.labels?.[0])styleField.labels[0].textContent=isExperimental()?"Legacy comparison style":"Style";
  }
  $("#legacy-title").textContent=`Legacy ${config.style}`;
}
function setStatus(text,kind=""){$("#status").textContent=text;$("#status-dot").className=`status-dot ${kind}`;}
function publishWorkerHealth(){const host=$("#worker-health");host.textContent=workerStats.retiring?"finishing graphics cleanup":workerStats.active?`worker ${workerStats.phase}`:"worker idle";for(const [key,value] of Object.entries(workerStats))host.dataset[key]=value;}
function finishWorker(state=workerState){
  if(!state||state!==workerState)return;
  state.instance.terminate();worker=null;workerState=null;workerStats.terminated++;workerStats.active=0;workerStats.retiring=0;workerStats.phase="idle";publishWorkerHealth();
  queueMicrotask(startQueuedConversion);
}
function stopWorker(){
  if(!workerState)return;
  if(workerState.awaitingRetirement)return;
  // Firefox can crash if a worker is terminated inside native font or canvas
  // work. Fitting is still interrupted immediately; a native phase retires at
  // the next acknowledged boundary, with every stale result suppressed.
  if(workerState.phase==="prepare"||workerState.phase==="render"){
    if(!workerState.retiring)workerStats.deferredCancellations++;
    workerState.retiring=true;workerStats.retiring=1;publishWorkerHealth();return;
  }
  finishWorker();
}
function startQueuedConversion(){
  if(worker||decodingRun!==null||!pendingRun)return;
  const next=pendingRun;pendingRun=null;if(next.id===job&&activePlan)convert(next.id,next.override);
}
function setBusy(busy){$("#cancel-conversion").disabled=!busy;$("#run-conversion").disabled=!sourceFile||sourceLoading;$("#override-go").disabled=!sourceFile||sourceLoading;}
function disposeResult(result){if(result)for(const url of result.urls||[])URL.revokeObjectURL(url);}
function clearResults(){
  disposeResult(lastResult);disposeResult(lastBaseline);lastResult=null;lastBaseline=null;
  $("#ansi-preview").removeAttribute("src");$("#legacy-preview").removeAttribute("src");$("#output-stage").classList.add("empty");$("#legacy-stage").classList.add("empty");
  $("#inspection-canvas").hidden=true;$("#glyph-grid").hidden=true;$("#result-meta").textContent="Awaiting current settings";$("#legacy-meta").textContent=compareEnabled()?"Queued after the current synthesis":"Enable comparison to generate a matched baseline";
  $("#diagnostics-summary").textContent="Run experimental synthesis to inspect refinement.";$("#diagnostics-body").replaceChildren();$("#cell-readout").textContent="Hover the current result to inspect a cell.";
  toggleDownloads(false);$("#download-legacy-ansi").disabled=true;$("#download-legacy-png").disabled=true;$("#download-legacy-config").disabled=true;
}
function makeWorker(id){
  if(worker)throw new Error("A previous conversion is still releasing its graphics resources");
  const url=URL.createObjectURL(new Blob([WORKER_SOURCE],{type:"text/javascript"}));let instance;
  try{instance=new Worker(url);}finally{URL.revokeObjectURL(url);}
  const state={instance,id,phase:"paused",retiring:false,awaitingRetirement:false};worker=instance;workerState=state;
  workerStats.created++;workerStats.active++;workerStats.phase="paused";workerStats.maxActive=Math.max(workerStats.maxActive,workerStats.active);publishWorkerHealth();
  instance.onmessage=event=>handleWorkerMessage(event,state);
  instance.onerror=event=>{if(state!==workerState)return;finishWorker(state);if(id!==job)return;activePlan=null;setBusy(false);setStatus(`Conversion worker stopped: ${event.message||"unknown error"}`,"error");$("#progress").style.width="0";};
  return instance;
}
function schedule(notice="",override=false){
  clearTimeout(timer);pendingRun=null;const id=++job;forcedJob=override?id:0;stopWorker();activePlan=null;clearResults();setBusy(false);
  if(!sourceFile||sourceLoading){$("#progress").style.width="0";return;}
  try{activePlan=planConversion();checkPlan(activePlan,override);}catch(error){activePlan=null;setStatus(error.message,"error");$("#progress").style.width="0";return;}
  $("#progress").style.width="1%";setBusy(true);
  setStatus(override?`${notice}Work-limit override armed; the fixed memory bound remains active…`:`${notice}Queued latest settings…`,override?"override":"busy");
  timer=setTimeout(()=>{timer=0;pendingRun={id,override};startQueuedConversion();},240);
}
async function convert(id,override=false){
  if(id!==job||!activePlan)return;
  if(worker||decodingRun!==null){pendingRun={id,override};return;}
  decodingRun=id;const plan=activePlan,file=sourceFile;let bitmap=null;
  setStatus(override?"Override active · preparing worker…":"Preparing worker…",override?"override":"busy");$("#progress").style.width="2%";
  try{
    bitmap=await createImageBitmap(file);if(id!==job){bitmap.close();return;}checkDimensions(bitmap.width,bitmap.height);
    makeWorker(id);workerStats.started++;
    worker.postMessage({id,bitmap,config:plan.main,codes:plan.codes,maxWorkUnits,overrideWorkLimit:override,compareLegacy:Boolean(plan.legacy),referenceCounts:plan.referenceCounts},[bitmap]);bitmap=null;
  }catch(error){bitmap?.close();if(id===job){finishWorker();activePlan=null;setBusy(false);setStatus(error.message,"error");$("#progress").style.width="0";}}
  finally{decodingRun=null;startQueuedConversion();}
}
function cancelConversion(){
  clearTimeout(timer);timer=0;pendingRun=null;job++;sourceRequest++;sourceLoading=false;forcedJob=0;stopWorker();activePlan=null;workerStats.cancelled++;clearResults();setBusy(false);publishWorkerHealth();$("#progress").style.width="0";
  setStatus("Cancelled. Change a setting or choose Run conversion to restart.");
}
function makeResult(message,profile){
  const ansiBlob=new Blob([message.ansi],{type:"application/octet-stream"}),pngBlob=new Blob([message.png],{type:"image/png"}),url=URL.createObjectURL(pngBlob),urls=[url],inspection={};
  for(const [name,buffer] of Object.entries(message.inspection||{})){const inspectUrl=URL.createObjectURL(new Blob([buffer],{type:"image/png"}));urls.push(inspectUrl);inspection[name]=inspectUrl;}
  return{ansiBlob,pngBlob,url,urls,inspection,width:message.width,height:message.height,config:PNG2ANSI.clone(profile),cells:message.cells,diagnostics:message.diagnostics,timing:message.timing,
    workUnits:message.workUnits,elapsedMs:message.elapsedMs,memoryBytes:message.memoryBytes,glyphCount:message.glyphCount};
}
function handleWorkerMessage(event,state=workerState){
  const message=event.data;
  if(!state||state!==workerState||message.id!==state.id){workerStats.staleIgnored++;publishWorkerHealth();return;}
  if(message.type==="checkpoint"){
    if(!["prepare","fit","render","complete"].includes(message.phase)||!Number.isSafeInteger(message.token))return;
    if(state.retiring||message.id!==job){
      workerStats.staleIgnored++;state.retiring=true;state.awaitingRetirement=true;state.phase="retiring";workerStats.retiring=1;workerStats.phase="retiring";publishWorkerHealth();
      // Let convert unwind and close its transferred bitmap before termination.
      state.instance.postMessage({id:message.id,type:"abort",phase:message.phase,token:message.token});return;
    }
    // Set the phase before acknowledging: the worker cannot enter native work
    // before this message, and cannot cross a later boundary without another.
    state.phase=message.phase;workerStats.phase=message.phase;publishWorkerHealth();
    state.instance.postMessage({id:message.id,type:"continue",phase:message.phase,token:message.token});return;
  }
  if(message.type==="retired"){
    if(!state.awaitingRetirement){workerStats.staleIgnored++;publishWorkerHealth();return;}
    workerStats.retired++;finishWorker(state);return;
  }
  if(message.id!==job||state.retiring){
    workerStats.staleIgnored++;
    if(message.type==="error"||message.type==="result")finishWorker(state);else publishWorkerHealth();
    return;
  }
  if(message.type==="progress"){
    const value=Number.isFinite(message.value)?Math.max(0,Math.min(1,message.value)):0;
    $("#progress").style.width=`${5+Math.round(value*88)}%`;setStatus(`${message.id===forcedJob?"OVERRIDE · ":""}${message.stage||"Fitting cells"} · ${Math.round(value*100)}%`,message.id===forcedJob?"override":"busy");return;
  }
  if(message.type==="error"){finishWorker(state);activePlan=null;setBusy(false);setStatus(message.message,"error");$("#progress").style.width="0";return;}
  if(message.type!=="result"||!activePlan)return;
  const isLegacy=message.role==="legacy",profile=isLegacy?activePlan.legacy:activePlan.main;if(!profile)return;
  const result=makeResult(message,profile);workerStats.results++;
  const meta=`${profile.canvas.columns}×${profile.canvas.rows} cells · ${message.glyphCount} masks · ${formatUnits(message.workUnits)} units · ${Math.round(message.elapsedMs||0)} ms`;
  if(isLegacy){
    disposeResult(lastBaseline);lastBaseline=result;$("#legacy-preview").src=result.url;$("#legacy-stage").classList.remove("empty");$("#legacy-meta").textContent=meta;
    $("#download-legacy-ansi").disabled=false;$("#download-legacy-png").disabled=false;$("#download-legacy-config").disabled=false;
  }else{
    disposeResult(lastResult);lastResult=result;$("#output-stage").classList.remove("empty");$("#result-meta").textContent=meta;toggleDownloads(true);renderInspection();renderDiagnostics();
    if(activePlan.legacy)$("#legacy-meta").textContent="Current synthesis ready; fitting matched legacy result…";
  }
  layoutPreviews();
  if(message.final!==false){
    const total=activePlan.totalUnits,wasForced=message.id===forcedJob,compared=Boolean(activePlan.legacy);finishWorker(state);activePlan=null;setBusy(false);$("#progress").style.width="100%";
    setStatus(`${wasForced?"OVERRIDE complete · ":""}${compared?"Comparison ready · ":""}${profile.canvas.columns}×${profile.canvas.rows} · ${workloadText(total)}${message.totalElapsedMs?` · ${Math.round(message.totalElapsedMs)} ms`:""}`,"ready");workerStats.completed++;
  }
  publishWorkerHealth();
}
function toggleDownloads(enabled){$("#download-ansi").disabled=!enabled;$("#download-png").disabled=!enabled;}
function updateComparisonLayout(){const enabled=compareEnabled();$("#legacy-panel").hidden=!enabled;$("#workbench").classList.toggle("comparing",enabled);layoutPreviews();}
function layoutPreview(stageId,frameId,width,height){
  if(!width||!height)return;const stage=$(stageId),frame=$(frameId),selected=$("#preview-scale").value;
  if(!stage.clientWidth||!stage.clientHeight)return;
  const scale=selected==="fit"?Math.min((stage.clientWidth-4)/width,(stage.clientHeight-4)/height,1):Number(selected);
  frame.style.width=`${Math.max(1,Math.round(width*scale))}px`;frame.style.height=`${Math.max(1,Math.round(height*scale))}px`;
  frame.dataset.scale=String(scale);
  if(frameId==="#result-frame"&&lastResult){const c=lastResult.config.canvas;$("#glyph-grid").style.backgroundSize=`${c.cell_width*scale}px ${c.cell_height*scale}px`;}
}
function layoutPreviews(){
  if(sourceSize)layoutPreview("#source-stage","#source-frame",sourceSize.width,sourceSize.height);
  if(lastResult)layoutPreview("#output-stage","#result-frame",lastResult.width,lastResult.height);
  if(lastBaseline)layoutPreview("#legacy-stage","#legacy-frame",lastBaseline.width,lastBaseline.height);
}
function renderInspection(){
  const modeInput=$("#inspection-mode"),edgeOption=modeInput.querySelector('[value="edges"]'),paletteOption=modeInput.querySelector('[value="palette"]'),regionOption=modeInput.querySelector('[value="regions"]');
  edgeOption.disabled=!lastResult?.inspection.edge;paletteOption.disabled=!lastResult?.cells;regionOption.disabled=!lastResult?.diagnostics?.regionPalettes?.length;
  if(!lastResult)return;
  if((modeInput.value==="edges"&&edgeOption.disabled)||(modeInput.value==="palette"&&paletteOption.disabled)||(modeInput.value==="regions"&&regionOption.disabled))modeInput.value="result";
  const mode=modeInput.value,canvas=$("#inspection-canvas"),image=$("#ansi-preview"),useCanvas=mode==="palette"||mode==="regions";canvas.hidden=!useCanvas;image.hidden=useCanvas;$("#glyph-grid").hidden=mode!=="glyph-grid";
  image.src=mode==="edges"?lastResult.inspection.edge:lastResult.url;
  if(mode==="palette"){
    const c=lastResult.config.canvas,cells=lastResult.cells;canvas.width=c.columns*4;canvas.height=c.rows*4;
    const ctx=canvas.getContext("2d");for(let i=0;i<cells.fg.length;i++){
      const x=(i%c.columns)*4,y=Math.floor(i/c.columns)*4;ctx.fillStyle=`rgb(${PNG2ANSI.PALETTE[cells.bg[i]].join(",")})`;ctx.fillRect(x,y,4,4);
      ctx.fillStyle=`rgb(${PNG2ANSI.PALETTE[cells.fg[i]].join(",")})`;ctx.fillRect(x+1,y+1,2,2);
    }
  }
  if(mode==="regions"){
    const c=lastResult.config.canvas,diag=lastResult.diagnostics,regionSize=lastResult.config.synthesis.region_size,regionColumns=diag.regionColumns||Math.ceil(c.columns/regionSize),unit=8;
    canvas.width=c.columns*unit;canvas.height=c.rows*unit;const ctx=canvas.getContext("2d");ctx.fillStyle="#000";ctx.fillRect(0,0,canvas.width,canvas.height);
    diag.regionPalettes.forEach((palette,index)=>{
      const x=(index%regionColumns)*regionSize*unit,y=Math.floor(index/regionColumns)*regionSize*unit,w=Math.min(regionSize*unit,canvas.width-x),h=Math.min(regionSize*unit,canvas.height-y);
      if(w<=0||h<=0)return;
      palette.forEach((colour,i)=>{if(!PNG2ANSI.PALETTE[colour])return;const left=Math.floor(i*w/palette.length),right=Math.floor((i+1)*w/palette.length);ctx.fillStyle=`rgb(${PNG2ANSI.PALETTE[colour].join(",")})`;ctx.fillRect(x+left,y,right-left,h);});
      ctx.strokeStyle="#ffffff77";ctx.lineWidth=1;ctx.strokeRect(x+.5,y+.5,w-1,h-1);
    });
  }
  $("#inspection-note").textContent=mode==="edges"?"Source structure after preprocessing. This inspection image is not the exported artwork.":mode==="palette"?"Each cell shows its background around its foreground colour. Exports always contain the finished artwork.":mode==="regions"?"Each outlined source region shows the colour vocabulary available to its glyph candidates. Exports contain the finished artwork.":mode==="glyph-grid"?"Glyph cell boundaries over the finished result. Exports omit the grid.":"Finished ANSI cells. PNG export is the same raster without inspection overlays.";
  layoutPreviews();
}
function renderDiagnostics(){
  const host=$("#diagnostics-body"),diag=lastResult?.diagnostics;host.replaceChildren();
  if(!diag){$("#diagnostics-summary").textContent="Legacy fitting · no neighbourhood refinement diagnostics.";return;}
  const energy=Array.isArray(diag.energy)?diag.energy:[],changed=Array.isArray(diag.changed)?diag.changed:[];
  $("#diagnostics-summary").textContent=`${diag.mode||config.synthesis?.mode||"Synthesis"} · ${diag.passesCompleted??changed.length} refinement passes · ${diag.candidatesPerCell??config.synthesis?.candidates??"?"} candidates/cell`;
  const raster=diag.fontRaster,emptyFaces=raster?["left","right","top","bottom"].filter(face=>raster[face]===0):[];
  if(emptyFaces.length){
    const notice=document.createElement("p");notice.id="font-raster-notice";notice.dataset.emptyEdges=emptyFaces.join(",");
    notice.textContent=`No glyph ink reaches the ${emptyFaces.join(", ")} cell ${emptyFaces.length===1?"edge":"edges"} with this font and vocabulary. Foreground strokes cannot join there. Try another font size, cell geometry or vocabulary.`;
    if(raster.cellWidth===8&&raster.cellHeight===16&&[14,15].includes(raster.fontSize)&&currentCodes().includes(219))notice.textContent+=" For this bundled font in 8×16 cells, try Font size 16 and a matched legacy comparison.";
    host.append(notice);
  }
  if(energy.length){
    const title=document.createElement("p");title.textContent="Refinement objective is internal to this mode; a lower value alone does not establish artistic quality.";host.append(title);
    const table=document.createElement("table");table.innerHTML="<thead><tr><th>Stage</th><th>Objective</th><th>Cells changed</th></tr></thead>";
    const tbody=document.createElement("tbody");energy.forEach((value,i)=>{const row=document.createElement("tr");for(const text of [i?`Pass ${i}`:"Initial",Number.isFinite(value)?value.toFixed(5):String(value),i?String(changed[i-1]??"—"):"—"]){const cell=document.createElement("td");cell.textContent=text;row.append(cell);}tbody.append(row);});table.append(tbody);host.append(table);
  }
  if(lastResult.cells){
    const used=[...new Set([...lastResult.cells.fg,...lastResult.cells.bg])].sort((a,b)=>a-b),colours=document.createElement("div");colours.className="palette-swatches";
    const label=document.createElement("strong");label.textContent=`${used.length} output colours`;colours.append(label);
    for(const colour of used){const swatch=document.createElement("span");swatch.className="palette-swatch";swatch.style.backgroundColor=`rgb(${PNG2ANSI.PALETTE[colour].join(",")})`;swatch.title=`Palette ${colour}: ${PNG2ANSI.PALETTE[colour].join(", ")}`;swatch.setAttribute("aria-label",swatch.title);colours.append(swatch);}host.append(colours);
  }
  if(Array.isArray(diag.regionPalettes)&&diag.regionPalettes.length){
    const regions=document.createElement("details"),summary=document.createElement("summary");summary.textContent=`${diag.regionPalettes.length} palette regions`;regions.append(summary);
    const regionList=document.createElement("div");regionList.className="region-palettes";
    for(const [index,entry] of diag.regionPalettes.slice(0,128).entries()){
      const colours=Array.isArray(entry)?entry:entry?.colours||entry?.colors||entry?.palette||[];
      const row=document.createElement("div");row.className="palette-swatches";const label=document.createElement("span");label.textContent=String(index+1);row.append(label);
      for(const colour of colours){if(!PNG2ANSI.PALETTE[colour])continue;const swatch=document.createElement("span");swatch.className="palette-swatch";swatch.style.backgroundColor=`rgb(${PNG2ANSI.PALETTE[colour].join(",")})`;swatch.title=`Palette ${colour}`;row.append(swatch);}regionList.append(row);
    }
    regions.append(regionList);if(diag.regionPalettes.length>128){const note=document.createElement("p");note.textContent="Showing the first 128 regions.";regions.append(note);}host.append(regions);
  }
}
function inspectCell(event){
  if(!lastResult?.cells)return;const frame=$("#result-frame"),rect=frame.getBoundingClientRect(),c=lastResult.config.canvas,x=Math.floor((event.clientX-rect.left)/rect.width*c.columns),y=Math.floor((event.clientY-rect.top)/rect.height*c.rows);
  if(x<0||y<0||x>=c.columns||y>=c.rows)return;const i=y*c.columns+x,cells=lastResult.cells,code=cells.codes?.[i];
  if($("#inspection-mode").value==="regions"&&lastResult.diagnostics?.regionPalettes){const size=lastResult.config.synthesis.region_size,columns=lastResult.diagnostics.regionColumns||Math.ceil(c.columns/size),region=Math.floor(y/size)*columns+Math.floor(x/size);$("#cell-readout").textContent=`Region ${region+1} · palette indices ${(lastResult.diagnostics.regionPalettes[region]||[]).join(", ")}`;return;}
  $("#cell-readout").textContent=`Cell ${x+1}, ${y+1} · ${code===undefined?"":`CP437 0x${Number(code).toString(16).padStart(2,"0").toUpperCase()} ${JSON.stringify(PNG2ANSI.CP437[code])} · `}foreground ${cells.fg[i]} · background ${cells.bg[i]}`;
}
function checkDimensions(width,height){
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>MAX_SOURCE_SIDE||height>MAX_SOURCE_SIDE||width*height>MAX_SOURCE_PIXELS)throw new Error(`Source raster exceeds the fixed ${MAX_SOURCE_PIXELS.toLocaleString("en-US")}-pixel / ${MAX_SOURCE_SIDE}-pixel-side bound, or has invalid dimensions. Resize the source before import.`);
}
async function inspectImageHeader(file,readFullHeader=false){
  if(!file.size||file.size>MAX_FILE_BYTES)throw new Error(`Choose a non-empty raster file no larger than ${MAX_FILE_BYTES/1048576} MiB.`);
  const bytes=new Uint8Array(await file.slice(0,readFullHeader?file.size:262144).arrayBuffer()),view=new DataView(bytes.buffer);let width,height,format;
  if(bytes.length>=24&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)){format="PNG";width=view.getUint32(16);height=view.getUint32(20);}
  else if(bytes.length>=26&&bytes[0]===66&&bytes[1]===77){format="BMP";const dib=view.getUint32(14,true);if(dib===12){width=view.getUint16(18,true);height=view.getUint16(20,true);}else if(dib>=40&&bytes.length>=26){width=view.getInt32(18,true);height=Math.abs(view.getInt32(22,true));}}
  else if(bytes.length>=30&&String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WEBP"){
    format="WebP";const kind=String.fromCharCode(...bytes.slice(12,16));
    if(kind==="VP8X"){width=1+bytes[24]+(bytes[25]<<8)+(bytes[26]<<16);height=1+bytes[27]+(bytes[28]<<8)+(bytes[29]<<16);}
    else if(kind==="VP8 "&&bytes[23]===157&&bytes[24]===1&&bytes[25]===42){width=view.getUint16(26,true)&16383;height=view.getUint16(28,true)&16383;}
    else if(kind==="VP8L"&&bytes[20]===47){const bits=view.getUint32(21,true);width=(bits&16383)+1;height=((bits>>>14)&16383)+1;}
  }else if(bytes.length>=4&&bytes[0]===255&&bytes[1]===216){
    format="JPEG";let p=2;
    while(p+4<bytes.length){
      if(bytes[p++]!==255)break;while(bytes[p]===255)p++;const marker=bytes[p++];if(marker===0xd9||marker===0xda)break;if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;
      if(p+2>bytes.length)break;const size=view.getUint16(p);if(size<2)break;
      if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&p+7<=bytes.length){height=view.getUint16(p+3);width=view.getUint16(p+5);break;}p+=size;
    }
  }
  if(!format)throw new Error("Unsupported or invalid image. Choose PNG, JPEG, WebP or BMP.");
  if(width===undefined||height===undefined){
    // JPEG metadata can precede dimensions by more than the initial bounded peek.
    // The encoded-file ceiling bounds this fallback before any image decoding.
    if(!readFullHeader&&bytes.length<file.size)return inspectImageHeader(file,true);
    throw new Error(`Cannot safely read ${format} dimensions. Re-save the image as PNG, JPEG, WebP or BMP.`);
  }
  checkDimensions(width,height);
  return{width,height,format};
}
async function loadSource(file){
  if(!file)return;const request=++sourceRequest;clearTimeout(timer);pendingRun=null;job++;stopWorker();activePlan=null;sourceLoading=true;toggleDownloads(false);setBusy(true);setStatus("Checking source image…","busy");
  let bitmap=null;
  try{
    await inspectImageHeader(file);if(request!==sourceRequest)return;
    bitmap=await createImageBitmap(file);const width=bitmap.width,height=bitmap.height;bitmap.close();bitmap=null;if(request!==sourceRequest)return;checkDimensions(width,height);
    const nextUrl=URL.createObjectURL(file);if(sourceUrl)URL.revokeObjectURL(sourceUrl);sourceUrl=nextUrl;sourceFile=file;sourceSize={width,height};sourceLoading=false;
    $("#source-preview").src=sourceUrl;$("#source-stage").classList.remove("empty");$("#source-meta").firstElementChild.textContent=`${file.name} · ${width}×${height}`;
    layoutPreviews();setBusy(false);schedule();
  }catch(error){bitmap?.close();if(request!==sourceRequest)return;sourceLoading=false;setBusy(false);toggleDownloads(Boolean(lastResult));setStatus(`Image error: ${error.message}`,"error");}
}
function stem(name){return name.replace(/\.(?:ans\.)?png$|\.ans$/i,"").toLowerCase();}
async function loadReferences(files){
  const request=++referenceRequest,all=[...files],ans=all.filter(file=>/\.ans$/i.test(file.name)),pngs=all.filter(file=>/\.png$/i.test(file.name));if(!ans.length)return;
  try{
    const total=refs.reduce((sum,ref)=>sum+ref.bytes.length,0)+ans.reduce((sum,file)=>sum+file.size,0);if(total>MAX_REFERENCE_BYTES)throw new Error(`ANSI references exceed the ${MAX_REFERENCE_BYTES/1048576} MiB total byte bound.`);
    const pending=[];let previewPixels=refs.reduce((sum,ref)=>sum+(ref.previewPixels||0),0);
    for(const file of ans){
      const match=pngs.find(png=>stem(png.name)===stem(file.name));let preview=null;
      if(match){const info=await inspectImageHeader(match);previewPixels+=(info.width||0)*(info.height||0);if(previewPixels>MAX_SOURCE_PIXELS)throw new Error("Reference previews exceed the shared 16-megapixel bound.");preview={file:match,pixels:(info.width||0)*(info.height||0)};}
      const bytes=new Uint8Array(await file.arrayBuffer());if(request!==referenceRequest)return;pending.push({name:file.name,bytes,preview});
    }
    if(request!==referenceRequest)return;
    const newInputs=[...refs.map(ref=>ref.bytes),...pending.map(ref=>ref.bytes)],statistics=PNG2ANSI.referenceStatistics?PNG2ANSI.referenceStatistics(newInputs):{codes:PNG2ANSI.referenceVocabulary(newInputs),counts:{}};
    for(const ref of pending)refs.push({name:ref.name,bytes:ref.bytes,preview:ref.preview?URL.createObjectURL(ref.preview.file):null,previewPixels:ref.preview?.pixels||0});referenceInfo=statistics;
    renderReferences();updateVocabulary();updateGuidance();schedule("References updated. ");
  }catch(error){if(request===referenceRequest)setStatus(`Reference error: ${error.message}`,"error");}
}
function renderReferences(){const host=$("#reference-cards");host.innerHTML=refs.map(ref=>`<article class="ref-card">${ref.preview?`<img src="${ref.preview}" alt="">`:"<span class=terminal-glyph>≡</span>"}<div><strong title="${escapeHtml(ref.name)}">${escapeHtml(ref.name)}</strong><small>${ref.bytes.length.toLocaleString()} bytes</small></div></article>`).join("");$("#clear-references").hidden=!refs.length;}
function clearReferences(){referenceRequest++;refs.forEach(ref=>ref.preview&&URL.revokeObjectURL(ref.preview));refs=[];referenceInfo=null;renderReferences();updateVocabulary();updateGuidance();schedule("References cleared. ");}
function download(blob,name){if(!blob)return;const url=URL.createObjectURL(blob),anchor=document.createElement("a");anchor.href=url;anchor.download=name;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function basename(){return(sourceFile?.name||"conversion").replace(/\.[^.]+$/,"");}
function exportConfig(value,name){download(new Blob([JSON.stringify(value,null,2)+"\n"],{type:"application/json"}),name);}
async function importProfile(file){
  if(!file)return;const request=++profileRequest,version=settingsVersion;pendingProfileReads++;
  try{
    if(file.size>1024*1024)throw new Error("Profile exceeds the 1 MiB bound.");
    const text=await file.text();if(request!==profileRequest||version!==settingsVersion)return;const candidate=PNG2ANSI.configFrom(JSON.parse(text));
    config=candidate;settingsVersion++;if(isExperimental())savedSynthesis=PNG2ANSI.clone(config.synthesis);renderControls();if(sourceFile)schedule("Profile imported. ");else setStatus("Profile imported","ready");
  }catch(error){if(request===profileRequest&&version===settingsVersion)setStatus(`Profile error: ${error.message}`,"error");}
  finally{pendingProfileReads--;}
}
function bundledSampleFile(){const raw=atob(SAMPLE_IMAGE_BASE64),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);return new File([bytes],"panel_box_cyberpunk_machinery_6LKC6GX0.png",{type:"image/png"});}
function applyTheme(value){const theme=THEMES.includes(value)?value:"cyber-fab";document.documentElement.dataset.theme=theme;$("#theme-select").value=theme;try{localStorage.setItem("png2ansi-theme",theme);}catch{}return theme;}
function commitMaxWorkUnits(){
  const input=$("#max-work-units"),parsed=Number(input.value),previous=maxWorkUnits;
  if(input.value.trim()===""||!Number.isFinite(parsed)||parsed<1){input.value=previous;setStatus("Max work units must be a positive number","error");return;}
  const next=Math.min(Number.MAX_SAFE_INTEGER,Math.max(1,Math.round(parsed)));input.value=next;if(next===previous){updateWorkload();return;}maxWorkUnits=next;try{localStorage.setItem("png2ansi-max-work-units",String(maxWorkUnits));}catch{}updateWorkload();if(sourceFile)schedule("Work ceiling updated. ");
}

$("#source-file").addEventListener("change",event=>{loadSource(event.target.files[0]);event.target.value="";});
$("#load-sample").addEventListener("click",()=>loadSource(bundledSampleFile()));
$("#source-stage").addEventListener("dragover",event=>{event.preventDefault();event.dataTransfer.dropEffect="copy";});
$("#source-stage").addEventListener("drop",event=>{event.preventDefault();loadSource([...event.dataTransfer.files][0]);});
$("#reference-files").addEventListener("change",event=>{loadReferences(event.target.files);event.target.value="";});$("#clear-references").addEventListener("click",clearReferences);
$("#download-ansi").addEventListener("click",()=>download(lastResult?.ansiBlob,`${basename()}.ans`));$("#download-png").addEventListener("click",()=>download(lastResult?.pngBlob,`${basename()}.ans.png`));
$("#download-config").addEventListener("click",()=>exportConfig(config,`${basename()}.png2ansi.json`));
$("#download-legacy-ansi").addEventListener("click",()=>download(lastBaseline?.ansiBlob,`${basename()}.legacy.ans`));$("#download-legacy-png").addEventListener("click",()=>download(lastBaseline?.pngBlob,`${basename()}.legacy.ans.png`));
$("#download-legacy-config").addEventListener("click",()=>{if(lastBaseline)exportConfig(lastBaseline.config,`${basename()}.legacy.png2ansi.json`);});
$("#config-file").addEventListener("change",event=>{importProfile(event.target.files[0]);event.target.value="";});
$("#reset-config").addEventListener("click",()=>{settingsVersion++;profileRequest++;config=PNG2ANSI.configFrom();savedSynthesis=PNG2ANSI.SYNTHESIS_DEFAULTS?PNG2ANSI.clone(PNG2ANSI.SYNTHESIS_DEFAULTS):null;renderControls();schedule("Defaults restored. ");});
$("#safe-max-candidates").addEventListener("click",()=>{const candidate=PNG2ANSI.clone(config);candidate.fit.foreground_candidates=12;candidate.fit.background_candidates=8;PNG2ANSI.validateConfig(candidate);config=candidate;settingsVersion++;renderControls();schedule("Legacy colour candidates set to 12×8; current work is estimated below. ");});
$("#override-go").addEventListener("click",()=>schedule("RED GO · ",true));$("#run-conversion").addEventListener("click",()=>schedule());$("#cancel-conversion").addEventListener("click",cancelConversion);
$("#engine-select").addEventListener("change",event=>setEngine(event.target.value));
$("#compare-legacy").addEventListener("change",()=>{updateComparisonLayout();updateWorkload();schedule("Comparison changed. ");});
$("#preview-scale").addEventListener("change",layoutPreviews);$("#inspection-mode").addEventListener("change",renderInspection);$("#result-frame").addEventListener("pointermove",inspectCell);
$("#max-work-units").addEventListener("change",commitMaxWorkUnits);$("#max-work-units").addEventListener("blur",commitMaxWorkUnits);$("#max-work-units").addEventListener("keydown",event=>{if(event.key==="Enter")commitMaxWorkUnits();});
$("#theme-select").addEventListener("change",event=>applyTheme(event.target.value));
window.addEventListener("pagehide",()=>{job++;sourceRequest++;profileRequest++;referenceRequest++;pendingRun=null;clearTimeout(timer);stopWorker();disposeResult(lastResult);disposeResult(lastBaseline);if(sourceUrl)URL.revokeObjectURL(sourceUrl);for(const ref of refs)if(ref.preview)URL.revokeObjectURL(ref.preview);});
if(typeof ResizeObserver!=="undefined"){const observer=new ResizeObserver(layoutPreviews);for(const id of ["#source-stage","#output-stage","#legacy-stage"])observer.observe($(id));}else window.addEventListener("resize",layoutPreviews);
let savedTheme="cyber-fab";try{savedTheme=localStorage.getItem("png2ansi-theme")||savedTheme;}catch{}applyTheme(savedTheme);
try{const savedMax=Number(localStorage.getItem("png2ansi-max-work-units"));if(Number.isSafeInteger(savedMax)&&savedMax>0)maxWorkUnits=savedMax;}catch{}$("#max-work-units").value=maxWorkUnits;
renderControls();publishWorkerHealth();setBusy(false);
window.__PNG2ANSI_TEST__={offline:true,version:"0.5.0",defaults:PNG2ANSI.clone(PNG2ANSI.DEFAULTS),loadSource,importProfile,loadReferences,clearReferences,bundledSampleFile,schedule,cancelConversion,setEngine,applyTheme,
  get theme(){return document.documentElement.dataset.theme;},get maxWorkUnits(){return maxWorkUnits;},get config(){return PNG2ANSI.clone(config);},get references(){return refs.length;},get sourceName(){return sourceFile?.name||null;},get job(){return job;},get pendingProfileReads(){return pendingProfileReads;},get workerStats(){return{...workerStats};},
  get result(){return lastResult?{config:PNG2ANSI.clone(lastResult.config),width:lastResult.width,height:lastResult.height,cells:lastResult.cells,diagnostics:lastResult.diagnostics,workUnits:lastResult.workUnits}:null;},
  get baseline(){return lastBaseline?{config:PNG2ANSI.clone(lastBaseline.config),width:lastBaseline.width,height:lastBaseline.height,cells:lastBaseline.cells,workUnits:lastBaseline.workUnits}:null;}};
