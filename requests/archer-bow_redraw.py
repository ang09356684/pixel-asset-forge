"""Redraw the archer's bow in attack frames 0-11 (and recolour frame 12) at one length (the idle bow is 47-48 cells, the drawn one was 83).

    cd <this repository>
    $PY requests/archer-bow_redraw.py            # writes sets/archer-px/attack/clean, then import into the game

It reads the untouched frames from the commit BASE, so running it again gives the same result. Only the old bow and
string are removed and drawn again; body, hands and arrow stay. Frame 12 already holds the idle-sized bow, so only its
bow cells are recoloured; frames 13-15 are left alone. Bow and string use the idle frame's colours: check brightness
and gold share against idle (printed below) before importing.
`character.py build` would overwrite these frames with the old bow: run this again after it.
"""
import hashlib, io, json, math, subprocess
from pathlib import Path
from PIL import Image
WS = Path(__file__).resolve().parents[1]
BASE, SET = 'd2a9be0', 'sets/archer-px/attack'
out = WS / SET / 'clean'
HALF, CURL, HOOK = 27.3, 3.5, 4.5
OUT=(25,17,10,255)
# colours sampled from the idle bow (idle/clean/frame_000)
INNER=(80,49,31,255); INNER2=(69,42,28,255); OUTER=(147,91,51,255); OUTER2=(116,71,45,255)
GOLD=(207,151,76,255); GOLD_LIT=(240,188,95,255); GOLD_DIM=(161,114,57,255)
STRING=(146,118,82,255); STRING2=(161,130,92,255)

def poly(s): return [tuple(float(v) for v in p.split(',')) for p in s.split()]
def inside(pts, x, y):
    c=False
    for i in range(len(pts)):
        (x1,y1),(x2,y2)=pts[i],pts[i-1]
        if (y1>y)!=(y2>y) and x < (x2-x1)*(y-y1)/(y2-y1)+x1: c=not c
    return c
def segdist(px,py,a,b):
    ax,ay=a; bx,by=b; dx,dy=bx-ax,by-ay; L=dx*dx+dy*dy
    t=0 if L==0 else max(0,min(1,((px-ax)*dx+(py-ay)*dy)/L))
    return math.hypot(px-ax-t*dx, py-ay-t*dy)

ARM5 = "49,41 75,41 75,49 69,50 60,50 49,52"
# per frame: grip, lean of the upper limb (degrees, + forward), tip setback, nock of a drawn string (None = straight),
# erase polygon (old bow and string), kept polygon (bow arm and hand), arrow lines kept as they are
F = {
 0: dict(G=(50,70), a=68, D=11, nock=None, E="50,53 96,53 96,75 53,75 51,73 46,72 46,68 48,66 49,60 48,56", K=None),
 1: dict(G=(61,69), a=40, D=12, nock=(48,57), E="51,35 96,35 96,81 50,81 50,78 46,77 46,71 52,66 49,56 49,52",
        K="44,54 52,54 56,60 63,67 63,72 57,73 52,68 47,64", arrow=[((55,62),(64,73),1.6),((64,73),(72,82),2.6)]),
 2: dict(G=(66,61), a=21, D=13, nock=(49,51), E="46,20 96,20 96,83 52,83 48,82 47,76 47,57 52,55 51,49 48,46",
        K="45,49 52,49 58,54 69,58 69,65 63,66 58,62 51,58 46,55", arrow=[((53,52),(73,63),1.6),((73,63),(87,71),2.6)]),
 3: dict(G=(70,53), a=10, D=15, nock=(49,46), E="46,8 96,8 96,85 50,85 50,57 48,56 50,50 50,44 45,40",
        K="45,43 55,45 57,48 72,49 72,56 56,56 50,54 45,50", arrow=[((52,47),(76,53.5),1.6),((76,53.5),(94,58.5),2.6)]),
 4: dict(G=(71,46), a=2, D=16, nock=(49,42), E="46,3 96,3 96,90 51,90 50,52 50,45 46,36",
        K="43,40 53,40 57,43 74,43 74,51 57,51 50,52 43,48", arrow=[((52,42),(75,44),1.6),((75,44),(97,46),2.6)]),
 5: dict(G=(72,45), a=0, D=16, nock=(47,39), E="47,0 107,0 107,90 52,90 51,52 49,50 49,43 47,36", K=ARM5, rows=(38,40)),
 6: dict(G=(72,45), a=0, D=16, nock=(47,39), E="45,0 107,0 107,90 54,90 53,70 50,62 49,52 46,38 45,30", K="44,41 75,41 75,49 69,50 60,50 49,52 44,52", rows=(38,40)),
 7: dict(G=(71,49), a=-2, D=11, nock=None, E="50,3 96,3 96,95 52,95 51,85 50,70 49,54 50,44 50,24",
        K="45,43 53,44 56,45 73,45 73,52 60,53 55,55 50,55 45,52"),
 8: dict(G=(70,50), a=0, D=11, nock=None, E="49,5 96,5 96,95 53,95 53,76 50,72 48,56 48,44 49,40",
        K="44,44 56,45 57,47 66,47 68,45 73,46 73,54 67,55 57,57 50,57 46,53"),
 9: dict(G=(68,52), a=0, D=11, nock=None, E="49,8 96,8 96,96 53,96 53,85 48,70 47,56 50,44 48,40",
        K="44,45 55,47 57,49 65,48 71,50 71,56 56,57 48,57 44,53"),
 10: dict(G=(65,55), a=4, D=11, nock=None, E="49,12 96,12 96,98 52,98 52,96 49,92 49,70 49.8,69 49.8,60 49.8,52 48,44 49,40",
        K="43,52 52,52 60,54 68,53 68,60 56,60 48,61 43,58"),
 11: dict(G=(61,60), half=25.0, a=12, D=11, nock=None, E="48,20 96,20 96,87 47,87 46,82 49,76 49,66 48,58 49,50 48,38",
        K="44,50 50,50 58,56 64,58 66,64 58,64 50,62 44,60"),
}

