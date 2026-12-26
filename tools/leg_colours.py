#!/usr/bin/env python3
"""Give the legs of walk drawings the master's leg colours back. COLOUR ONLY: no cell is added, removed or moved.

    $PY tools/leg_colours.py requests/<slug>-walk_legs.json [--out frames/<other>] [--labels <picture>]

Why: the clip reader can put shins, bones or a far leg on much darker colours (or another hue) than the master's. The light and
dark places are still right in the video, so every leg of every drawing is read again there (median of the px inside each cell, without its border)
and its cells, sorted by that light, get the colours of the SAME leg of the master in the same order. `report` of character.py
says when a walk needs it (the line `lower legs`). For every character only the places of the legs have to be written down:

    src, out        frames folder that is read / written (out is replaced)            clip, sprite    the video, the master
    place           [x,y] of the master's cell 0,0 on the canvas of the frames        cellAt          [x,y] video px of canvas cell 0,0
    picks           the clip frame of every drawing                                   hindFrom        the same for legs 3 and 4, if they come from other frames
    legs            per drawing four lines, [[x,y],[x,y],...] from the knee to the toes in the master's cells:
                    near fore, far fore, near hind, far hind ([] = not to be seen). A cell belongs to the nearest line
    master          the four legs in the master: [x0,x1] (then from row `knee` down) or [x0,x1,y0,y1]
  optional
    recolour        which legs get new colours (0-3); the others only keep their cells from being taken for a neighbour's
    wide, up, near  how far from its line a cell may be; rows above the first point that still belong to it; how much nearer legs 1 and 3 count
                    (they are in front): a number, or one per leg
    outline         "black" (the whole edge of these legs, default) or "keep"
    keep            {"leg": [[r,g,b], ...]}   cells of these colours stay as they are (claws)
    tidy            legs (0-3) in which a pink or purple cell (tint of the magenta ground) that this leg does not have in the master
                    gets the leg's own colour nearest in light, on the edge of the figure its darkest one
    partOf          {"drawing,leg": row}   only the lower end of that leg shows: the master's colours start at this row
    notLeg          {"drawing": [[x0,x1,y0,y1], ...]}   cells that are no leg (a tail)
    cellPx          video px per cell (`scale` of the frames.json of the clip; default 6)
    specks          {"drawing": [[x,y,[r,g,b]], ...]}   single cells with a colour of their own
Drawings and legs count from 0. --labels draws which cell went to which leg: look at it before the colours."""
import argparse,json,shutil,subprocess
from pathlib import Path
import numpy as np
from PIL import Image
F=Path(__file__).resolve().parent.parent; Z=6; lum=lambda c:np.asarray(c,float)@[.3,.59,.11]
def edge(op): p=np.pad(op,1); return op&~(p[:-2,1:-1]&p[2:,1:-1]&p[1:-1,:-2]&p[1:-1,2:])
def video(clip,i,shape,at,box):                                          # light of the canvas cells of video frame i inside the box; no light from the magenta ground
    r=subprocess.run(['ffmpeg','-loglevel','error','-i',str(clip),'-vf',f'select=eq(n\\,{i})','-fps_mode','passthrough','-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True,check=True).stdout
    v=np.frombuffer(r,np.uint8).reshape(720,1280,3).astype(float); g=v@[.3,.59,.11]; ok=np.minimum(v[...,0],v[...,2])-v[...,1]<30; o=np.zeros(shape); x0,x1,y0,y1=box
    for y in range(y0,y1):
        for x in range(x0,x1): s=np.s_[y*Z+at[1]+1:y*Z+at[1]+Z-1,x*Z+at[0]+1:x*Z+at[0]+Z-1]; k=ok[s]; o[y,x]=np.median(g[s][k]) if k.sum()>7 else 0
    return o
def dist(line,y,x):
    b=np.full(y.shape,1e9)
    for (ax,ay),(bx,by) in zip(line,line[1:]): dx,dy=bx-ax,by-ay; t=np.clip(((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy),0,1); b=np.minimum(b,np.hypot(x-ax-t*dx,y-ay-t*dy))
    return b
def labels(c,n,op):                                                      # canvas mask -> 0-3 leg, -1 no leg
    X0,Y0=c['place']; y,x=np.mgrid[:op.shape[0],:op.shape[1]]; y=y-Y0+.0; x=x-X0+.0; per=lambda v:v if isinstance(v,list) else [v]*4; near=c.get('near',.8); near=near if isinstance(near,list) else [near,0,near,0]; up=per(c.get('up',3))
    d=np.stack([np.where(y>=l[0][1]-up[k],dist(l,y,x)-near[k],1e9) if len(l)>1 else np.full(y.shape,1e9) for k,l in enumerate(c['legs'][n])]); q=d.argmin(0); q[(d.min(0)>np.array(per(c.get('wide',4.6)))[q])|~op]=-1
    for a,b,e,f in c.get('notLeg',{}).get(str(n),[]): q[(x>=a)&(x<b)&(y>=e)&(y<f)]=-1
    return q
def main():
    p=argparse.ArgumentParser(description=__doc__,formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument('config'); p.add_argument('--out'); p.add_argument('--labels'); a=p.parse_args(); c=json.loads(Path(a.config).read_text()); global Z; Z=int(c.get('cellPx',6))
    src,out=F/c['src'],F/(a.out or c['out']); picks=c['picks']; hind=c.get('hindFrom') or picks; X0,Y0=c['place']; todo=c.get('recolour',[0,1,2,3])
    if not len(picks)==len(hind)==len(c['legs']): raise SystemExit('picks, hindFrom and legs must have one entry per drawing')
    if out.resolve()==src.resolve(): raise SystemExit('out must not be src')
    if out.exists():
        if 'walkLegs' not in json.loads((out/'frames.json').read_text()): raise SystemExit(f'{out} was not written by this tool: refused')
        shutil.rmtree(out)
    M=np.array(Image.open(F/c['sprite']).convert('RGBA')); mo=M[...,3]>0; mi=mo&~edge(mo)
    def ref(k,top=None): a,b,*r=c['master'][k]; y0,y1=r or (c['knee'],len(M)); y0=top or y0; v=M[y0:y1,a:b][mi[y0:y1,a:b]][:,:3]; return v[np.argsort(lum(v),kind='stable')]
    def own(k): a,b,*r=c['master'][k]; y0,y1=r or (c['knee'],len(M)); v=np.unique(M[y0:y1,a:b][mo[y0:y1,a:b]][:,:3],axis=0); return v,{tuple(q) for q in v.tolist()}
    shutil.copytree(src,out); shape=np.array(Image.open(out/f'frames/frame_{picks[0]:03d}.png')).shape[:2]
    pts=np.array([q for d in c['legs'] for l in d for q in l]); m=10; box=(max(0,int(X0+pts[:,0].min()-m)),min(shape[1],int(X0+pts[:,0].max()+m)),max(0,int(Y0+pts[:,1].min()-m)),min(shape[0],int(Y0+pts[:,1].max()+m)))
    V={i:video(F/c['clip'],i,shape,c['cellAt'],box) for i in sorted({*picks,*hind})}; show=[]
    for n,i in enumerate(picks):
        p=out/f'frames/frame_{i:03d}.png'; im=np.array(Image.open(p).convert('RGBA')); op=im[...,3]>0; e=edge(op); q=labels(c,n,op); say=[]; show.append((im.copy(),q))
        for x,y,col in c.get('specks',{}).get(str(n),[]): im[y+Y0,x+X0,:3]=col
        for k in todo:
            stay=np.zeros(op.shape,bool)
            for col in c.get('keep',{}).get(str(k),[]): stay|=(im[...,:3]==col).all(-1)
            Y,X=np.where((q==k)&~e&~stay)
            if not len(Y): say.append(None); continue
            l=(V[i] if k<2 else V[hind[n]])[Y,X]; r=ref(k,c.get('partOf',{}).get(f'{n},{k}')); o=np.argsort(l,kind='stable'); was=lum(im[Y,X,:3]).mean()
            im[Y[o],X[o],:3]=r[np.minimum(len(r)-1,((np.arange(len(o))+.5)/len(o)*len(r)).astype(int))]; say.append((len(o),round(float(was)),round(float(lum(im[Y,X,:3]).mean()))))
        if c.get('outline','black')=='black': im[np.isin(q,todo)&e,:3]=0
        for k in c.get('tidy',[]):
            v,has=own(k); lv=lum(v); r,g,b=(im[...,j].astype(float) for j in range(3)); bad=[(y,x) for y,x in zip(*np.where((q==k)&(r>1.4*g)&(b>.65*g))) if tuple(im[y,x,:3].tolist()) not in has]; say.append(f'leg {k}: {len(bad)} tidied')
            for y,x in bad: im[y,x,:3]=v[lv.argmin() if e[y,x] else np.abs(lv-lum(im[y,x,:3])).argmin()]
        Image.fromarray(im).save(p); print(f'drawing {n} (frame {i}): cells, light before, after of legs',todo,say)
    j=json.loads((out/'frames.json').read_text()); j['walkLegs']={'tool':'tools/leg_colours.py','config':str(a.config),'legsReadAgain':picks,'legs':todo}; (out/'frames.json').write_text(json.dumps(j,ensure_ascii=False,indent=2))
    if a.labels:
        C=np.array([(255,90,90),(255,200,60),(70,220,120),(90,150,255)]); T=[]; x0,x1,y0,y1=box
        for s,q in show: s=s.astype(float); o=np.where(s[...,3:]>0,s[...,:3]*1.6,100); k=q>=0; o[k]=o[k]*.5+C[q[k]]*.5; T.append(np.pad(np.clip(o,0,255).astype(np.uint8)[y0:y1,x0:x1],((0,1),(0,1),(0,0))))
        T+=[np.zeros_like(T[0])]*(-len(T)%5); s=np.concatenate([np.concatenate(T[r:r+5],1) for r in range(0,len(T),5)]); Image.fromarray(s).resize((s.shape[1]*5,s.shape[0]*5),0).save(a.labels)
if __name__=='__main__': main()
