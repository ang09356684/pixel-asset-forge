"""goblin_2 and skeleton_soldier_1: stand-in poses put together from the old sprites at 72 rows, for size estimates before any request. Never a master.
poses(slug, blade) -> {pose: (picture in cells, anchor midway between the feet, blade tip)}; blade = guard to tip in cells
usage: level2-standin.py  -> review/<slug>/stage0-standin.png + stage0-standin.json"""
import json,math,sys
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
import scipy.ndimage as nd
F=Path(__file__).resolve().parent.parent; sys.path.append(str(F/'tools')); from old_art import OLD_ART; D=OLD_ART/'enemy'; ROWS=72; W0,H0,OX,OY=420,330,190,110
def old(slug,f):
    a=np.array(Image.open(D/slug/f).convert('RGBA')).astype(int); a[a[...,3]<200]=0
    for _ in range(2):                             # the pale fringe of the old cut-out
        on=a[...,3]>0; edge=on&~nd.binary_erosion(on); a[edge&(a[...,:3].min(-1)>95)]=0
    lab,n=nd.label(a[...,3]>0); big=np.argmax(nd.sum(a[...,3]>0,lab,range(1,n+1)))+1; a[lab!=big]=0
    hl,hn=nd.label(a[...,3]==0); size=nd.sum(a[...,3]==0,hl,range(hn+1)); small=(hl>0)&(size[hl]<60)
    iy,ix=nd.distance_transform_edt(a[...,3]==0,return_distances=False,return_indices=True); a[small]=a[iy[small],ix[small]]
    a[...,3]=255*(a[...,3]>0); return Image.fromarray(a.astype(np.uint8))
def cut(im,poly):
    m=Image.new('L',im.size,0); ImageDraw.Draw(m).polygon(poly,fill=255); a=np.array(im); k=np.array(m)>0; p,r=a.copy(),a.copy(); p[~k]=0; r[k]=0; return Image.fromarray(p),Image.fromarray(r)
def st(im): o=Image.new('RGBA',(W0,H0)); o.alpha_composite(im,(OX,OY)); return o
P=lambda x,y:(x+OX,y+OY)
def turn(im,pivot,deg,to): return im.rotate(deg,Image.NEAREST,center=pivot,translate=(to[0]-pivot[0],to[1]-pivot[1]))     # deg > 0 = anticlockwise on screen
def spin(v,deg): r=math.radians(deg); return v[0]*math.cos(r)+v[1]*math.sin(r),-v[0]*math.sin(r)+v[1]*math.cos(r)
def comp(*L): o=Image.new('RGBA',(W0,H0)); [o.alpha_composite(l) for l in L]; return o
def lean(im,px,foot,h):                            # the upper body goes px to the left, the feet stay
    a=np.array(im); o=np.zeros_like(a)
    for y in range(H0): o[y]=np.roll(a[y],-round(px*float(np.clip((OY+foot-h*.35-y)/(h*.4),0,1.1))),0)
    return Image.fromarray(o)
# measured on the old pictures (px of each file): polygons of the parts, joints, the blade's grip -> tip
S={'goblin_2':dict(rest='idle/frame_01.png',up='attack/frame_01.png',foot=(142,160),mid=(82,80),h=142,
      restblade=[(0,55),(38,78),(50,84),(48,112),(38,112),(0,90)],restgrip=(47,98),
      blade=[(15,0),(80,0),(72,14),(52,30),(44,48),(30,48),(20,42)],grip=(29,47),tip=(66,3),guard=8,
      fore=[(8,40),(30,46),(40,50),(38,62),(33,78),(8,78)],elbow=(35,70),fist=(23,53),skin=((38,44,14),(104,124,30)),upper=[(33,58),(50,58),(50,82),(33,82)],sho=(56,74)),
   'skeleton_soldier_1':dict(rest='idle/frame_01.png',up='attack/frame_01.png',foot=(162,189),mid=(74,78),h=140,
      restblade=[(0,105),(41,104),(41,130),(0,130)],restgrip=(41,117),
      blade=[(5,0),(45,0),(40,56),(38,70),(24,70),(22,67),(5,66)],grip=(21,70),tip=(37,2),guard=6,
      fore=[(12,72),(22,70),(26,72),(34,78),(38,88),(34,100),(8,92)],elbow=(34,92),fist=(18,74),skin=((44,34,22),(176,150,98)),upper=[(33,80),(46,86),(50,104),(33,100)],sho=(48,96))}
def small(im,anchor,K,tip):
    s=np.array(im.resize((round(W0*K),round(H0*K)),Image.BOX)); s[...,3]=255*(s[...,3]>127); s[s[...,3]==0]=0; g=int(round(anchor[1]*K)); s[g:]=0; lab,n=nd.label(s[...,3]>0,np.ones((3,3))); z=nd.sum(s[...,3]>0,lab,range(n+1)); s[z[lab]<12]=0      # loose bits of the old cut-out
    p=Image.fromarray(s); b=p.getbbox(); return p.crop(b),(anchor[0]*K-b[0],g-b[1]),(tip[0]*K-b[0],tip[1]*K-b[1])
