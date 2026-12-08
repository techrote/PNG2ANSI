#!/usr/bin/env python3
"""Compare each current legacy ANSI/preview with a real original-core run."""
from pathlib import Path
import argparse
import hashlib
import json
import numpy as np
from PIL import Image
from ansi_format import parse_classic, independent_render
from analyze_artwork import coverage_metrics

def main():
    p=argparse.ArgumentParser();p.add_argument('baseline',type=Path);p.add_argument('candidate',type=Path);args=p.parse_args()
    old=json.loads((args.baseline/'report.json').read_text());new=json.loads((args.candidate/'report.json').read_text())
    assert old['browserVersion']==new['browserVersion'],'browser versions differ'
    by_id={r['id']:r for r in new['records']};checks=[]
    assert {r['id'] for r in old['records']}=={r['id'] for r in new['records'] if r['mode'].startswith('legacy-')},'baseline/current legacy case sets differ'
    for a in old['records']:
        b=by_id[a['id']];assert a['sourceSHA256']==b['sourceSHA256']
        raw=(args.baseline/(a['id']+'.ans')).read_bytes();current=(args.candidate/(a['id']+'.ans')).read_bytes()
        assert hashlib.sha256(raw).hexdigest()==a['ansiSHA256'] and hashlib.sha256(current).hexdigest()==b['ansiSHA256'],'stored ANSI hash mismatch'
        assert raw==current,'legacy ANSI changed: '+a['id']
        original_pixels=np.asarray(Image.open(args.baseline/(a['id']+'.png')).convert('RGB'))
        assert np.array_equal(original_pixels,np.asarray(Image.open(args.candidate/(a['id']+'.png')).convert('RGB'))),'legacy preview changed: '+a['id']
        config=json.loads((args.baseline/(a['id']+'.json')).read_text());c=config['canvas']
        assert config==json.loads((args.candidate/(a['id']+'.json')).read_text()),'legacy profile changed'
        cells=parse_classic(raw,c['columns'],c['rows']);coverage=None;agreement=None
        if b.get('maskBank'):
            with np.load(args.candidate/b['maskBank'],allow_pickle=False) as bank:
                assert int(bank['cell_width'])==c['cell_width'] and int(bank['cell_height'])==c['cell_height'] and float(bank['font_size'])==c['font_size'],'mask geometry mismatch'
                masks={int(code):mask for code,mask in zip(bank['codes'],bank['masks'])}
                assert np.array_equal(independent_render(cells,masks,c['cell_width'],c['cell_height']),original_pixels),'baseline independent rendering disagrees'
                coverage=coverage_metrics(cells,masks);agreement=True
        checks.append(dict(id=a['id'],ansiIdentity=True,previewPixelsIdentical=True,profileIdentical=True,formatValid=True,baselinePreviewExportAgreement=agreement,baselineCoverageMetrics=coverage))
    report=dict(browser=old['browser'],browserVersion=old['browserVersion'],baselineArtifactSHA256=old['htmlSHA256'],candidateArtifactSHA256=new['htmlSHA256'],checks=checks,passed=True)
    (args.candidate/'legacy-identity.json').write_text(json.dumps(report,indent=2)+'\n')
    print('PASS',len(checks),'matched legacy ANSI/profile/pixel identities in',old['browser'],old['browserVersion'])

if __name__=='__main__':main()
