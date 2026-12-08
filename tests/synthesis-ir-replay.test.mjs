import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,writeFile,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import vm from 'node:vm';
const scope={};scope.globalThis=scope;vm.createContext(scope);
for(const name of ['structure','synthesis','core'])vm.runInContext(await readFile(new URL(`../src/${name}.js`,import.meta.url),'utf8'),scope);
const harness=fileURLToPath(new URL('./synthesis-ir-replay.mjs',import.meta.url));
async function rejected(config,patch,pattern,packet={}){
  const dir=await mkdtemp(join(tmpdir(),'png2ansi-ir-reject-'));
  try{
    const ir={formatVersion:1,config,htmlSHA256:'0'.repeat(64),source:{width:1,height:1,pixelsBase64:''},masks:{codes:Array.from({length:224},(_,i)=>32+i),size:config.canvas.cell_width*config.canvas.cell_height,lowSize:config.canvas.sample_width*config.canvas.sample_height,endian:'little',data:'',lowData:''},...packet};
    await writeFile(join(dir,'ir.json'),JSON.stringify(ir));await writeFile(join(dir,'patch.json'),JSON.stringify(patch));
    const run=spawnSync(process.execPath,[harness,join(dir,'ir.json'),join(dir,'out'),join(dir,'patch.json')],{encoding:'utf8'});
    assert.notEqual(run.status,0);assert.match(run.stderr,pattern);
  }finally{await rm(dir,{recursive:true,force:true});}
}
test('IR replay refuses changed capture geometry before unpacking',async()=>{
  const config=scope.PNG2ANSI.experimentalConfig();await rejected(config,{canvas:{columns:79}},/Canvas\/font settings cannot change/);
});
test('IR replay validates experimental settings through core',async()=>{
  const config=scope.PNG2ANSI.experimentalConfig();await rejected(config,{synthesis:{passes:99}},/synthesis\.passes/);
});
test('IR replay enforces complete pipeline work even when synthesis alone fits',async()=>{
  const config=scope.PNG2ANSI.experimentalConfig({synthesis:{passes:3}}),synthesis=scope.PNG2ANSISynthesis.estimate(config,224).workUnits,complete=scope.PNG2ANSI.workloadUnits(config,224);
  assert.ok(synthesis<125000000&&complete>125000000,`${synthesis}/${complete}`);
  await rejected(config,{},/125,000,000|125000000|work units|workload/i);
});

test('IR replay rejects trailing bytes in packed Float32 glyph masks',async()=>{
  const config=scope.PNG2ANSI.experimentalConfig({canvas:{columns:16,rows:8}}),c=config.canvas;
  await rejected(config,{},/Packed mask byte length mismatch/,{masks:{codes:[32],size:c.cell_width*c.cell_height,lowSize:c.sample_width*c.sample_height,endian:'little',data:Buffer.alloc(c.cell_width*c.cell_height*4+1).toString('base64'),lowData:Buffer.alloc(c.sample_width*c.sample_height*4).toString('base64')}});
});
