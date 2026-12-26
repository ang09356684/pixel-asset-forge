"""hellhound: stand-in attack drawings for the previews of their effects, before the real poses exist (requests/hellhound-standin.py). After hellhound-fx_standin.py.
Writes review/<slug>-fx/standin/attack.png, idle.png, manifest.json; never a master, never imported.   usage: hellhound-fx_standin.py"""
import importlib.util,json,math,sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd
def whole(im):      # without the loose bits of the old cut-out
    q=np.array(im.convert('RGBA')); lab,n=nd.label(q[...,3]>0,np.ones((3,3))); z=nd.sum(q[...,3]>0,lab,range(n+1)); q[z[lab]<60]=0; return Image.fromarray(q)
F=Path(__file__).resolve().parent.parent; s=importlib.util.spec_from_file_location('si',F/'requests/hellhound-standin.py'); SI=importlib.util.module_from_spec(s); s.loader.exec_module(SI); STRIDE={'hellhound':36}
for slug in ('hellhound',):
    spec=json.loads((F/f'specs/{slug}.json').read_text()); fr=spec['actions']['attack']['frames']; MS=[f['ms'] for f in fr]; D=F/f'review/{slug}-fx/standin'; D.mkdir(parents=True,exist_ok=True); pics=SI.poses(); pics['raise']=pics['windup']      # no stand-in for the crouch
    P=[(whole(pics[n][0]),pics[n][1],pics[n][2],n) for n in ('stand' if f['pose']=='master' else f['pose'] for f in fr)]
    L=max(math.ceil(p[1][0]) for p in P); R=max(math.ceil(p[0].width-p[1][0]) for p in P); H=max(p[1][1] for p in P); w=L+R; at=Image.new('RGBA',(w*3,H*3)); tips={}
    for i,(im,an,t,n) in enumerate(P):
        ox,oy=round(L-an[0]),H-an[1]; at.paste(im,(i%3*w+ox,i//3*H+oy))
        if n in ('windup','strike','follow','push'): tips[i]=[max(0,round(t[0]+ox)),max(0,round(t[1]+oy))]
    k=next(i for i,f in enumerate(fr) if f.get('event')=='hit'); st=P[0]; at.save(D/'attack.png'); st[0].save(D/'idle.png')
    act=lambda f,c,col,n,ms,a,loop,ev: {'image':f,'cell':c,'columns':col,'frames':n,'durationsMs':ms,'anchor':a,'loop':loop,'events':ev,'source':'stand-in'}
    man={'schema':'math-grid.pixel-sprite.v2','slug':slug,'side':'enemy','facing':'left','bodyHeightRows':SI.ROWS,'actions':{'attack':act('attack.png',[w,H],3,len(MS),MS,[L,H],False,[{'name':'hit','atMs':sum(MS[:k]),'frame':k}]),
     'idle':act('idle.png',list(st[0].size),1,1,[700],[round(st[1][0]),st[1][1]],True,[])},'projectile':None,'attackStyle':'melee',
     'melee':{'hitFrame':k,'tip':tips[k],'reach':L-tips[k][0],'bladeTips':{str(i):t for i,t in tips.items()}},'walk':{'cellsPerCycle':STRIDE[slug],'note':'the goal of the specs; the clip does not exist yet'}}
    (D/'manifest.json').write_text(json.dumps(man,indent=1)); print(slug,(w,H),'tips',tips,'reach',man['melee']['reach'],'hit',sum(MS[:k]))
