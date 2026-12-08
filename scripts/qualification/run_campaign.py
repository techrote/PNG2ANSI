#!/usr/bin/env python3
"""Run real offline browser conversions and record independently checked evidence.

Requires Python Pillow, numpy, psutil, Playwright plus a real browser. Runtime
application remains dependency-free. No network requests are permitted by the
page's CSP; the runner also blocks http(s) requests and records attempts.
"""
from pathlib import Path
import argparse
import base64
import hashlib
import io
import json
import os
import platform
import threading
import time
import numpy as np
import psutil
from PIL import Image
from playwright.sync_api import sync_playwright
from ansi_format import parse_classic, independent_render
from analyze_artwork import coverage_metrics, edge_continuity_metrics
from offline_browser import launch_options, OFFLINE_PROXY

ROOT=Path(__file__).resolve().parents[2]
CONVERT = r"""async ({data,profile,codes,inspect,exportIR})=>{
  const raw=atob(data), bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
  const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
  const config=PNG2ANSI.configFrom(profile);
  const useCodes=codes||PNG2ANSI.vocabularies()[config.vocabulary];
  const start=performance.now();
  const result=await PNG2ANSI.convert(bitmap,config,useCodes,null,{inspect});
  const elapsed=performance.now()-start;
  const encode=bytes=>{let text='';for(let i=0;i<bytes.length;i+=16384)text+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(text);};
  // Independent ANSI parser outside the browser validates encoding. These
  // masks are extracted from the actual renderer to independently rasterize
  // parsed cells, checking that export and preview refer to identical cells.
  let masks=null,ir=null;
  if(PNG2ANSI.glyphMasks){
    const m=await PNG2ANSI.glyphMasks(useCodes,config.canvas),size=config.canvas.cell_width*config.canvas.cell_height;
    const packed=new Float32Array(m.codes.length*size);m.hi.forEach((v,i)=>packed.set(v,i*size));
    masks={codes:m.codes,size,endian:new Uint8Array(new Uint16Array([1]).buffer)[0]===1?'little':'big',data:encode(new Uint8Array(packed.buffer))};
    if(exportIR){
      const source=PNG2ANSI.preprocess(bitmap,config),lowSize=config.canvas.sample_width*config.canvas.sample_height,low=new Float32Array(m.codes.length*lowSize);
      m.low.forEach((v,i)=>low.set(v,i*lowSize));
      ir={formatVersion:1,config,palette:PNG2ANSI.PALETTE,source:{width:source.width,height:source.height,pixelsBase64:encode(source.pixels)},masks:{...masks,lowSize,lowData:encode(new Uint8Array(low.buffer))}};
    }
  }
  bitmap.close();
  const simple=value=>JSON.parse(JSON.stringify(value,(_,v)=>ArrayBuffer.isView(v)?Array.from(v):v));
  return {ansi:encode(result.ansi),png:encode(new Uint8Array(await result.png.arrayBuffer())),
    elapsedMs:elapsed,workUnits:result.workUnits,width:result.width,height:result.height,
    glyphCount:result.glyphCount,memoryBytes:result.memoryBytes||null,
    diagnostics:result.diagnostics?simple(result.diagnostics):null,config,masks,
    timing:result.timing||null,cells:result.cells?simple(result.cells):null,ir};
}"""


class RSSMonitor:
    """Summed process RSS, including browser+renderer; shared pages may repeat."""
    def __init__(self):self.stop=threading.Event();self.peak=0;self.thread=None
    def __enter__(self):
        self.thread=threading.Thread(target=self.sample,daemon=True);self.thread.start();return self
    def sample(self):
        while not self.stop.is_set():
            total=0
            for p in psutil.Process().children(recursive=True):
                try:total+=p.memory_info().rss
                except (psutil.NoSuchProcess,psutil.AccessDenied):pass
            self.peak=max(self.peak,total);self.stop.wait(.05)
    def __exit__(self,*_):self.stop.set();self.thread.join()


def srgb_lab(rgb):
    a=rgb/255;linear=np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4)
    xyz=linear@np.array([[.4124564,.3575761,.1804375],[.2126729,.7151522,.0721750],[.0193339,.1191920,.9503041]]).T
    xyz/=np.array([.95047,1,1.08883]);f=np.where(xyz>216/24389,np.cbrt(xyz),(24389/27*xyz+16)/116)
    return np.stack((116*f[...,1]-16,500*(f[...,0]-f[...,1]),200*(f[...,1]-f[...,2])),axis=-1)