def bow_layer(W,H,c):
    """The idle bow's recurve at full size: leather grip with two forward spurs, a swelling boss on each limb, a limb
    that thins in two steps down to a narrow neck where the string sits, and a tip hooking forward."""
    th=math.radians(c['a']); ax=(math.sin(th),-math.cos(th)); fw=(math.cos(th),math.sin(th)); G=c['G']
    half=c.get('half',HALF); neck=0.82
    def at(u,v): return (G[0]+u*ax[0]+v*fw[0], G[1]+u*ax[1]+v*fw[1])
    def P(u):
        t=abs(u)/half
        v=-(c['D']+CURL)*min(t,neck)**1.8/neck**1.8
        if t>neck: v+=HOOK*((t-neck)/(1-neck))**1.7
        return at(u,v)
    lay=Image.new('RGBA',(W,H))
    ends=(P(-half*neck),P(half*neck))
    string={}; shade=set()
    for (p,q) in ([(ends[0],c['nock']),(c['nock'],ends[1])] if c['nock'] else [ends]):
        n=int(max(abs(q[0]-p[0]),abs(q[1]-p[1])))+1
        for i in range(n+1):
            x=int(math.floor(p[0]+(q[0]-p[0])*i/n)); y=int(math.floor(p[1]+(q[1]-p[1])*i/n))
            string[(x,y)]=STRING if i//5%2==0 else STRING2
            steep=abs(q[1]-p[1])>=abs(q[0]-p[0])
            shade.add((x+1,y) if steep else (x,y+1))
    for (x,y) in shade:
        if 0<=x<W and 0<=y<H: lay.putpixel((x,y), OUT)
    for (x,y),col in string.items():
        if 0<=x<W and 0<=y<H: lay.putpixel((x,y), col)
    pts=[(u/10, P(u/10)) for u in range(-int(half*10), int(half*10)+1)]
    core={}
    for y in range(H):
        for x in range(W):
            cx,cy=x+.5,y+.5
            if abs(cx-G[0])>half+8 and abs(cy-G[1])>half+8: continue
            d,u,p=min((math.hypot(cx-p[0],cy-p[1]),u,p) for u,p in pts)
            t=abs(u)/half
            if t<0.17: hw=1.45
            elif t<0.76: hw=1.05
            elif t<0.90: hw=0.8
            else: hw=1.0
            if d>hw: continue
            side=(cx-p[0])*fw[0]+(cy-p[1])*fw[1]
            worn=int(abs(u)/3)%2                        # the wood changes tone every few cells, as the idle bow does
            col = (OUTER2 if worn else OUTER) if side>-0.35 else (INNER2 if worn else INNER)
            if side>0 and int(abs(u))%5==3: col = GOLD                  # the glints along the idle limb
            if side>-0.1 and int(abs(u))%10 in (4,9): col = GOLD_DIM
            if t<0.17:                                  # grip: dark wrap with the gold boss
                if side>0.3: col = GOLD_LIT if t<0.07 else GOLD
                if t>0.10: col = GOLD_LIT if side>0 else GOLD_DIM
            elif t>=0.91: col = GOLD if side>-0.3 else GOLD_DIM          # gold tips
            core[(x,y)]=col
    def dot(u,v,col):
        q=at(u,v); core[(int(math.floor(q[0])),int(math.floor(q[1])))]=col
    for sign in (1,-1):
        base=P(sign*half*0.19); v0=(base[0]-G[0])*fw[0]+(base[1]-G[1])*fw[1]
        dot(sign*half*0.19, v0+2.4, GOLD_DIM); dot(sign*half*0.19, v0+3.3, GOLD)        # spur beside the grip
        dot(sign*(half-0.3), HOOK-(c['D']+CURL)+1.2, GOLD_LIT)                           # the tip's little hook
    for (x,y),col in core.items(): lay.putpixel((x,y),col)
    for (x,y) in core:
        for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)):
            q=(x+dx,y+dy)
            if q not in core and 0<=q[0]<W and 0<=q[1]<H: lay.putpixel(q,OUT)
    for (x,y),col in string.items():
        if (x,y) not in core and 0<=x<W and 0<=y<H: lay.putpixel((x,y), col)     # the outline must not cut the string
    wood=list(core)
    ext=max(math.dist(a,b) for a in wood for b in wood)+1
    return lay, ext, core

