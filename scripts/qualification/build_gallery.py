#!/usr/bin/env python3
"""Package actual outputs, diagnostic metrics and exact source identities.

The gallery presents every selected comparison, including weak results. It
does not rank artistic quality by reconstruction or optimizer energy.
"""
from pathlib import Path
import argparse
import hashlib
import html
import json
import os
import platform
import subprocess
from datetime import datetime, timezone
from PIL import Image,ImageDraw,ImageFont

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'evidence/structural-synthesis-002'

def read_json(path,default=None):
    try:return json.loads(path.read_text())
    except FileNotFoundError:return default

def git(*args):
    return subprocess.check_output(['git',*args],cwd=ROOT,text=True).strip()

def main():
    p=argparse.ArgumentParser();p.add_argument('--workflow-status',default='local');a=p.parse_args();OUT.mkdir(parents=True,exist_ok=True)
    manifest=read_json(ROOT/'tests/fixtures/structural/manifest.json',{'fixtures':[]})
    reports={name:read_json(OUT/name/'report.json') for name in ['chromium','firefox']}
    available=[name for name,r in reports.items() if r and r.get('records')]
    chosen='chromium' if 'chromium' in available else available[0] if available else None
    records=reports[chosen]['records'] if chosen else []
    by_id={r['id']:r for r in records};identities={n:read_json(OUT/n/'legacy-identity.json') for n in available}
    browser=read_json(OUT/'browser/report.json')
    envelope=read_json(OUT/'envelope/report.json')
    campaign_summary=read_json(OUT/'SUMMARY.json')
    profiles=[read_json(OUT/chosen/(r['id']+'.json')) for r in records] if chosen else []
    canvases={json.dumps(profile['canvas'],sort_keys=True) for profile in profiles if profile}
    common_canvas=json.loads(next(iter(canvases))) if len(canvases)==1 else None
    if common_canvas:
        c=common_canvas
        canvas_description=f"{c['columns']}×{c['rows']} cells, the bundled font at explicit size {c['font_size']} in {c['cell_width']}×{c['cell_height']} cells, {c['sample_width']}×{c['sample_height']} sampling"
    else:
        canvas_description='the canvas settings recorded in each downloadable profile'
    sources={str(f.relative_to(ROOT)):hashlib.sha256(f.read_bytes()).hexdigest() for f in [*sorted((ROOT/'src').glob('*')),ROOT/'scripts/build.mjs',ROOT/'png2ansi.schema.json',ROOT/'png2ansi-web.schema.json',ROOT/'PNG2ANSI-web.html'] if f.is_file()}
    status=dict(sourceCommit=git('rev-parse','HEAD'),sourceTree=git('rev-parse','HEAD^{tree}'),capturedUTC=datetime.now(timezone.utc).isoformat(),
                platform=platform.platform(),workflowStatusBeforeGallery=a.workflow_status,githubRunId=os.environ.get('GITHUB_RUN_ID'),
                sourceSHA256=sources,browserReports={n:{'browserVersion':reports[n]['browserVersion'],'conversionCount':len(reports[n]['records']),'legacyIdentitiesPassed':bool(identities[n] and identities[n].get('passed'))} for n in available},
                browserInteractionReport=browser,computationalEnvelopeReport=envelope,
                campaignSummary=campaign_summary,commonCanvas=common_canvas,selectedGalleryBrowser=chosen,
                qualificationBoundary='Experimental / Draft / HOLD. Metrics and a passing optimizer do not establish universal artistic improvement; visual review is recorded separately.')
    (OUT/'SOURCE.json').write_text(json.dumps(status,indent=2)+'\n')
    style='''body{margin:0;background:#10151d;color:#e6e0cf;font:15px/1.5 system-ui,sans-serif}header,main{max-width:1700px;margin:auto;padding:28px}h1{font-size:34px;margin:0 0 8px;color:#f1c879}h2{font-size:23px;margin:0 0 4px}p{max-width:1100px;color:#b8c2ca}a{color:#89d4dc}header{border-bottom:1px solid #31414e}.controls{display:flex;gap:20px;flex-wrap:wrap;align-items:center;position:sticky;top:0;background:#17222eee;padding:12px;z-index:2}select,button{background:#273b4a;color:#eef1e4;border:1px solid #50616a;padding:8px}section{margin:32px 0 56px;border-bottom:1px solid #334551;padding-bottom:24px}.grid{display:grid;grid-template-columns:repeat(5,minmax(180px,1fr));gap:12px}figure{margin:0;background:#17212b;padding:10px;overflow:auto}figure img{width:100%;height:auto;image-rendering:pixelated;display:block}body.native figure img{width:var(--native-width,640px);max-width:none}body.zoom figure img{width:calc(var(--native-width,640px)*2);max-width:none}figcaption{margin-top:8px}figcaption strong{display:block;color:#f0c884}small{color:#aab9c4}.links{display:flex;gap:12px;margin:8px 0}table{border-collapse:collapse;width:100%;font-size:13px}td,th{text-align:left;padding:6px;border-bottom:1px solid #3c4a54}.table-wrap{overflow:auto}details{margin-top:12px}footer{padding:20px;color:#aebbc1}@media(max-width:1000px){.grid{grid-template-columns:repeat(2,minmax(180px,1fr))}}@media(max-width:520px){.grid{grid-template-columns:1fr}}'''
    body=[];panels=[]
    metrics_fields=[('RGB RMSE','rgbRMSE'),('CIE76 ΔE','meanDeltaE76'),('Cell-mean sRGB RMSE','cellMeanSRGBRMSE'),('CIE76 of cell-mean sRGB','cellMeanDeltaE76'),('Luma direction retention','directionalRetention'),('Source-relative seam MAE','sourceRelativeSeamMAE'),('Crossing-edge support','sourceEdgeContinuitySupport'),('Supported crossing-pair fraction','sourceEdgeSupportedPairFraction'),('Disconnected endpoint support gap','sourceEdgeDisconnectedSupportGap'),('Isolated glyph fraction','isolatedGlyphFraction'),('Glyph entropy','glyphEntropyBits'),('Attribute palette top-4 share','paletteConcentration4'),('Coverage palette top-4 share','paletteCoverageConcentration4'),('Spatial residual noise','spatialResidualSecondDifference')]
    for fixture in manifest['fixtures']:
        source=ROOT/fixture['path'];modes=['legacy-photographic','legacy-industrial',*fixture['recommended_modes']]
        selected=[by_id[fixture['id']+'--'+mode] for mode in modes if fixture['id']+'--'+mode in by_id]
        if not selected:continue
        source_rel=os.path.relpath(source,OUT);figures=['<figure><img loading="lazy" src="'+source_rel+'" alt="Source '+html.escape(fixture['family'])+'"><figcaption><strong>Source</strong><small>'+html.escape(fixture['description'])+'</small></figcaption></figure>']
        for rec in selected:
            prefix=chosen+'/'+rec['id'];label=html.escape(rec['mode'])
            figures.append('<figure><img loading="lazy" src="'+prefix+'.png" alt="'+label+'"><figcaption><strong>'+label+'</strong><small>'+str(round(rec['elapsedMs'][-1],1))+' ms · '+str(round(rec['workUnits']/1e6,2))+' M units</small><div class="links"><a href="'+prefix+'.ans" download>ANS</a><a href="'+prefix+'.png" download>PNG</a><a href="'+prefix+'.json" download>Profile</a></div></figcaption></figure>')
        rows=[]
        for label,key in metrics_fields:rows.append('<tr><th>'+label+'</th>'+''.join('<td>'+(format(rec['metrics'][key],'.4f') if rec['metrics'].get(key) is not None else 'unavailable')+'</td>' for rec in selected)+'</tr>')
        table='<div class="table-wrap"><table><thead><tr><th>Diagnostic</th>'+''.join('<th>'+html.escape(rec['mode'])+'</th>' for rec in selected)+'</tr></thead><tbody>'+''.join(rows)+'</tbody></table></div>'
        body.append('<section data-family="'+html.escape(fixture['family'])+'"><h2>'+html.escape(fixture['family'].capitalize())+'</h2><p>'+html.escape(fixture['description'])+'</p><div class="grid">'+''.join(figures)+'</div><details><summary>Measured diagnostics and their limitations</summary><p>Errors compare against the same source. Cell-mean metrics average encoded sRGB within each character cell: a halftone can improve coarse colour while increasing pixel error; this is not a complete perception model. Ink and silhouette deliberately change tone; low reconstruction error is not their objective. Crossing-edge support measures nearby orientation-compatible edge pairs at cell seams, with a two-pixel tolerance; it is not a global connectivity score. Direction and seam diagnostics measure different properties. Isolated glyphs can be intentional accents. Optimizer energies are meaningful only within one fixed objective.</p>'+table+'</details></section>')
        panels.append((fixture,selected))
    if not body:body=['<p>No completed image conversions were available at packaging time. Read SOURCE.json and the workflow logs; this is an incomplete checkpoint.</p>']
    options=''.join('<option>'+html.escape(f['family'])+'</option>' for f,_ in panels)
    vocabulary_link=' · <a href="authored-vocabulary/gallery.html">Matched vocabulary study</a>' if (OUT/'authored-vocabulary/gallery.html').exists() else ''
    document='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PNG2ANSI · Structural synthesis comparisons</title><style>'+style+'</style><header><h1>Structural synthesis · comparative gallery</h1><p>Actual CP437 artwork from fourteen reproducible sources: twelve controlled illustrations, an existing machinery image and an attributed public-domain portrait photograph. The comparisons use '+html.escape(canvas_description)+', with matched vocabulary and classic palette. Legacy application defaults remain font 14. Profiles are downloadable for every conversion. Experimental / Draft / HOLD.</p><p>Every output shown is a real converter result. The two portrait sources deliberately include both a drawn study and a real photograph. The collection remains small and is not a general photographic-quality claim.</p><a href="SOURCE.json">Exact source and qualification manifest</a> · <a href="QUALIFICATION.md">Qualification summary</a> · <a href="'+(chosen+'/report.json' if chosen else 'SOURCE.json')+'">Measurements</a>'+vocabulary_link+'</header><main><div class="controls"><label>Family <select id="family"><option>All families</option>'+options+'</select></label><label>View <select id="scale"><option value="fit">Fit comparison</option><option value="native">Native 1×</option><option value="zoom">Enlarged 2×</option></select></label><span>Scroll inside individual panels at native/enlarged scale.</span></div>'+''.join(body)+'</main><footer>Sources: CC0 procedural fixtures, unchanged project sample and public-domain U.S. Navy portrait by James S. Davis. See each fixture provenance. CP437 font: bundled DejaVu Sans Mono. Source and profile identities are included with the evidence.</footer><script>document.querySelectorAll("figure img").forEach(im=>{const size=()=>im.style.setProperty("--native-width",im.naturalWidth+"px");if(im.complete)size();else im.addEventListener("load",size);});document.getElementById("family").onchange=e=>document.querySelectorAll("section").forEach(s=>s.hidden=e.target.value!=="All families"&&s.dataset.family!==e.target.value);document.getElementById("scale").onchange=e=>document.body.className=e.target.value;</script></html>'
    (OUT/'gallery.html').write_text(document)
    # Contact sheets aid explicit visual review; exports above stay unmodified.
    try:font=ImageFont.truetype(str(ROOT/'assets/DejaVuSansMono.ttf'),14)
    except OSError:font=ImageFont.load_default()
    for start in range(0,len(panels),3):
        group=panels[start:start+3];sheet=Image.new('RGB',(1300,len(group)*300),(16,21,29));d=ImageDraw.Draw(sheet)
        for row,(fixture,selected) in enumerate(group):
            entries=[('Source',ROOT/fixture['path'])]+[(rec['mode'],OUT/chosen/(rec['id']+'.png')) for rec in selected]
            for col,(label,path) in enumerate(entries):
                im=Image.open(path).convert('RGB').resize((248,248),Image.Resampling.NEAREST if col else Image.Resampling.LANCZOS)
                sheet.paste(im,(col*260+6,row*300+28));d.text((col*260+6,row*300+7),label,fill=(234,207,143),font=font)
            d.text((6,row*300+278),fixture['family'],fill=(156,187,195),font=font)
        sheet.save(OUT/('contact-'+str(start//3+1)+'.png'),optimize=True)
    print('Packaged',len(records),'actual comparisons in',OUT/'gallery.html')

if __name__=='__main__':main()
