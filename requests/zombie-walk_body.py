"""zombie walk: the head with its hair and the bare chest are the master's own cells again; arms, shoulder, skirt and legs come from the clip.
The clip redraws the face in every frame (chin on the chest, one eye gone); the master's head is put back where the clip has it (it hangs 3 rows lower and 4-6 cells farther forward than at rest).
Tint of the magenta ground (red / dark red cells outside the belt, the rag, the wounds and the mouth) goes back to skin or outline.
CLOTH: the reader put the grey-brown skirt on the green-brown of the skin. Cloth and skin are told apart by the hue in the video; the cloth cells, sorted by their light there, get the colours of the
master's skirt in the same order (front, the dark side behind the arm, the red belt and the red rag each for themselves). Colour only. The legs come after this: tools/leg_colours.py requests/zombie-walk_legs.json
usage: zombie-walk_body.py      frames/zombie-walk-noline -> frames/zombie-walk-body"""
import json,shutil,subprocess
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage
F=Path(__file__).resolve().parent.parent; SRC,OUT=F/'frames/zombie-walk-noline',F/'frames/zombie-walk-body'; X0,Y0=67,17
PICKS=[40,42,45,47,49,67,70,73,76,79]
M=np.array(Image.open(F/'sprites/zombie/zombie.png').convert('RGBA')); mo=M[...,3]>0; H,W=mo.shape; y,x=np.mgrid[:H,:W]
HAIR=[25]*12+[25,25,24,24,24,24,23,22,20,18,16,15,14,13]                                        # per row: last column of the head and its hair (below row 9 the hair lies on the shoulder)
head=mo&(y<26)&(x<=np.array([W]*10+HAIR[10:]+[0]*(H-26))[:,None])&~((y>=23)&(x>13)); chest=mo&(x>=19)&(x<33)&(y>=20)&(y<34)
lum=lambda c:c[...,:3].astype(float)@[.3,.59,.11]; PAL=np.array(sorted({tuple(int(v) for v in c) for c in M[mo][:,:3]},key=sum)); BLACK=tuple(PAL[0])
ratio=lambda c:np.asarray(c,float)[...,0]/np.maximum(np.asarray(c,float)[...,1],1)
red=lambda c:(ratio(c)>1.32)&(np.asarray(c)[...,0]>38); pink=lambda c:(ratio(c)>1.19)&(np.asarray(c)[...,0]>38)          # red and pink; the grey-pink of the skirt counts as pink
SKIN=np.array([c for c in PAL if not pink(c) and c.any()])
def best(f,mask,near,r):
    Y,X=np.where(mask); b=None
    for dy in range(near[1]-r,near[1]+r+1):
        for dx in range(near[0]-r,near[0]+r+1):
            c=f[Y+Y0+dy,X+X0+dx]; e=np.where(c[:,3]>0,np.abs(c[:,:3].astype(int)-M[Y,X,:3]).mean(1),120).mean()
            if b is None or e<b[0]: b=(e,dx,dy)
    return b[1:]
right=[int(np.where(mo[r])[0][-1]) for r in range(26)]; DARKHAIR=(27,26,22)
BELT={i:(82,46,109,58) for i in PICKS}; RAG={45:(101,52,112,70),47:(101,52,112,70),49:(101,52,112,70),67:(101,52,112,70),70:(101,52,112,70)}; WOUND=(88,30,107,40)
def clean(f,own,i):
    yy,xx=np.mgrid[:f.shape[0],:f.shape[1]]; box=lambda b:(xx>=b[0])&(xx<b[2])&(yy>=b[1])&(yy<b[3])
    op=f[...,3]>0; p=np.pad(op,1); edge=op&~(p[:-2,1:-1]&p[2:,1:-1]&p[1:-1,:-2]&p[1:-1,2:]); L=lum(f)
    ok=own|box(BELT[i])|box(WOUND)|(box(RAG[i]) if i in RAG else False); r=op&red(f[...,:3])&~ok; m=op&pink(f[...,:3])&(yy>=68)&~ok
    for y,x in zip(*np.where(op&~own)):
        if edge[y,x] and (L[y,x]<60 or r[y,x]): f[y,x,:3]=BLACK
        elif r[y,x] or m[y,x]: f[y,x,:3]=SKIN[np.abs(lum(SKIN)-L[y,x]).argmin()]
    lit=(f[...,3]>0)&(lum(f)>=60); q=np.pad(lit&~own,1); f[~op&(q[:-2,1:-1]|q[2:,1:-1]|q[1:-1,:-2]|q[1:-1,2:])&(yy<88)]=(*BLACK,255)     # the reader drops cells mixed with the ground: the outline they were part of