def metrics(source, preview, cells, c, masks=None):
    ref=np.asarray(source.resize(preview.size,Image.Resampling.LANCZOS).convert('RGB'),float)
    out=np.asarray(preview.convert('RGB'),float)
    def gradients(a):
        lum=a@np.array([.2126,.7152,.0722]);gy,gx=np.gradient(lum);return gx,gy,np.hypot(gx,gy)
    sx,sy,sm=gradients(ref);ox,oy,om=gradients(out);strong=sm>max(8,float(np.quantile(sm,.80)))
    aligned=np.abs(sx*ox+sy*oy)/np.maximum(sm*om,1e-9)
    direction=float(np.mean(np.minimum(om[strong]/np.maximum(sm[strong],1),1)*aligned[strong])) if strong.any() else 1
    # Seams are compared with source transitions, not rewarded just for being flat.
    cw,ch=c['cell_width'],c['cell_height'];seams=[]
    for x in range(cw,out.shape[1],cw):seams.append(np.abs((out[:,x]-out[:,x-1])-(ref[:,x]-ref[:,x-1])).mean())
    for y in range(ch,out.shape[0],ch):seams.append(np.abs((out[y]-out[y-1])-(ref[y]-ref[y-1])).mean())
    codes=cells['codes'];rows,cols=codes.shape
    neighbor_equal=np.zeros_like(codes,dtype=bool)
    neighbor_equal[1:]|=codes[1:]==codes[:-1];neighbor_equal[:-1]|=codes[:-1]==codes[1:]
    neighbor_equal[:,1:]|=codes[:,1:]==codes[:,:-1];neighbor_equal[:,:-1]|=codes[:,:-1]==codes[:,1:]
    counts=np.bincount(codes.ravel(),minlength=256);p=counts[counts>0]/codes.size
    colors=np.bincount(np.concatenate([cells['fg'].ravel(),cells['bg'].ravel()]),minlength=16)
    means=out.reshape(rows,ch,cols,cw,3).mean(axis=(1,3));srcmeans=ref.reshape(rows,ch,cols,cw,3).mean(axis=(1,3))
    residual=means-srcmeans;second=[]
    if cols>2:second.append(np.abs(residual[:,2:]-2*residual[:,1:-1]+residual[:,:-2]).mean())
    if rows>2:second.append(np.abs(residual[2:]-2*residual[1:-1]+residual[:-2]).mean())
    result=dict(rgbRMSE=float(np.sqrt(np.mean((ref-out)**2))),meanDeltaE76=float(np.linalg.norm(srgb_lab(ref)-srgb_lab(out),axis=2).mean()),
                cellMeanSRGBRMSE=float(np.sqrt(np.mean((srcmeans-means)**2))),
                cellMeanDeltaE76=float(np.linalg.norm(srgb_lab(srcmeans)-srgb_lab(means),axis=2).mean()),
                directionalRetention=direction,sourceRelativeSeamMAE=float(np.mean(seams)),
                isolatedGlyphFraction=float((~neighbor_equal).mean()),glyphEntropyBits=float(-(p*np.log2(p)).sum()),
                glyphCount=int((counts>0).sum()),paletteConcentration4=float(np.sort(colors)[-4:].sum()/colors.sum()),
                spatialResidualSecondDifference=float(np.mean(second)),glyphHistogram={str(i):int(n) for i,n in enumerate(counts) if n})
    result.update(edge_continuity_metrics(ref,out,cw,ch))
    if masks is not None:result.update(coverage_metrics(cells,masks))
    return result


def common_profile():
    # Explicit geometry shared by original legacy and new synthesis. The
    # application's preserved legacy default remains font14. Actual font16
    # masks have real bottom ports and a solid full block in8x16 cells.
    return dict(schema_version=2,canvas=dict(columns=80,rows=40,font_size=16),
                image=dict(brightness=1,contrast=1,saturation=1,gamma=1,sharpness=1),nl_filter=dict(enabled=False))