def poses(slug,blade):
    q=S[slug]; K=ROWS/q['h']; f1,up=old(slug,q['rest']),old(slug,q['up']); A1,A2=P(q['mid'][0],q['foot'][0]),P(q['mid'][1],q['foot'][1])
    bl,r=cut(up,q['blade']); fo,r=cut(r,q['fore']); ua,body=cut(r,q['upper']); bl,fo,ua,body=map(st,(bl,fo,ua,body)); grip,el,fist=P(*q['grip']),P(*q['elbow']),P(*q['fist'])
    v=(q['tip'][0]-q['grip'][0],q['tip'][1]-q['grip'][1]); L=math.hypot(*v); want=blade/K+q['guard']; ang=math.degrees(math.atan2(-v[1],v[0]))       # blade direction on the picture
    b=np.array(bl); c=Image.fromarray(b).rotate(90-ang,Image.NEAREST,center=grip); k=want/L       # upright, then its length set (the width stays)
    top=c.crop((0,0,W0,round(grip[1]))); h=round(grip[1]*k); t=top.resize((W0,h),Image.NEAREST); u=Image.new('RGBA',(W0,H0)); u.paste(t,(0,round(grip[1])-h)) if h<=grip[1] else u.paste(t.crop((0,h-round(grip[1]),W0,h)),(0,0))
    def sword(at,deg): d=math.radians(deg); return turn(u,grip,deg-90,at),(at[0]+math.cos(d)*want,at[1]-math.sin(d)*want)       # deg = where the blade points (90 up, 180 left)
    def arms(fd,el2,bdeg,first=None):              # the forearm turned by fd about the elbow (now at el2), the blade pointing at bdeg
        f=turn(fo,el,fd,el2); w=spin((grip[0]-el[0],grip[1]-el[1]),fd); g=(el2[0]+w[0],el2[1]+w[1]); s,t=sword((round(g[0]),round(g[1])),bdeg); return f,s,t
    def link(a,b):                                 # the piece of arm the old picture hides behind the head
        o=Image.new('RGBA',(W0,H0)); d=ImageDraw.Draw(o); w=13 if slug=='goblin_2' else 9; d.line([a,b],fill=q['skin'][0]+(255,),width=w); d.line([a,b],fill=q['skin'][1]+(255,),width=w-5); return o
    out={}; hold,rest=cut(f1,q['restblade']); g=P(*q['restgrip'])
    if slug=='goblin_2': out['stand']=(st(f1),A1,P(3,64))
    else: s,t=sword(g,181); out['stand']=(comp(s,st(rest)),A1,t)
    # up in front of the face; raised and tilted back; level at shoulder height; down in front
    f,s,t=arms(-25,el,95 if slug!='goblin_2' else ang+18); out['raise']=(comp(ua,s,f,body),A2,t)
    f,s,t=arms(-32,el,52 if slug!='goblin_2' else 34); out['windup']=(comp(ua,s,f,body),A2,t)
    sh=P(*q['sho']); gob=slug=='goblin_2'; lb=lean(comp(ua,body),6,q['foot'][1],q['h']); e2=(el[0]+(1 if gob else -7),el[1]+3); f,s,t=arms(62 if gob else 44,e2,190 if gob else 184); out['strike']=(comp(link(e2,(sh[0]-6,sh[1])),s,f,lb),A2,t)
    e3=(el[0]+(9 if gob else 6),el[1]+(26 if gob else 34)); f,s,t=arms(95 if gob else 78,e3,216 if gob else 220); out['follow']=(comp(link(e3,(sh[0]-6,sh[1])),s,f,lean(comp(ua,body),6,q['foot'][1],q['h'])),A2,t)
    return {n:small(*v[:2],K,v[2]) for n,v in out.items()}
BLADE={'goblin_2':27,'skeleton_soldier_1':20}
if __name__=='__main__':
    for slug,b in BLADE.items():
        R=poses(slug,b); J={}
        for n,(im,a,t) in R.items(): J[n]={'cell':list(im.size),'anchor':[round(a[0],1),a[1]],'left':round(a[0],1),'right':round(im.width-a[0],1),'high':a[1],'tip':[round(v,1) for v in t]}; print(slug,n,J[n])
        (F/f'review/{slug}/stage0-standin.json').write_text(json.dumps(J,indent=1)); Z=5; o=Image.new('RGBA',(sum(i.width*Z+20 for i,_,_ in R.values()),max(i.height for i,_,_ in R.values())*Z+24),(110,120,138,255)); x=0
        for n,(i,a,t) in R.items(): o.alpha_composite(i.resize((i.width*Z,i.height*Z),0),(x,o.height-i.height*Z)); ImageDraw.Draw(o).text((x+4,4),n,fill='white'); x+=i.width*Z+20
        o.convert('RGB').save(F/f'review/{slug}/stage0-standin.png'); print(o.size)
