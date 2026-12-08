#!/usr/bin/env python3
"""Reproducible authored raster fixtures. No downloaded or generated AI imagery.

All coordinates are in a 640-square design space. The analytic gradients,
seeded texture and vector construction are useful for repeatable edge studies.
Fixture artwork is dedicated to CC0 by this project's contributors.
"""
from pathlib import Path
import hashlib
import json
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "tests/fixtures/structural"
S = 640
yy, xx = np.mgrid[:S, :S].astype(float)
rng = np.random.default_rng(437002)
manifest = []


def background(top, bottom, glow=None):
    a = np.asarray(top)[None, None, :]
    b = np.asarray(bottom)[None, None, :]
    t = np.broadcast_to((yy / (S - 1))[..., None], (S, S, 3))
    arr = a * (1 - t) + b * t
    if glow:
        x, y, radius, color, strength = glow
        g = np.exp(-((xx-x)**2+(yy-y)**2)/(2*radius**2))[..., None]*strength
        arr = arr*(1-g)+np.asarray(color)*g
    return Image.fromarray(np.uint8(np.clip(arr, 0, 255)))


def save(name, family, im, description, modes):
    path = OUT / f"{name}.png"
    im.convert("RGB").save(path, optimize=True)
    manifest.append(dict(id=name, family=family, path=str(path.relative_to(ROOT)),
                         sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
                         width=im.width, height=im.height, description=description,
                         recommended_modes=modes, license="CC0-1.0", origin="self-authored deterministic fixture"))


def bolt(d, x, y, r=5):
    d.ellipse((x-r,y-r,x+r,y+r),fill=(137,153,157),outline=(25,33,39),width=2)
    d.line((x-r+2,y,x+r-2,y),fill=(37,47,53),width=2)