def cases_for(fixture, baseline_only, profile_set='gallery'):
    if profile_set=='legacy-controls':
        # Qualify preserved defaults and actual v1/Derez/NL preprocessing,
        # separately from the neutral, explicitly font16 artwork gallery.
        for style in ['photographic','industrial']:
            yield f'legacy-{style}-defaults',dict(schema_version=2,style=style)
            yield f'legacy-{style}-v1-alpha-derez',dict(schema_version=1,style=style,
                derez=dict(enabled=True,width=96,height=80),
                nl_filter=dict(enabled=True,mode='alpha-trimmed-mean',radius=.55,alpha=.42),
                image=dict(brightness=1.05,contrast=.95,saturation=.9,gamma=1.3,sharpness=1.1))
            yield f'legacy-{style}-optimal-aspect',dict(schema_version=2,style=style,
                canvas=dict(columns=64,rows=32,sample_width=3,sample_height=6),
                nl_filter=dict(enabled=True,mode='optimal-estimation',radius=.85,alpha=.65),
                image=dict(brightness=.95,contrast=1.1,saturation=.8,gamma=.9,sharpness=.8))
        return
    common=common_profile()
    for style in ['photographic','industrial']:
        yield f"legacy-{style}",dict(common,style=style)
    if not baseline_only:
        for mode in fixture['recommended_modes']:
            yield mode,dict(common,schema_version=3,synthesis=dict(mode=mode))


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--html',type=Path,default=ROOT/'PNG2ANSI-web.html')
    parser.add_argument('--output',type=Path,default=ROOT/'evidence/structural-synthesis-002/campaign')
    parser.add_argument('--browser',choices=['chromium','firefox'],default='chromium')
    parser.add_argument('--baseline-only',action='store_true');parser.add_argument('--limit',type=int)
    parser.add_argument('--profile-set',choices=['gallery','legacy-controls'],default='gallery')
    parser.add_argument('--fixtures',nargs='*');parser.add_argument('--repeat',type=int,default=1)
    parser.add_argument('--modes',nargs='*');parser.add_argument('--export-ir',action='store_true',help='Export actual browser masks and preprocessed source for deterministic offline analysis.');args=parser.parse_args();args.output.mkdir(parents=True,exist_ok=True)
    fixtures=json.loads((ROOT/'tests/fixtures/structural/manifest.json').read_text())['fixtures']
    if args.profile_set=='legacy-controls' and not args.fixtures:fixtures=[f for f in fixtures if f['id'] in ['02-panel','14-hopper-photo']]
    if args.fixtures:fixtures=[f for f in fixtures if any(s in f['id'] for s in args.fixtures)]
    if args.limit:fixtures=fixtures[:args.limit]
    records=[];attempts=[]
    with sync_playwright() as pw:
        launch=launch_options(args.browser,os.environ.get(args.browser.upper()))
        browser=getattr(pw,args.browser).launch(**launch);page=browser.new_page(viewport=dict(width=1440,height=1000));page.set_default_timeout(300000)
        page.route('http://**',lambda r:(attempts.append(r.request.url),r.abort()))
        page.route('https://**',lambda r:(attempts.append(r.request.url),r.abort()))
        page.goto(args.html.resolve().as_uri());assert page.evaluate('typeof PNG2ANSI')=='object'
        # Use the exact embedded core in a real Blob worker, matching the app's
        # OffscreenCanvas/WorkerGlobalScope font path rather than main-thread
        # canvas behavior. Keep one worker to measure bounded cache reuse.
        page.evaluate(r'''body=>{
          const source=document.scripts[0].textContent+'\nself.onmessage=async event=>{try{self.postMessage({result:await ('+body+')(event.data)});}catch(e){self.postMessage({error:e.message,stack:e.stack});}}';
          const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));window.__campaignWorker=new Worker(url);URL.revokeObjectURL(url);
        }''',CONVERT)
        run=r'''arg=>new Promise((resolve,reject)=>{__campaignWorker.onmessage=e=>e.data.error?reject(new Error(e.data.error+'\n'+e.data.stack)):resolve(e.data.result);__campaignWorker.onerror=e=>reject(new Error(e.message));__campaignWorker.postMessage(arg);})'''
        for fixture in fixtures:
            file=ROOT/fixture['path'];raw=file.read_bytes();source=Image.open(file)
            assert hashlib.sha256(raw).hexdigest()==fixture['sha256']
            for mode,profile in cases_for(fixture,args.baseline_only,args.profile_set):
                if args.modes and mode not in args.modes:continue
                stem=f"{fixture['id']}--{mode}";hashes=[];times=[];peak=0
                for _ in range(args.repeat):
                    with RSSMonitor() as monitor:result=page.evaluate(run,dict(data=base64.b64encode(raw).decode(),profile=profile,codes=None,inspect=False,exportIR=args.export_ir))
                    peak=max(peak,monitor.peak);ansi=base64.b64decode(result['ansi']);png=base64.b64decode(result['png']);hashes.append(hashlib.sha256(ansi).hexdigest());times.append(result['elapsedMs'])
                assert len(set(hashes))==1,f'non-deterministic repeated output: {stem}'
                config=result['config'];c=config['canvas'];cells=parse_classic(ansi,c['columns'],c['rows']);preview=Image.open(io.BytesIO(png)).convert('RGB')
                assert preview.size==(c['columns']*c['cell_width'],c['rows']*c['cell_height'])
                agreement=None;mask_bank=None;masks=None
                if result['masks']:
                    packed=result['masks'];values=np.frombuffer(base64.b64decode(packed['data']),dtype='<f4' if packed['endian']=='little' else '>f4').reshape(len(packed['codes']),packed['size'])
                    masks=dict(zip(packed['codes'],values));expected=independent_render(cells,masks,c['cell_width'],c['cell_height']);assert np.array_equal(expected,np.asarray(preview)),f'preview/export disagreement: {stem}';agreement=True
                    font_hash=hashlib.sha256((ROOT/'assets/DejaVuSansMono.ttf').read_bytes()).hexdigest()
                    mask_hash=hashlib.sha256(np.asarray(packed['codes'],dtype='u1').tobytes()+values.astype('<f4').tobytes()+json.dumps(c,sort_keys=True).encode()+font_hash.encode()).hexdigest()
                    mask_bank=f'masks-{mask_hash[:20]}.npz'
                    if not (args.output/mask_bank).exists():np.savez_compressed(args.output/mask_bank,codes=np.asarray(packed['codes'],dtype=np.uint16),masks=values.reshape(-1,c['cell_height'],c['cell_width']),cell_width=c['cell_width'],cell_height=c['cell_height'],font_size=c['font_size'],fontSHA256=font_hash,maskSHA256=mask_hash)
                if result.get('ir'):
                    folder=args.output/'ir';folder.mkdir(exist_ok=True)
                    result['ir']['htmlSHA256']=hashlib.sha256(args.html.read_bytes()).hexdigest()
                    (folder/(stem+'.json')).write_text(json.dumps(result['ir'],separators=(',',':'))+'\n')
                for ext,data in [('ans',ansi),('png',png)]: (args.output/f'{stem}.{ext}').write_bytes(data)
                (args.output/f'{stem}.json').write_text(json.dumps(config,indent=2)+'\n')
                rec=dict(id=stem,fixture=fixture['id'],family=fixture['family'],mode=mode,sourceSHA256=fixture['sha256'],ansiSHA256=hashes[0],pngSHA256=hashlib.sha256(png).hexdigest(),
                         elapsedMs=times,peakSummedProcessRSSBytes=peak,workUnits=result['workUnits'],memoryEstimateBytes=result['memoryBytes'],glyphMasks=result['glyphCount'],
                         formatValid=True,previewExportAgreement=agreement,maskBank=mask_bank,repeatCount=args.repeat,metrics=metrics(source,preview,cells,c,masks),diagnostics=result['diagnostics'])
                records.append(rec);print(f"{stem}: {times[-1]:.1f}ms, {result['workUnits']/1e6:.2f}M units, {hashes[0][:12]}",flush=True)
                report=dict(browser=args.browser,browserVersion=browser.version,platform=platform.platform(),python=platform.python_version(),profileSet=args.profile_set,
                            htmlSHA256=hashlib.sha256(args.html.read_bytes()).hexdigest(),networkAttempts=attempts,browserBackgroundProxy=OFFLINE_PROXY,records=records,
                            notes=['Latency is measured inside the actual browser, from convert call through PNG creation, includes font/masks on first use.',
                                   'RSS is peak summed child-process RSS sampled every 50ms including browser services. Shared pages can be double counted; not a per-algorithm allocation measurement.',
                                   'Metrics compare output to source resized to preview dimensions; no metric is an artistic score.',
                                   'Cell-mean colour diagnostics average encoded sRGB within each character cell before comparison. They expose coarse colour versus glyph texture, not a calibrated viewing-distance or linear-light perception model.',
                                   'Gallery profiles use explicit font16 in8x16 cells; the separate legacy-controls set exercises preserved font14 defaults, v1 migration, Derez and all three NL modes. Original and current runs always use identical requested profiles.',
                                   'The collection mixes controlled procedural illustrations, an existing repository image and one public-domain portrait photograph; it does not establish broad photographic generalization.'])
                temporary=args.output/'report.json.tmp';temporary.write_text(json.dumps(report,indent=2)+'\n');temporary.replace(args.output/'report.json')
        browser.close()
    assert not attempts,f'offline violations: {attempts}'
    print(f"Saved {len(records)} conversions and report to {args.output}")


if __name__=='__main__':main()