def lum(p): return 0.299*p[0]+0.587*p[1]+0.114*p[2]
def measure(cells):
    b=[p for p in cells if lum(p)>40]
    return round(sum(map(lum,b))/len(b)), round(100*sum(1 for p in b if p[0]>160 and p[1]>105)/len(b))

def original(i):
    return Image.open(io.BytesIO(subprocess.check_output(['git','-C',str(WS),'show',f'{BASE}:{SET}/clean/frame_{i:03d}.png']))).convert('RGBA')

# frame 12: its bow is the generated art at idle size, greyer than idle; only the colours change
BOW12 = "52,31 60,31 62,46 62,56 59,63 57,66 55,68 52,71 49,76 47,79 43,80 42,77 46,75 48,70 51,66 52,63 54,60 57,56 57,49 55,44 52,38"
STRING12 = "55,35 55,44 53,48 52,58 48,58 48,52 50,44 52,37"
GOLD12 = ((31,36,GOLD), (60,62,GOLD))                    # rows of the gold tip and grip

def recolour12():
    im=original(12); new=im.copy(); bow=poly(BOW12); line=poly(STRING12); W,H=im.size
    wood={}
    for y in range(H):
        for x in range(W):
            p=im.getpixel((x,y))
            if not p[3] or lum(p)<=30: continue
            if inside(line,x+.5,y+.5) and lum(p)>60: new.putpixel((x,y), STRING if y//5%2==0 else STRING2)
            elif inside(bow,x+.5,y+.5): wood.setdefault(y,[]).append(x)
    for y,xs in wood.items():
        for x in xs:
            col = OUTER if x>=(min(xs)+max(xs))/2 else (INNER2 if y//3%2 else INNER)
            if y%4 in (1,3) and x==max(xs): col = GOLD if y%4==3 else GOLD_DIM
            for y0,y1,g in GOLD12:
                if y0<=y<=y1: col = g if x>=(min(xs)+max(xs))/2 else GOLD_DIM
            new.putpixel((x,y), col)
    new.save(f'{out}/frame_012.png')
    print(12, 'bright %d gold %d%%' % measure([new.getpixel((x,y)) for y,xs in wood.items() for x in xs]))

idle=Image.open(WS/'sets/archer-px/idle/clean/frame_000.png').convert('RGBA')
print('idle bright %d gold %d%%' % measure([idle.getpixel((x,y)) for y in range(20,46) for x in range(53 if y<29 else 50 if y<41 else 52, 59)
      if idle.getpixel((x,y))[3] and idle.getpixel((x,y))[:3] not in (STRING[:3],STRING2[:3])]))

for i in range(16):
    if i not in F: continue
    im=original(i)
    c=F[i]; W,H=im.size
    E=poly(c['E']); K=poly(c['K']) if c['K'] else None
    body=im.copy()
    for y in range(H):
        for x in range(W):
            cx,cy=x+.5,y+.5
            if not inside(E,cx,cy): continue
            if K and inside(K,cx,cy): continue
            if 'rows' in c and c['rows'][0]<=y<=c['rows'][1]: continue
            if any(segdist(cx,cy,a,b)<=r for a,b,r in c.get('arrow',[])): continue
            body.putpixel((x,y),(0,0,0,0))
    # close pin holes and give the body back its one-cell outline where the old bow covered it
    gone=[(x,y) for y in range(1,H-1) for x in range(1,W-1) if im.getpixel((x,y))[3] and not body.getpixel((x,y))[3]]
    base=body.copy()
    for x,y in gone:
        n=[base.getpixel((x+dx,y+dy)) for dx,dy in ((1,0),(-1,0),(0,1),(0,-1))]
        if sum(1 for p in n if p[3])>=3: body.putpixel((x,y),im.getpixel((x,y)))
        elif any(p[3] and 0.3*p[0]+0.59*p[1]+0.11*p[2]>45 for p in n): body.putpixel((x,y),OUT)
    lay,L,core=bow_layer(W,H,c)
    lay.alpha_composite(body)
    lay.save(f'{out}/frame_{i:03d}.png')
    print(i, 'length', round(L,1), 'bright %d gold %d%%' % measure([lay.getpixel(q) for q in core if not body.getpixel(q)[3]]))
recolour12()
sel = WS / SET / 'selection.json'
text = sel.read_text()
old = json.loads(text)['sourceHashes']
for i in [*F, 12]:
    text = text.replace(old[i], hashlib.sha256((out / f'frame_{i:03d}.png').read_bytes()).hexdigest())
sel.write_text(text)
