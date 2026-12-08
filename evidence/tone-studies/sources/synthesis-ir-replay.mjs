// Replay an actual browser-exported preprocessed raster and rasterized masks.
// The application itself remains dependency-free; this research harness uses
// Pillow only to package an already-rendered RGB buffer as a PNG.
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {resolve,basename} from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import vm from "node:vm";

const [irArg,outArg,profileArg]=process.argv.slice(2);
if(!irArg||!outArg)throw new Error("Usage: node tests/synthesis-ir-replay.mjs browser-ir.json output-dir [profile-patch.json]");
const root=fileURLToPath(new URL("../",import.meta.url)),irPath=resolve(irArg),out=resolve(outArg),irRaw=await readFile(irPath),ir=JSON.parse(irRaw),scope={console,performance};scope.globalThis=scope;vm.createContext(scope);
const hash=b=>createHash("sha256").update(b).digest("hex"),sourceHashes={};
for(const name of ["structure","synthesis","core"]){const code=await readFile(resolve(root,`src/${name}.js`),"utf8");sourceHashes[name]=hash(code);vm.runInContext(code,scope,{filename:`${name}.js`});}
const api=scope.PNG2ANSI;let config=api.configFrom(ir.config);
if(ir.formatVersion!==1||config.schema_version!==3)throw new Error("Expected a format-v1 structural browser IR packet");
if(profileArg){const patch=JSON.parse(await readFile(resolve(profileArg),"utf8"));for(const [key,value] of Object.entries(patch)){if(value&&typeof value==="object"&&!Array.isArray(value))config[key]={...config[key],...value};else config[key]=value;}}
config=api.configFrom(config);
for(const key of Object.keys(ir.config.canvas))if(config.canvas[key]!==ir.config.canvas[key])throw new Error("Canvas/font settings cannot change without recapturing the source and glyph masks");
for(const key of Object.keys(config))if(key!=="synthesis"&&JSON.stringify(config[key])!==JSON.stringify(api.configFrom(ir.config)[key]))throw new Error("Only synthesis settings may change in a captured preprocessed IR replay");
const c=config.canvas,glyphCount=ir.masks?.codes?.length,estimate=scope.PNG2ANSISynthesis.estimate(config,glyphCount),memoryBytes=api.validateMemory(config,glyphCount),workUnits=api.validateWorkload(config,glyphCount);
if(ir.masks.size!==c.cell_width*c.cell_height||ir.masks.lowSize!==c.sample_width*c.sample_height)throw new Error("Captured glyph dimensions do not match the validated canvas");
const source={width:ir.source.width,height:ir.source.height,pixels:new Uint8ClampedArray(Buffer.from(ir.source.pixelsBase64,"base64"))};
if(ir.masks.endian!=="little")throw new Error("Only explicitly little-endian exported Float32 masks are supported");
const unpack=(encoded,size)=>{const bytes=Buffer.from(encoded,"base64");if(bytes.length!==ir.masks.codes.length*size*4)throw new Error("Packed mask byte length mismatch");const values=new Float32Array(bytes.length/4);for(let i=0;i<values.length;i++)values[i]=bytes.readFloatLE(i*4);if(values.length!==ir.masks.codes.length*size)throw new Error("Packed mask length mismatch");return ir.masks.codes.map((_,i)=>values.subarray(i*size,(i+1)*size));};
if(new Set(ir.masks.codes).size!==ir.masks.codes.length)throw new Error("Captured CP437 mask codes must be unique");
const masks={codes:ir.masks.codes,hi:unpack(ir.masks.data,ir.masks.size),low:unpack(ir.masks.lowData,ir.masks.lowSize)};
const start=performance.now(),result=scope.PNG2ANSISynthesis.fit(source,masks,config,null,{palette:ir.palette||api.PALETTE,inspect:true}),fitMs=performance.now()-start,ansi=api.ansiBytes(masks,result,config),width=c.columns*c.cell_width,height=c.rows*c.cell_height,rgb=Buffer.alloc(width*height*3),palette=ir.palette||api.PALETTE;
for(let cell=0;cell<result.chosen.length;cell++){
  const cx=cell%c.columns,cy=Math.floor(cell/c.columns),mask=masks.hi[result.chosen[cell]],f=palette[result.fg[cell]],b=palette[result.bg[cell]];
  for(let y=0;y<c.cell_height;y++)for(let x=0;x<c.cell_width;x++){const m=mask[y*c.cell_width+x],at=((cy*c.cell_height+y)*width+cx*c.cell_width+x)*3;for(let k=0;k<3;k++)rgb[at+k]=Math.round(b[k]+m*(f[k]-b[k]));}
}
await mkdir(out,{recursive:true});const stem=basename(irPath,".json"),prefix=resolve(out,stem),raw=prefix+".rgb";
await writeFile(raw,rgb);await writeFile(prefix+".ans",ansi);await writeFile(prefix+".json",JSON.stringify(config,null,2)+"\n");
execFileSync("python",["-c","from PIL import Image; from pathlib import Path; import sys; p=Path(sys.argv[1]); Image.frombytes('RGB',(int(sys.argv[3]),int(sys.argv[4])),p.read_bytes()).save(sys.argv[2]); p.unlink()",raw,prefix+".png",String(width),String(height)]);
const report={runtime:process.version,irSHA256:hash(irRaw),captureHTMLSHA256:ir.htmlSHA256||null,captureBrowser:ir.browser||null,captureBrowserVersion:ir.browserVersion||null,sourceHashes,synthesisSHA256:sourceHashes.synthesis,structureSHA256:sourceHashes.structure,coreSHA256:sourceHashes.core,workUnits,memoryBytes,ansiSHA256:hash(ansi),rgbSHA256:hash(rgb),fitMs,estimate,diagnostics:result.diagnostics,cells:{codes:[...result.chosen].map(g=>masks.codes[g]),fg:[...result.fg],bg:[...result.bg]}};
await writeFile(prefix+".report.json",JSON.stringify(report,null,2)+"\n");console.log(JSON.stringify({prefix,fitMs,ansiSHA256:report.ansiSHA256,rgbSHA256:report.rgbSHA256,initialEnergy:result.diagnostics.initialEnergy,finalEnergy:result.diagnostics.finalEnergy},null,2));