def machine():
    im=background((8,17,26),(33,41,47), (320,280,250,(47,106,114),.35));d=ImageDraw.Draw(im)
    for y in range(55,600,90):d.line((0,y,640,y),fill=(46,52,58),width=2)
    d.polygon([(75,588),(570,588),(615,625),(24,625)], fill=(22,27,33))
    d.rounded_rectangle((93,73,543,566),radius=9,fill=(26,44,55),outline=(94,129,141),width=6)
    for x in [110,480]:
        d.rectangle((x,112,x+48,543), fill=(86,109,115),outline=(164,181,177),width=3)
        d.rectangle((x+10,120,x+21,533),fill=(183,198,187))
        for y in [130,520]:bolt(d,x+34,y)
    for y,h in [(83,50),(487,51)]:
        d.rectangle((116,y,520,y+h),fill=(73,90,97),outline=(165,186,182),width=3)
        for x in [136,230,410,501]:bolt(d,x,y+h//2)
    d.rectangle((282,132,358,245), fill=(129,153,151),outline=(204,222,203),width=3)
    d.rectangle((301,138,314,243),fill=(226,238,212))
    d.polygon([(198,246),(443,246),(418,291),(221,291)],fill=(178,120,37),outline=(250,191,69))
    d.rectangle((225,294,413,323),fill=(67,82,90),outline=(161,185,190),width=4)
    d.ellipse((217,324,425,461),fill=(17,24,31),outline=(116,152,160),width=9)
    d.ellipse((246,342,396,442),fill=(48,68,79),outline=(202,195,128),width=4)
    for a in np.linspace(0,math.tau,8,endpoint=False):
        x=321+72*math.cos(a);y=392+43*math.sin(a);bolt(d,x,y,6)
    d.rectangle((264,372,377,414),fill=(116,62,30),outline=(236,160,62),width=4)
    d.rounded_rectangle((25,191,95,390),radius=8,fill=(22,29,36),outline=(77,102,117),width=4)
    for y,c in [(221,(35,199,164)),(264,(245,149,42)),(309,(172,53,54))]:
        d.ellipse((44,y-10,67,y+12),fill=c,outline=(182,204,188),width=2)
    d.line([(552,145),(584,145),(584,442),(545,442)], fill=(35,165,172),width=12)
    d.line([(554,145),(584,145),(584,442),(545,442)], fill=(152,233,208),width=3)
    save("01-press", "industrial machinery",im,"Hydraulic press: metal columns, cylinder, workpiece, fasteners and continuous coolant pipe.",["mechanical-ink","structural"])


def panel():
    im=background((9,12,20),(18,33,40));d=ImageDraw.Draw(im)
    for x,y,w,h in [(28,30,276,193),(322,30,288,193),(28,240,185,224),(231,240,379,224),(28,481,582,130)]:
        d.rounded_rectangle((x,y,x+w,y+h),radius=8,fill=(32,42,52),outline=(101,125,134),width=3)
        for bx,by in [(x+10,y+10),(x+w-10,y+10),(x+10,y+h-10),(x+w-10,y+h-10)]:bolt(d,bx,by,4)
    for cx in [104,226]:
        d.ellipse((cx-48,60,cx+48,156),fill=(15,22,28),outline=(159,176,175),width=5)
        for a in np.linspace(math.pi*1.1,math.tau*1.1,11):
            d.line((cx+35*math.cos(a),108+35*math.sin(a),cx+41*math.cos(a),108+41*math.sin(a)),fill=(209,213,185),width=2)
        d.line((cx,108,cx+27,83),fill=(234,157,52),width=3)
        d.rectangle((cx-33,181,cx+33,194),fill=(69,97,104))
    d.rectangle((346,55,587,185),fill=(6,33,36),outline=(37,116,114),width=3)
    for y in range(68,184,23):d.line((353,y,580,y),fill=(12,68,65))
    pts=[(x,120+35*math.sin(x*.048)+14*math.sin(x*.132)) for x in range(355,580)]
    d.line(pts,fill=(89,231,171),width=3)
    for i in range(4):
        x=53+i*39;d.rectangle((x,274,x+17,410),fill=(9,16,23),outline=(77,97,108),width=2)
        y=306+(i*23)%70;d.rectangle((x-5,y,x+23,y+16),fill=(155,172,163),outline=(217,224,200))
    for row in range(4):
        for col in range(7):
            x=257+col*48;y=277+row*47;c=(34,131,119) if (col+row)%4 else (205,105,33)
            d.rounded_rectangle((x,y,x+30,y+21),radius=3,fill=c,outline=(142,174,153),width=2)
    for i in range(9):
        x=53+i*61
        d.ellipse((x,504,x+25,529),fill=(10,18,25),outline=(157,175,167),width=3)
        pts=[(x+12,516),(x+12,559+(i%3)*11),(570-i*49,559+(i%3)*11),(570-i*49,591)]
        d.line(pts,fill=[(159,87,41),(34,146,160),(165,151,71)][i%3],width=4)
    save("02-panel","dense mechanical panels",im,"Instrument panel with gauges, oscilloscope trace, sliders, indicators and routed cables.",["mechanical-ink","bbs-illustration"])


def architecture():
    im=background((25,41,57),(178,139,91), (350,210,240,(211,204,163),.5));d=ImageDraw.Draw(im)
    for i in range(5):
        x0=33+i*38;y0=68+i*43;x1=607-i*38;y1=618
        col=(83+i*9,83+i*6,77+i*3)
        d.rectangle((x0,y0+140,x1,y1),fill=col,outline=(34,40,44),width=4)
        d.pieslice((x0,y0-8,x1,y0+2*(x1-x0)//2),180,360,fill=col,outline=(34,40,44),width=4)
        ix0=x0+25;ix1=x1-25;iy0=y0+30
        d.rectangle((ix0,iy0+(ix1-ix0)//2,ix1,618),fill=(22,34,40))
        d.pieslice((ix0,iy0,ix1,iy0+ix1-ix0),180,360,fill=(22,34,40))
        d.arc((ix0,iy0,ix1,iy0+ix1-ix0),180,360,fill=(192-i*10,173-i*9,128-i*6),width=4)
    d.polygon([(236,478),(404,478),(554,640),(78,640)],fill=(111,103,84))
    for y in [500,531,571,620]:d.line((70,y,570,y),fill=(49,57,56),width=3)
    for x in [110,220,420,530]:d.line((320,465,x,640),fill=(55,58,55),width=2)
    d.rectangle((294,371,346,473),fill=(183,205,157))
    d.arc((294,345,346,397),180,360,fill=(209,222,178),width=6)
    save("03-arcade","architecture",im,"Nested masonry arches and convergent floor joints, designed to expose broken cell-boundary lines.",["architecture","mechanical-ink"])


def urban():
    im=background((16,25,53),(132,100,107),(470,180,180,(249,173,108),.5));d=ImageDraw.Draw(im)
    d.ellipse((440,75,534,169),fill=(226,202,152))
    for layer in range(3):
        for i in range(13):
            x=i*56-18+(layer%2)*20;h=int(rng.integers(70,240))+layer*24;y=480-layer*8-h
            col=[(57,61,85),(34,44,67),(17,31,48)][layer]
            d.rectangle((x,y,x+int(rng.integers(36,61)),517+layer*25),fill=col)
            if layer==2:
                for wy in range(y+14,514,22):
                    for wx in range(x+9,x+40,14):
                        if rng.random()>.35:d.rectangle((wx,wy,wx+4,wy+7),fill=(166,144,99))
    d.polygon([(271,460),(369,460),(579,640),(60,640)],fill=(44,52,64))
    for y in [490,534,600]:
        q=(y-450)/180;d.line((320,y,320,y+max(6,int(15*q))),fill=(210,174,108),width=max(2,int(7*q)))
    for x in [90,551]:
        d.line((x,564,x,309),fill=(16,26,40),width=7);d.arc((x-19,292,x+49,331),180,360,fill=(16,26,40),width=6)
        d.ellipse((x+30,315,x+47,329),fill=(245,205,112))
    save("04-city","urban landscapes",im,"Layered city skyline, repeated windows, lamp curves and perspective street.",["bbs-illustration","architecture"])


def landscape():
    im=background((28,55,88),(170,181,148),(150,130,180,(227,200,133),.65));d=ImageDraw.Draw(im)
    d.ellipse((100,90,188,178),fill=(233,221,165))
    for points,c in [([(0,347),(88,209),(160,289),(261,147),(398,330),(506,194),(640,325),(640,640),(0,640)],(83,111,117)),
                     ([(0,428),(140,315),(231,386),(363,230),(500,391),(640,287),(640,640),(0,640)],(43,84,91)),
                     ([(0,488),(158,404),(276,451),(409,371),(640,435),(640,640),(0,640)],(24,62,65))]:d.polygon(points,fill=c)
    d.polygon([(261,147),(215,210),(250,196),(265,221),(286,207)],fill=(196,211,186))
    d.polygon([(363,230),(330,271),(354,266),(370,278),(389,274)],fill=(161,191,170))
    d.polygon([(340,425),(365,434),(301,469),(283,496),(400,534),(478,640),(195,640),(275,550),(224,500),(262,463)],fill=(88,164,166))
    d.line([(350,435),(275,484),(262,505),(336,539),(380,587)],fill=(183,205,161),width=5)
    for x in [32,73,560,599]:
        base=598-int(20*math.sin(x));h=180+(x%37)
        d.rectangle((x-4,base-h,x+4,base),fill=(12,33,36))
        for k in range(4):
            y=base-h+k*37;w=17+k*11;d.polygon([(x,y),(x-w,y+70),(x+w,y+70)],fill=(16,48+k*3,47))
    save("05-valley","natural landscapes",im,"Atmospheric mountain layers, snow, winding river and foreground conifers.",["restrained-photo","bbs-illustration"])


def botanical():
    im=background((9,21,30),(18,47,45),(320,270,230,(52,106,84),.32));d=ImageDraw.Draw(im)
    for branch in range(5):
        angle=-2.5+branch*.44;length=290+45*math.sin(branch*2)
        sx,sy=320,578;ex=sx+length*math.cos(angle);ey=sy+length*math.sin(angle)
        d.line((sx,sy,ex,ey),fill=(154,173,99),width=3)
        for i in range(3,15):
            t=i/16;cx=sx+(ex-sx)*t;cy=sy+(ey-sy)*t;leaf=47*(1-t)+8
            for side in [-1,1]:
                a=angle+side*1.0;tx=cx+leaf*math.cos(a);ty=cy+leaf*math.sin(a)
                nx=math.cos(a+math.pi/2)*leaf*.18;ny=math.sin(a+math.pi/2)*leaf*.18
                poly=[(cx,cy),((cx+tx)/2+nx,(cy+ty)/2+ny),(tx,ty),((cx+tx)/2-nx,(cy+ty)/2-ny)]
                d.polygon(poly,fill=(47+branch*9,118+int(t*39),77+branch*6))
                d.line((cx,cy,tx,ty),fill=(145,177,104),width=1)
    for cx,cy in [(455,177),(157,147)]:
        d.line((cx,cy,320,578),fill=(68,119,76),width=3)
        for a in np.linspace(0,math.tau,9,endpoint=False):
            px=cx+29*math.cos(a);py=cy+29*math.sin(a)
            d.ellipse((px-18,py-26,px+18,py+26),fill=(194,129,101),outline=(232,181,131),width=2)
        d.ellipse((cx-16,cy-16,cx+16,cy+16),fill=(225,186,76),outline=(85,57,35),width=3)
    save("06-fern","botanical forms",im,"Five curved fern fronds with paired leaflets and two seed flowers.",["organic","mechanical-ink"])


def portrait():
    im=background((18,25,43),(69,47,57),(410,270,280,(155,105,92),.38));d=ImageDraw.Draw(im)
    d.polygon([(130,640),(161,505),(265,465),(271,401),(370,400),(381,464),(484,502),(528,640)],fill=(26,43,59))
    d.polygon([(271,401),(370,400),(381,464),(325,518),(265,465)],fill=(151,102,78))
    d.ellipse((189,96,447,438),fill=(61,41,37))
    mask=Image.new('L',(S,S));md=ImageDraw.Draw(mask)
    md.polygon([(214,216),(238,149),(313,127),(397,169),(417,244),(402,352),(360,421),(314,444),(260,414),(224,345)],fill=255)
    skin=background((174,119,88),(123,80,68))
    arr=np.array(skin).astype(float);light=np.exp(-((xx-281)**2/120**2+(yy-244)**2/230**2))
    arr+=light[...,None]*np.array([61,46,26]);skin=Image.fromarray(np.uint8(np.clip(arr,0,255)))
    im.paste(skin,(0,0),mask);d=ImageDraw.Draw(im)
    d.polygon([(202,246),(192,155),(237,98),(327,75),(407,111),(450,201),(414,272),(388,175),(337,151),(276,183),(232,175)],fill=(32,32,36))
    for x in range(215,397,22):d.arc((x-46,102,x+79,288),202,282,fill=(67,57,53),width=3)
    d.line([(239,251),(264,240),(288,244)],fill=(63,43,37),width=6)
    d.line([(340,243),(367,239),(389,249)],fill=(60,43,39),width=6)
    for x,y in [(266,263),(362,262)]:
        d.ellipse((x-20,y-6,x+20,y+7),fill=(183,165,132));d.ellipse((x-5,y-7,x+6,y+7),fill=(30,50,51));d.ellipse((x-1,y-5,x+3,y-1),fill=(226,215,170))
    d.line([(318,264),(305,320),(324,327),(339,319)],fill=(113,70,55),width=4)
    d.arc((278,336,358,379),8,168,fill=(105,57,52),width=5)
    d.line([(293,356),(319,351),(346,356)],fill=(85,48,47),width=3)
    d.line([(275,393),(317,408),(355,389)],fill=(178,117,89),width=4)
    d.polygon([(169,512),(266,466),(318,519),(246,575)],fill=(53,77,88))
    d.polygon([(381,464),(479,511),(395,575),(326,518)],fill=(40,63,76))
    save("07-portrait","portraits",im,"Analytically shaded authored portrait with eyes, lips, hair and asymmetric face light; not a photograph.",["restrained-photo","bbs-illustration"])


def silhouette():
    im=background((31,25,57),(211,116,76),(385,245,180,(247,192,111),.7));d=ImageDraw.Draw(im)
    d.ellipse((283,131,487,335),fill=(243,193,113))
    d.polygon([(0,494),(109,472),(190,497),(307,459),(402,489),(512,447),(640,481),(640,640),(0,640)],fill=(17,26,37))
    for x,y in [(78,460),(583,455)]:
        d.polygon([(x-13,y+50),(x-3,200),(x+13,223),(x+11,y+50)],fill=(16,24,35))
        d.line([(x+4,280),(x-48,245),(x-79,165)],fill=(16,24,35),width=13)
        d.line([(x+4,333),(x+52,280),(x+72,204)],fill=(16,24,35),width=12)
        d.line([(x-52,235),(x-26,170)],fill=(16,24,35),width=8)
    d.ellipse((290,335,325,374),fill=(13,21,32));d.polygon([(294,367),(321,365),(341,428),(322,454),(286,442)],fill=(13,21,32))
    d.line([(301,438),(284,493)],fill=(13,21,32),width=14);d.line([(323,439),(345,489)],fill=(13,21,32),width=14)
    d.line([(296,381),(271,419),(248,410)],fill=(13,21,32),width=10);d.line([(321,383),(347,408),(363,385)],fill=(13,21,32),width=10)
    for x,y in [(180,181),(200,157),(226,183)]:d.line([(x-8,y+4),(x,y),(x+9,y+4)],fill=(36,36,48),width=3)
    save("08-silhouette","high-contrast silhouettes",im,"Backlit walker, sparse bare trees, negative-space sky and small bird accents.",["silhouette","structural"])


def geometry():
    im=background((11,21,33),(15,29,39));d=ImageDraw.Draw(im)
    for x in range(32,640,32):d.line((x,24,x,617),fill=(20,42,52))
    for y in range(32,640,32):d.line((24,y,617,y),fill=(20,42,52))
    for i in range(6):
        m=41+i*22;d.rectangle((m,m,640-m,640-m),outline=(64+i*17,151+i*10,162+i*8),width=2 if i%2 else 4)
    d.line([(93,95),(547,545)],fill=(245,177,72),width=5);d.line([(549,95),(95,547)],fill=(224,122,93),width=3)
    d.ellipse((208,208,432,432),fill=(13,25,37),outline=(225,213,152),width=4)
    for a in np.linspace(0,math.tau,12,endpoint=False):
        d.line((320,320,320+107*math.cos(a),320+107*math.sin(a)),fill=(92,178,177),width=2)
    d.ellipse((298,298,342,342),fill=(213,157,64))
    save("09-geometry","fine geometric structures",im,"Concentric rectangles, thin diagonals and twelve radial spokes with exact intersections.",["architecture","geometric"])


def abstract():
    im=background((20,22,44),(44,33,53));d=ImageDraw.Draw(im)
    colors=[(204,135,83),(59,139,146),(137,153,106),(176,80,105),(88,108,166)]
    for i in range(8):
        x=57+(i*89)%535;y=50+(i*143)%514;r=30+(i*17)%71
        d.ellipse((x-r,y-r,x+r,y+r),fill=colors[i%5],outline=(221,202,157),width=3)
    for i in range(15):
        pts=[(x,318+135*math.sin(x*.008+i*.22)+i*10-70) for x in range(24,617)]
        d.line(pts,fill=(60+i*8,112+i*5,132+i*2),width=3)
    d.polygon([(90,503),(239,357),(305,576)],fill=(211,167,91),outline=(241,218,159),width=4)
    d.polygon([(414,91),(550,234),(390,273)],fill=(63,72,121),outline=(166,176,186),width=4)
    save("10-abstract","abstract and procedural imagery",im,"Overlapping disks, triangles and a coherent family of sinusoidal line fields.",["geometric","bbs-illustration"])


def organic():
    im=background((14,26,35),(31,62,61),(316,355,220,(75,122,104),.28));d=ImageDraw.Draw(im)
    for cx,cy,scale in [(195,404,1.2),(441,331,.92),(346,504,.55)]:
        d.polygon([(cx-15*scale,cy),(cx+16*scale,cy),(cx+29*scale,cy+142*scale),(cx-23*scale,cy+146*scale)],fill=(164,162,116))
        box=(cx-101*scale,cy-112*scale,cx+101*scale,cy+36*scale)
        d.pieslice(box,180,360,fill=(163,83,66),outline=(222,147,100),width=4)
        d.ellipse((cx-101*scale,cy-53*scale,cx+101*scale,cy+36*scale),fill=(190,142,94),outline=(226,184,127),width=3)
        for a in np.linspace(math.pi*.05,math.pi*.95,13):
            d.line((cx,cy+20*scale,cx+92*scale*math.cos(a),cy-10*scale-25*scale*math.sin(a)),fill=(95,76,63),width=2)
        for k in range(12):
            a=k*2.399;r=math.sqrt(k/12)*75*scale;x=cx+r*math.cos(a);y=cy-50*scale+r*.38*math.sin(a)
            d.ellipse((x-4*scale,y-3*scale,x+4*scale,y+3*scale),fill=(233,191,134))
    for i in range(34):
        x=i*19;y=590+int(23*math.sin(i));d.line([(x,640),(x+7,y),(x-9,y-25)],fill=(61,106+i%4*9,73),width=2)
    save("11-microforest","organic structures",im,"Mushroom gills, organic caps, restrained stipple and thin foreground grasses.",["organic","restrained-photo"])


def noisy_regions():
    arr=np.zeros((S,S,3),float)
    for row in range(4):
        for col in range(4):
            c=np.array([(31,87,107),(166,119,70),(50,118,90),(125,67,104)][(row+col)%4])
            arr[row*160:(row+1)*160,col*160:(col+1)*160]=c
    noise=rng.normal(0,8,(S,S,1));arr+=noise
    im=Image.fromarray(np.uint8(np.clip(arr,0,255)));d=ImageDraw.Draw(im)
    d.ellipse((124,124,516,516),fill=(27,35,49),outline=(210,189,127),width=5)
    for i in range(9):
        y=212+i*28;d.line((180,y,460,y),fill=(71+i*9,144+i*5,149+i*3),width=2)
    d.line((320,167,320,476),fill=(223,163,87),width=4)
    save("12-texture-regions","spatial-frequency separation",im,"Four-color regions with reproducible grain surrounding salient circle and crossbar details.",["structural","geometric"])


def existing_sources():
    # Keep inherited artwork separate from the CC0 procedural illustrations.
    path=ROOT/'assets/panel_box_cyberpunk_machinery_6LKC6GX0.png'
    with Image.open(path) as im:
        manifest.append(dict(id='13-bundled-machinery',family='pictorial machinery',path=str(path.relative_to(ROOT)),sha256=hashlib.sha256(path.read_bytes()).hexdigest(),width=im.width,height=im.height,
            description='Unchanged machinery image already distributed with PNG2ANSI: dense lighting, cables, housings and metallic texture.',recommended_modes=['mechanical-ink','restrained-photo'],
            license='Existing repository asset; no new license is assigned by this generator.',origin='PNG2ANSI bundled sample at baseline 67ae97295ab9a9ab32fdee5410c2371e4b21ce87'))
    source=ROOT/'assets/qualification/grace_hopper.jpg'
    with Image.open(source) as im:
        portrait=ImageOps.pad(im.convert('RGB'),(S,S),method=Image.Resampling.LANCZOS,color=(12,12,12))
    path=OUT/'14-hopper-photo.png';portrait.save(path,optimize=True)
    manifest.append(dict(id='14-hopper-photo',family='photographic portrait',path=str(path.relative_to(ROOT)),sha256=hashlib.sha256(path.read_bytes()).hexdigest(),width=S,height=S,
        description='Grace Hopper, official U.S. Navy portrait by James S. Davis, 20 January 1984. Matplotlib sample-data copy, resized proportionally and letterboxed; photograph, not procedural illustration.',
        recommended_modes=['restrained-photo','bbs-illustration'],license='Public domain, official U.S. Navy photograph; see assets/qualification/SOURCES.md.',origin='Matplotlib sample_data/grace_hopper.jpg',
        sourceSHA256=hashlib.sha256(source.read_bytes()).hexdigest(),sourceURL='https://commons.wikimedia.org/wiki/File:Grace_Hopper.jpg'))


def main():
    OUT.mkdir(parents=True,exist_ok=True)
    for fn in [machine,panel,architecture,urban,landscape,botanical,portrait,silhouette,geometry,abstract,organic,noisy_regions]:fn()
    existing_sources()
    (OUT/"manifest.json").write_text(json.dumps(dict(version=1,seed=437002,fixtures=manifest),indent=2)+"\n")
    (OUT/"LICENSE.txt").write_text("Images 01 through 12: self-authored procedural illustrations, CC0 1.0 Universal (public-domain dedication).\nGenerator code: repository MIT license.\n13: existing PNG2ANSI bundled sample, referenced unchanged; not relicensed here.\n14: public-domain official U.S. Navy portrait of Grace Hopper by James S. Davis, resized/letterboxed from the Matplotlib sample-data copy. See assets/qualification/SOURCES.md for provenance.\n")
    print(f"Wrote {len(manifest)} deterministic fixtures to {OUT}")


if __name__=="__main__":main()
