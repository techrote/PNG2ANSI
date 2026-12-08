#!/usr/bin/env python3
"""Compare each current legacy ANSI/preview with a real original-core run."""
from pathlib import Path
import argparse
import json
import numpy as np
from PIL import Image

def main():
    p=argparse.ArgumentParser();p.add_argument('baseline',type=Path);p.add_argument('candidate',type=Path);args=p.parse_args()
    old=json.loads((args.baseline/'report.json').read_text());new=json.loads((args.candidate/'report.json').read_text())
    assert old['browserVersion']==new['browserVersion'],'browser versions differ'
    by_id={r['id']:r for r in new['records']};checks=[]
    for a in old['records']:
        b=by_id[a['id']];assert a['sourceSHA256']==b['sourceSHA256']
        assert a['ansiSHA256']==b['ansiSHA256'],'legacy ANSI changed: '+a['id']
        assert np.array_equal(np.asarray(Image.open(args.baseline/(a['id']+'.png'))),np.asarray(Image.open(args.candidate/(a['id']+'.png')))),'legacy preview changed: '+a['id']
        assert json.loads((args.baseline/(a['id']+'.json')).read_text())==json.loads((args.candidate/(a['id']+'.json')).read_text()),'legacy profile changed'
        checks.append(dict(id=a['id'],ansiIdentity=True,previewPixelsIdentical=True,profileIdentical=True))
    report=dict(browser=old['browser'],browserVersion=old['browserVersion'],baselineArtifactSHA256=old['htmlSHA256'],candidateArtifactSHA256=new['htmlSHA256'],checks=checks,passed=True)
    (args.candidate/'legacy-identity.json').write_text(json.dumps(report,indent=2)+'\n')
    print('PASS',len(checks),'matched legacy ANSI/profile/pixel identities in',old['browser'],old['browserVersion'])

if __name__=='__main__':main()