# where the front of the skirt can be in each drawing (canvas cells x0,y0,x1,y1); Z,OX,OY: video px per cell and of the canvas cell 0,0
FRONT={40:(83,54,96,69),42:(82,54,97,70),45:(80,54,99,66),47:(79,54,97,69),49:(79,54,95,70),67:(80,54,96,68),70:(81,54,97,69),73:(82,54,96,64),76:(81,54,96,66),79:(82,54,96,68)}
CLIP=F/'clips/zombie-walk-t01-veo31lite.mp4'; Z,OX,OY=7,3,4
def video(i):
    r=subprocess.run(['ffmpeg','-loglevel','error','-i',str(CLIP),'-vf',f'select=eq(n\\,{i})','-fps_mode','passthrough','-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True,check=True).stdout
    v=np.frombuffer(r,np.uint8).reshape(720,1280,3); o=np.zeros((99,181,3))
    for y in range(45,75):
        for x in range(70,120): o[y,x]=np.median(v[y*Z+OY+1:y*Z+OY+6,x*Z+OX+1:x*Z+OX+6].reshape(-1,3),0)
    return o
def near8(c): q=np.pad(c,1).astype(int); return sum(np.roll(np.roll(q,a,0),b,1) for a in(-1,0,1) for b in(-1,0,1) if a or b)[1:-1,1:-1]
mc=np.zeros((99,181,4),np.uint8); mc[Y0:Y0+H,X0:X0+W]=M; my,mx=np.mgrid[:99,:181]; mr=(mc[...,3]>0)&red(mc); mb=(mc[...,3]>0)&(mc[...,:3].max(-1)>3)
front=mb&~mr&(lum(mc)<92)&(((my>=54)&(my<59)&(mx>=79)&(mx<100))|((my>=59)&(my<67)&(mx>=87)&(mx<94))|((my>=67)&(my<72)&(mx>=90)&(mx<95)))
side=mb&~mr&(lum(mc)<60)&(my>=54)&(my<66)&(mx>=103); take=lambda m:(lambda v:v[np.argsort(lum(v),kind='stable')])(mc[m][:,:3])
REF={'front':take(front),'side':take(side),'belt':take(mr&(my>=49)&(my<55)&(mx>=84)&(mx<101)),'rag':take(mr&(my>=56)&(my<63)&(mx>=103))}
def folds(L,m,k=.65):                                                                          # light against the cloth beside it (5 cells wide, 3 high): keeps the folds, which are thin upright stripes
    w=np.pad(m.astype(float),((1,1),(2,2))); q=np.pad(np.where(m,L,0),((1,1),(2,2))); s=lambda z:sum(np.roll(np.roll(z,a,0),b,1) for a in(-1,0,1) for b in(-2,-1,0,1,2))[1:-1,2:-2]
    return L-k*s(q)/np.maximum(s(w),1)
def dye(f,own,i,v):
    L=lum(v); r,g,b=(v[...,k] for k in range(3)); x0,y0,x1,y1=FRONT[i]; op=(f[...,3]>0)&(f[...,:3].max(-1)>3)&~own; isred=red(f)&op; box=lambda b:(mx>=b[0])&(mx<b[2])&(my>=b[1])&(my<b[3])
    lab,_=ndimage.label(isred&box((82,46,109,56)),np.ones((3,3)))                             # the belt is one piece; single red cells beside it are tint: they become the dark cloth
    big=np.bincount(lab.ravel())[1:].argmax()+1; loose=(lab>0)&(lab!=big); f[loose,:3]=REF['side'][len(REF['side'])//3]; isred&=~loose
    inn=box((x0,y0,x1,y1)); c=op&inn&~isred&(L<100)&(((g-b)<.2*L)|(L<34)); n=near8(c); c=(c&(n>=3))|(op&inn&~isred&(n>=6)&(L<90))
    s=op&~isred&(mx>=x1)&(mx<109)&(my>=52)&(my<67)&(L<62)&((g-b)<.35*L); s&=near8(s)>=4
    parts={'front':c,'side':s,'belt':isred&box((82,46,109,56)),'rag':isred&box((101,56,112,70)) if i in RAG else np.zeros_like(c)}; say={}
    for k,m in parts.items():
        Y,X=np.where(m); q=REF[k]; o=np.argsort((folds(L,m) if k=='front' else L)[Y,X],kind='stable')
        if len(Y): f[Y[o],X[o],:3]=q[np.minimum(len(q)-1,((np.arange(len(o))+.5)/len(o)*len(q)).astype(int))]
        say[k]=len(Y)
    return say
def main():
    if OUT.exists(): shutil.rmtree(OUT)                                                         # this script's own output
    shutil.copytree(SRC,OUT); log={}
    face=mo&(y<23)&(x<20)
    for i in PICKS:
        p=OUT/f'frames/frame_{i:03d}.png'; f=np.array(Image.open(p).convert('RGBA')); yy,xx=np.mgrid[:f.shape[0],:f.shape[1]]
        h=best(f,face,(-5,3),2); c=best(f,chest,(-2,0),2); log[i]=(h,c); mine=np.zeros(f.shape[:2],bool)
        Y,X=np.where(chest); k=f[Y+Y0+c[1],X+X0+c[0],3]>0; f[Y[k]+Y0+c[1],X[k]+X0+c[0]]=M[Y[k],X[k]]; mine[Y[k]+Y0+c[1],X[k]+X0+c[0]]=True          # chest: inside the clip's outline only
        ry,rx=yy-Y0-h[1],xx-X0-h[0]; own=mine
        lim=np.array([right[r] if 4<=r<10 else HAIR[r] if r<26 else 13 for r in range(26)]+[13]); lim[:4]=25
        f[(ry<28)&(rx<=lim[np.clip(ry,0,26)])]=0                                                # the clip's head and hair; its back, higher than the master's, stays
        Y,X=np.where(head); f[Y+Y0+h[1],X+X0+h[0]]=M[Y,X]; own[Y+Y0+h[1],X+X0+h[0]]=True
        for r in range(4,14):                                                                   # where the clip's back goes on behind the hair, the hair has no black line
            c0=(r+Y0+h[1],right[r]+X0+h[0])
            if f[c0[0],c0[1]+1,3] and own[c0] and not f[c0][:3].any(): f[c0]=(*DARKHAIR,255)
        while True:                                                                             # loose cells
            q=np.pad(f[...,3]>0,1); n=q[:-2,1:-1].astype(int)+q[2:,1:-1]+q[1:-1,:-2]+q[1:-1,2:]; k=(f[...,3]>0)&(n<2)&~own
            if not k.any(): break
            f[k]=0
        clean(f,own,i)
        f[88:]=0                                                               # stubs of the ground shadow under the sole
        for r in (87,86):
            if 0<(f[r,:,3]>0).sum()<4: f[r]=0
        say=dye(f,own,i,video(i)); print(i,say); Image.fromarray(f).save(p)
    print(log)
if __name__=='__main__': main()
