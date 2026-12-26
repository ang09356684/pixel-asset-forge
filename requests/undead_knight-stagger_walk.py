"""undead_knight walk: the clip sets the near front and the near hind hoof down together (and then the far pair), so the horse stops between two beats. In a real walk, and in death_knight's,
the hind hoof lands first and the front hoof of the same side follows. Here the hindquarters (hind legs, rump, tail) of every drawing come from a LATER frame of the same clip, the front from its own.
The cycle is 27 frames, the drawings are every 2nd: the hind frame is counted round the full 27, so the hind hooves keep their even speed over the wrap too.
Seam: in the body under the rider's leg (locked to the master afterwards); below the belly a path between the legs that prefers empty cells, then the dark outline. Nothing is drawn.
usage: undead_knight-stagger_walk.py --shift <video frames, 2 = one drawing> --out <dir> [--src frames/undead_knight-walk-level]"""
import argparse,json,shutil
from pathlib import Path
import numpy as np
from PIL import Image
F=Path(__file__).resolve().parent.parent; p=argparse.ArgumentParser(); p.add_argument('--shift',type=int,required=True); p.add_argument('--out',required=True); p.add_argument('--src',default='frames/undead_knight-walk-level'); a=p.parse_args()
src,out=F/a.src,F/a.out; FIRST,CYCLE,PICKS=75,27,list(range(75,102,2)); BODY,BELLY,GROUND=109,20+64,106; TOUCH={87:107,88:108,89:109}   # last column of the front hoof where it touches the hind one
rd=lambda i:np.array(Image.open(src/f'frames/frame_{i:03d}.png').convert('RGBA'))
def path(f,i):                       # one column per row, belly -> ground, at most 1 column a row. It enters through the gap under the belly (104-110); in 85-90 the front and
    lo,hi=103,(112 if 85<=i<=90 else 119)   # the hind hoof touch and it must stay between them (without these bounds it went round the front leg: a leg lost in one drawing, doubled in another)
    s=f[BELLY:GROUND,lo:hi]; cost=np.where(s[...,3]>0,20+s[...,:3].astype(float).sum(-1)/8,0)+np.abs(np.arange(lo,hi)-107)*.05; cost[0,8:]+=1e6
    if i in TOUCH: cost[99-BELLY:,np.arange(lo,hi)!=TOUCH[i]]+=1e6
    c=cost.copy(); n=c.shape[1]
    for y in range(1,len(c)): q=np.pad(c[y-1],1,constant_values=1e9); c[y]+=np.minimum(np.minimum(q[:-2],q[1:-1]),q[2:])
    x=int(c[-1].argmin()); r=[x]
    for y in range(len(c)-2,-1,-1): k=[j for j in (x,x-1,x+1) if 0<=j<n]; x=min(k,key=lambda j:c[y][j]); r.append(x)
    r=np.array(r[::-1]); return r+lo,int((s[np.arange(len(r)),r,3]>0).sum())
X=np.arange(rd(75).shape[1])[None]; area=[]                              # both leg pairs must keep a steady size through the clip: a lost or a doubled leg jumps
for i in range(FIRST,FIRST+CYCLE): f=rd(i); q,_=path(f,i); k=f[BELLY+4:GROUND,:,3]>0; area.append((int((k&(X<=q[4:,None])).sum()),int((k&(X>=q[4:,None])&(X<136)).sum())))
print('front-leg cells',[a for a,_ in area]); print('hind-leg cells ',[b for _,b in area])
if out.exists(): raise SystemExit(f'{out} exists already')
shutil.copytree(src,out); rec={}
for i in PICKS:
    j=FIRST+(i-FIRST+a.shift)%CYCLE; f,h=rd(i),rd(j); pf,nf=path(f,i); ph,nh=path(h,j); o=np.zeros_like(f); o[:BELLY,:BODY]=f[:BELLY,:BODY]; o[:BELLY,BODY:]=h[:BELLY,BODY:]
    A,B=np.zeros(f.shape[:2],bool),np.zeros(f.shape[:2],bool); A[BELLY:GROUND]=X<=pf[:,None]; B[BELLY:GROUND]=X>=ph[:,None]; A&=f[...,3]>0; B&=h[...,3]>0; o[B]=h[B]; o[A]=f[A]
    Image.fromarray(o).save(out/f'frames/frame_{i:03d}.png'); rec[i]=dict(hindFrom=j,seamCellsFront=nf,seamCellsHind=nh,legsOverlap=int((A&B)[BELLY+4:].sum()))
m=json.loads((out/'frames.json').read_text()); m['hindLegsEarlier']={'tool':'requests/undead_knight-stagger_walk.py','videoFrames':a.shift,'cycle':CYCLE,'frames':rec}; (out/'frames.json').write_text(json.dumps(m,ensure_ascii=False,indent=2)); print('shift',a.shift,{k:(v['hindFrom'],v['seamCellsFront'],v['seamCellsHind'],v['legsOverlap']) for k,v in rec.items()})
