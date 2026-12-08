import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {test} from "node:test";
import vm from "node:vm";
const read=path=>readFile(new URL(path,import.meta.url),"utf8");
const [html,app,worker,css,parameters,schema,webSchema]=await Promise.all([
 read("../PNG2ANSI-web.html"),read("../src/app.js"),read("../src/worker.js"),read("../src/styles.css"),
 read("../PARAMETERS.md"),read("../png2ansi.schema.json"),read("../png2ansi-web.schema.json")
]);
const context={console};context.globalThis=context;
for(const name of ["structure","synthesis","core"])vm.runInNewContext(await read("../src/"+name+".js"),context);
const api=context.PNG2ANSI;
test("standalone embeds all modules, font, sample and network isolation",async()=>{
 assert.match(html,/connect-src 'none'/);assert.match(html,/font\/ttf;base64,/);
 assert.equal((html.match(/<script>/g)||[]).length,2);
 assert.doesNotMatch(html,/<script[^>]+src=/i);assert.doesNotMatch(html,/<link[^>]+href=/i);
 assert.doesNotMatch(html,/\bfetch\s*\(|XMLHttpRequest|WebSocket/);
 for(const symbol of ["PNG2ANSIStructure","PNG2ANSISynthesis","PNG2ANSI"])assert.ok(html.includes(symbol));
 const sample=await readFile(new URL("../assets/panel_box_cyberpunk_machinery_6LKC6GX0.png",import.meta.url));
 assert.ok(html.includes(sample.toString("base64").slice(0,160)));
 assert.doesNotMatch(html,/\/\*__(?:CORE|APP|CSS|FONT|SAMPLE_IMAGE|WORKER_SOURCE|QUICKSTART)__\*\//);
});
test("ordinary numeric parameters remain alongside explicit experimental controls",()=>{
 for(const path of [...Object.keys(api.LIMITS),...Object.keys(api.SYNTHESIS_LIMITS)])assert.ok(app.includes('path:"'+path+'"'),"missing control "+path);
 for(const id of ["engine-select","synthesis-panel","compare-legacy","cancel-conversion","run-conversion","preview-scale","inspection-mode","max-work-units","override-go","download-ansi","download-png","download-config","config-file","reference-files"])assert.ok(html.includes('id="'+id+'"'),id);
 assert.match(app,/class="range-number"[^>]+type="number"/);
 assert.match(app,/PNG2ANSI\.validateConfig\(candidate\)/);assert.match(app,/schema_version===3/);
});
test("worker protocol retains termination, job fencing and sum-budgeted comparison",()=>{
 assert.match(app,/state\.instance\.terminate\(\)/);assert.match(app,/message\.id!==job/);
 assert.match(app,/pendingRun=\{id,override\};startQueuedConversion\(\);\},240\)/);
 assert.match(app,/workerState\.phase==="prepare"\|\|workerState\.phase==="render"/);
 assert.match(worker,/checkpoint:phase=>checkpoint\(id,phase\)/);
 assert.match(worker,/if\(id!==latest\)return/);assert.match(worker,/primaryUnits\+legacyUnits/);
 assert.match(worker,/totalUnits>maxWorkUnits/);assert.match(worker,/validateMemory/);
 assert.match(worker,/finally\{closeBitmap\(\);\}/);
 for(const field of ["sourceRequest","profileRequest","referenceCounts"])assert.ok(app.includes(field));
 assert.match(worker,/referenceCounts/);
});
test("portable v2 remains and experimental v3 is separately explicit",()=>{
 const portable=JSON.parse(schema),experimental=JSON.parse(webSchema);
 assert.equal(portable.properties.schema_version.const,2);assert.equal("synthesis" in portable.properties,false);
 assert.equal(experimental.properties.schema_version.const,3);assert.ok(experimental.required.includes("synthesis"));
 assert.equal(experimental.properties.synthesis.additionalProperties,false);
 assert.equal(portable.$defs.fit.properties.foreground_candidates.maximum,12);
 assert.equal(portable.$defs.fit.properties.background_candidates.maximum,8);
 assert.match(app,/pyANSI accepts v1\/v2 only/);
});
test("themes, legacy help, safety and reference import remain available",()=>{
 for(const theme of ["industrial-chase","magical-forest","spectral-gremlin","cyber-fab","basic-bios"]){assert.ok(html.includes(theme));assert.ok(css.includes(theme));}
 for(const label of ["Source raster","ANSI preview","Conversion console","LOAD SAMPLE","Download .ANS","Export profile","Advanced parameters","Enable Derez","Enable NL Filter","GO / OVERRIDE","Offline help · quickstart"])assert.ok(html.includes(label),label);
 for(const name of ["canvas.columns","canvas.rows","image.brightness","fit.foreground_candidates","fit.background_candidates","derez.enabled","nl_filter.mode","industrial.edge_weight"])assert.ok(parameters.includes(name),name);
 assert.match(app,/MAX_FILE_BYTES=64\*1024\*1024/);assert.match(app,/MAX_SOURCE_PIXELS=16777216/);
});

