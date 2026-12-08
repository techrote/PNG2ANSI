// Reproduce an archived artwork correction with its exact source and browser IR.
// Run from any cwd: node tests/replay-tone-study.mjs fern-after output-directory
import {readFile,writeFile,mkdir,mkdtemp,copyFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {resolve,join} from "node:path";
import {fileURLToPath} from "node:url";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";

const archive=fileURLToPath(new URL("../evidence/tone-studies/",import.meta.url));
const manifest=JSON.parse(await readFile(join(archive,"manifest.json"),"utf8"));
const [name,outArg]=process.argv.slice(2);
if(name==="--list"){console.log(Object.keys(manifest).join("\n"));process.exit(0);}
if(!Object.hasOwn(manifest,name)||!outArg)throw new Error("Usage: node tests/replay-tone-study.mjs <"+Object.keys(manifest).join("|")+"> output-directory");
const entry=manifest[name],output=resolve(outArg),hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const captureManifest=JSON.parse(await readFile(join(archive,"captures/manifest.json"),"utf8"));
const ir=gunzipSync(await readFile(join(archive,"captures",entry.capture+".json.gz")));
if(hash(ir)!==captureManifest[entry.capture].sha256)throw new Error("Archived capture hash mismatch");
const recorded=JSON.parse(await readFile(join(archive,name,entry.fixture+".report.json"),"utf8"));
const profile=JSON.parse(await readFile(join(archive,name,entry.fixture+".json"),"utf8"));
const temporary=await mkdtemp(join(tmpdir(),"png2ansi-tone-study-"));
try{
  await mkdir(join(temporary,"src"));await mkdir(join(temporary,"tests"));
  for(const module of ["structure","synthesis","core"]){
    const path=join(archive,"sources",module==="synthesis"?"synthesis-"+entry.variant+".js":module+".js");
    const code=await readFile(path);
    if(hash(code)!==recorded.sourceHashes[module])throw new Error("Archived "+module+" source hash mismatch");
    await writeFile(join(temporary,"src",module+".js"),code);
  }
  const harness=join(temporary,"tests/synthesis-ir-replay.mjs");
  await copyFile(join(archive,"sources/synthesis-ir-replay.mjs"),harness);
  const capturePath=join(temporary,entry.fixture+".json"),patchPath=join(temporary,"profile-patch.json");
  await writeFile(capturePath,ir);await writeFile(patchPath,JSON.stringify({synthesis:profile.synthesis}));
  execFileSync(process.execPath,[harness,capturePath,output,patchPath],{stdio:"inherit"});
  const replayed=JSON.parse(await readFile(join(output,entry.fixture+".report.json"),"utf8"));
  for(const key of ["ansiSHA256","rgbSHA256"])if(replayed[key]!==entry[key])throw new Error("Archived output differs: "+key);
  if(replayed.workUnits!==entry.workUnits)throw new Error("Archived complete workload estimate differs");
  console.log(name+": exact ANSI bytes and decoded RGB pixels match the archived source-pinned result.");
}finally{
  await rm(temporary,{recursive:true,force:true});
}
