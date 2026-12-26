"""The game's stage with the real sprites on both sides (positions as in src/pixel/layout.ts), for size estimates before an enemy exists.
player(slug, action, drawing, W) and enemy(slug, W) -> (feet x, picture W x 185); circle(...) = a player's circle at cast / hit; W 307 = a 360 px phone, 335 = 390 px."""
import json,math,os,re
from pathlib import Path
import numpy as np
from PIL import Image
G=Path(__file__).resolve().parent.parent / "game-ready"; H,FOOT=185,181
def sheet(side,slug,action,i=0):
    d=G/side/slug; m=json.loads((d/'manifest.json').read_text()); a=m['actions'][action]; cw,ch=a['cell']; im=Image.open(d/a['image']).convert('RGBA'); c=a.get('columns') or im.width//cw
    return m,a,im.crop((i%c*cw,i//c*ch,i%c*cw+cw,i//c*ch+ch))
def paste(W,im,x,y):
    o=np.zeros((H,W,4),np.uint8); s=np.array(im); Y,X=np.where(s[...,3]>0); k=(Y+y>=0)&(Y+y<H)&(X+x>=0)&(X+x<W); o[Y[k]+y,X[k]+x]=s[Y[k],X[k]]; return Image.fromarray(o),int((~k).sum())
def player_foot(slug,W): m,a,_=sheet('player',slug,'idle'); return max(round(.14*W),math.ceil(a['anchor'][0]*2)+2)
def player(slug,W,action='idle',i=0):
    fx=player_foot(slug,W); m,a,im=sheet('player',slug,action,i); im=im.resize((im.width*2,im.height*2),0); return fx,paste(W,im,round(fx-a['anchor'][0]*2),round(FOOT-a['anchor'][1]*2))[0]
def hit_frame(slug): m,a,_=sheet('player',slug,'attack'); return {e['name']:e['frame'] for e in a['events']}
def circle(slug,W,event):   # centre in stage px of the player's magic circle, or None
    m,a,_=sheet('player',slug,'attack'); 
    if not m.get('cast'): return None
    x,y=m['cast']['offsetsFromAnchor'][hit_frame(slug)[event]]; return player_foot(slug,W)+2*x,FOOT+2*y
def scale_of(rows): return min((2,2.5),key=lambda s:abs(rows*s-144))
def enemy_foot(reach,W): return min(round(.86*W),math.floor(W-reach-2))
def enemy(slug,W,action='idle',i=0):
    m,a,im=sheet('enemy',slug,action,i); s=scale_of(m['bodyHeightRows']); reach=max((b['cell'][0]-b['anchor'][0])*s for b in m['actions'].values() if b); fx=enemy_foot(reach,W)
    return fx,paste(W,im.resize((round(im.width*s),round(im.height*s)),0),round(fx-a['anchor'][0]*s),round(FOOT-a['anchor'][1]*s))[0]
on=lambda im:np.array(im)[...,3]>0
def disc(W,c,r): yy,xx=np.mgrid[0:H,0:W]; return (xx+.5-c[0])**2+(yy+.5-c[1])**2<=r*r
PLAYERS=[d.name for d in sorted((G/'player').iterdir()) if (d/'manifest.json').is_file()]; ENEMIES=[d.name for d in sorted((G/'enemy').iterdir()) if (d/'manifest.json').is_file()]
if __name__=='__main__':
    for W in (307,335):
        print(f'W {W}: per enemy (standing): left edge; px of it under each player standing / attacking (all drawings) / under the player\'s circle r 40 at cast,hit')
        for e in ENEMIES:
            _,o=enemy(e,W); a=on(o); r=[]
            for p in PLAYERS:
                n=sheet('player',p,'attack')[1]['frames']; st=int((a&on(player(p,W)[1])).sum()); at=max(int((a&on(player(p,W,'attack',i)[1])).sum()) for i in range(n)); c=[circle(p,W,ev) for ev in ('cast_start','hit')] if circle(p,W,'hit') else None
                r.append(f"{p} {st}/{at}/"+(','.join(str(int((a&disc(W,q,40)).sum())) for q in c) if c else '-'))
            print(f'  {e:19s} left {int(np.where(a.any(0))[0][0]):3d} | '+' | '.join(r))
