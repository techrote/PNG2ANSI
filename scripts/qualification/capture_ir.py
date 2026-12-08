#!/usr/bin/env python3
"""Capture actual bundled-font masks and source preprocessing for offline study.

This records production browser rasterization, not a fitted conversion. The
separate IR replay harness can then vary objective terms without approximating
the source resize or font. Final artwork qualification still runs the complete
standalone browser converter.
"""
from pathlib import Path
import argparse
import base64
import hashlib
import json
import os
from playwright.sync_api import sync_playwright
from run_campaign import ROOT, common_profile
from offline_browser import launch_options, OFFLINE_PROXY

CAPTURE = r'''async ({data,profile})=>{
 const encode=bytes=>{let s='';for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(s);};
 const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
 const bitmap=await createImageBitmap(new Blob([bytes]));
 const config=PNG2ANSI.configFrom(profile),c=config.canvas,codes=PNG2ANSI.vocabularies()[config.vocabulary];
 const m=await PNG2ANSI.glyphMasks(codes,c),source=PNG2ANSI.preprocess(bitmap,config);
 const size=c.cell_width*c.cell_height,lowSize=c.sample_width*c.sample_height;
 const hi=new Float32Array(m.codes.length*size),low=new Float32Array(m.codes.length*lowSize);
 m.hi.forEach((v,i)=>hi.set(v,i*size));m.low.forEach((v,i)=>low.set(v,i*lowSize));bitmap.close();
 return{formatVersion:1,config,palette:PNG2ANSI.PALETTE,source:{width:source.width,height:source.height,pixelsBase64:encode(source.pixels)},masks:{codes:m.codes,size,lowSize,endian:new Uint8Array(new Uint16Array([1]).buffer)[0]===1?'little':'big',data:encode(new Uint8Array(hi.buffer)),lowData:encode(new Uint8Array(low.buffer))}};
}'''


def main():
    p=argparse.ArgumentParser();p.add_argument('--html',type=Path,default=ROOT/'PNG2ANSI-web.html')
    p.add_argument('--browser',choices=['firefox','chromium'],default='firefox');p.add_argument('--fixtures',nargs='*');p.add_argument('--font-size',type=int)
    p.add_argument('--output',type=Path,default=ROOT/'evidence/structural-synthesis-002/captured-ir');a=p.parse_args()
    a.output.mkdir(parents=True,exist_ok=True);artifact_hash=hashlib.sha256(a.html.read_bytes()).hexdigest()
    fixtures=json.loads((ROOT/'tests/fixtures/structural/manifest.json').read_text())['fixtures'];attempts=[];records=[]
    if a.fixtures:fixtures=[f for f in fixtures if any(s in f['id'] for s in a.fixtures)]
    with sync_playwright() as pw:
        browser=getattr(pw,a.browser).launch(**launch_options(a.browser,os.environ.get(a.browser.upper())))
        page=browser.new_page();page.set_default_timeout(90000)
        for scheme in ['http','https']:page.route(scheme+'://**',lambda r:(attempts.append(r.request.url),r.abort()))
        page.goto(a.html.resolve().as_uri())
        page.evaluate(r'''body=>{const script=document.scripts[0].textContent+'\nself.onmessage=async e=>{try{self.postMessage({result:await ('+body+')(e.data)});}catch(error){self.postMessage({error:error.message});}}';const url=URL.createObjectURL(new Blob([script],{type:'text/javascript'}));window.irWorker=new Worker(url);URL.revokeObjectURL(url);}''',CAPTURE)
        for fixture in fixtures:
            raw=(ROOT/fixture['path']).read_bytes();assert hashlib.sha256(raw).hexdigest()==fixture['sha256']
            profile=dict(common_profile(),schema_version=3,synthesis=dict(mode='structural'))
            if a.font_size is not None:profile['canvas']=dict(profile['canvas'],font_size=a.font_size)
            ir=page.evaluate(r'''arg=>new Promise((resolve,reject)=>{irWorker.onmessage=e=>e.data.error?reject(new Error(e.data.error)):resolve(e.data.result);irWorker.onerror=e=>reject(new Error(e.message));irWorker.postMessage(arg);})''',dict(data=base64.b64encode(raw).decode(),profile=profile))
            ir.update(htmlSHA256=artifact_hash,browser=a.browser,browserVersion=browser.version,sourceSHA256=fixture['sha256'],fixture=fixture['id'])
            path=a.output/(fixture['id']+'.json');path.write_text(json.dumps(ir,separators=(',',':'))+'\n')
            records.append(dict(id=fixture['id'],file=path.name,sha256=hashlib.sha256(path.read_bytes()).hexdigest()))
            print('Captured exact browser IR:',fixture['id'],flush=True)
        page.evaluate('irWorker.terminate()');browser.close()
    assert not attempts;assert hashlib.sha256(a.html.read_bytes()).hexdigest()==artifact_hash,'artifact changed during capture'
    (a.output/'manifest.json').write_text(json.dumps(dict(htmlSHA256=artifact_hash,browserBackgroundProxy=OFFLINE_PROXY,networkAttempts=attempts,records=records,kind='Rasterization capture, not fitted artwork qualification'),indent=2)+'\n')


if __name__=='__main__':main()
