"""Independent, deliberately narrow parser for this application's classic ANSI.

No reuse of converter encoding logic. This accepts precisely ordinary CP437
cells and the classic 0/1/22/30..37/40..47 SGR vocabulary. Rows are implicit at
the profile width, matching the longstanding no-CR/LF output contract.
"""
import numpy as np

PALETTE = np.array([(12,12,12),(197,15,31),(19,161,14),(193,156,0),
                    (0,55,218),(136,23,152),(58,150,221),(204,204,204),
                    (118,118,118),(231,72,86),(22,198,12),(249,241,165),
                    (59,120,255),(180,0,158),(97,214,214),(242,242,242)], dtype=float)


def parse_classic(data, columns, rows):
    codes=[];foreground=[];background=[];i=0;fg=7;bg=0;bright=False
    assert data.endswith(b'\x1b[0m'), 'missing final reset'
    while i<len(data):
        if data[i]==27:
            assert data[i:i+2]==b'\x1b[', 'unsupported escape'
            end=data.find(b'm',i+2)
            assert end>=0 and end-i<32, 'unterminated/oversized SGR'
            raw=data[i+2:end]
            assert raw and all(c in b'0123456789;' for c in raw),'invalid SGR syntax'
            params=[int(x) for x in raw.split(b';')]
            for v in params:
                if v==0:fg=7;bg=0;bright=False
                elif v==1:bright=True
                elif v==22:bright=False
                elif 30<=v<=37:fg=v-30
                elif 40<=v<=47:bg=v-40
                else:raise AssertionError(f'nonclassic SGR {v}')
            i=end+1
        else:
            c=data[i]
            assert c>=32,'control byte in cell stream'
            codes.append(c);foreground.append(fg+8*bright);background.append(bg);i+=1
    assert len(codes)==columns*rows,f'{len(codes)} cells != {columns}x{rows}'
    assert max(foreground,default=0)<16 and max(background,default=0)<8
    return {'codes':np.asarray(codes,dtype=np.uint8).reshape(rows,columns),
            'fg':np.asarray(foreground,dtype=np.uint8).reshape(rows,columns),
            'bg':np.asarray(background,dtype=np.uint8).reshape(rows,columns)}


def independent_render(cells, masks, cell_width, cell_height):
    rows,cols=cells['codes'].shape
    image=np.zeros((rows*cell_height,cols*cell_width,3),dtype=np.uint8)
    for y in range(rows):
        for x in range(cols):
            m=np.asarray(masks[int(cells['codes'][y,x])],dtype=float).reshape(cell_height,cell_width)[...,None]
            f=PALETTE[cells['fg'][y,x]];b=PALETTE[cells['bg'][y,x]]
            # JavaScript Math.round is floor(x+.5) for this nonnegative domain.
            rgb=np.floor(b+(f-b)*m+.5).astype(np.uint8)
            image[y*cell_height:(y+1)*cell_height,x*cell_width:(x+1)*cell_width]=rgb
    return image
