"""shaman pixel master: the read master (art/pixel/shaman-redraw-t1, 80 rows) -> sprites/shaman (run after `build shaman master`).
Flow drew the figure on a finer grid (111 rows), so the reading blurred the skull: its cells are set again after the picture
(eye socket, nostril, teeth, jaw), with colours the master already has. Three cells tinted by the magenta ground get their
neighbour's colour. Four rows that repeat their neighbour go (80 -> 76). The anchor is the middle of both boots, not of the rear one.
usage: shaman-fix_master.py [OUT_DIR sprites/shaman]"""
import json,sys
from pathlib import Path
import numpy as np
from PIL import Image
F=Path(__file__).resolve().parent.parent; out=Path(sys.argv[1]) if len(sys.argv)>1 else F/'sprites/shaman'
src=F/'art/pixel/shaman-redraw-t1'; a=np.array(Image.open(src/'shaman.png').convert('RGBA')); h=lambda c:tuple(int(c[i:i+2],16) for i in (0,2,4))
C={'2':'1a1412','3':'1e1816','8':'2e1f18','5':'261c18','f':'432a1e','m':'593422','q':'685542','u':'796550','x':'8a7356','A':'987d57','B':'a18a70','D':'ac9474','F':'b5a182',
   'H':'c3ae88','J':'cfba8e','K':'decca4','L':'f0deb4','l':'56b5b0','h':'499492'}
X0=24                                              # columns 24..36; '.' leaves the cell as it was read
SKULL={12:'..JLLKLLLLLu.',13:'...KLLKL333J.',14:'...KLKJ8lh3J.',15:'...KLLJ5358K.',16:'..LLKLKKLLKH.',17:'.JKLKLLKFKx8q',18:'F338LKLKF83Au',
       19:'L38KLKLKD83Dx',20:'LKLLKLK838HBx',21:'KK8L8K83JKFx.',22:'288L83KJKHfmm',23:'22J8KKJHx5mm.',24:'.q2KJHu5.....',25:'...5uq3......'}
n=0
for y,row in SKULL.items():
    assert len(row)==13,(y,len(row))
    for i,c in enumerate(row):
        if c=='.': continue
        x=X0+i; assert a[y,x,3]==255,(x,y); n+=tuple(a[y,x,:3])!=h(C[c]); a[y,x,:3]=h(C[c])
for x,y,c in [(6,16,'6e492e'),(26,38,'723c26')]: assert a[y,x,3]==255; a[y,x,:3]=h(c); n+=1
GONE=[1,51,56,61]; a=np.delete(a,GONE,0)
out.mkdir(parents=True,exist_ok=True); Image.fromarray(a).save(out/'shaman.png')
j=json.loads((src/'shaman.json').read_text()); on=a[...,3]>0; cols=sorted({'#%02x%02x%02x'%tuple(p) for p in a[on][:,:3]}); H=a.shape[0]
new=set(cols)-set(j['palette']); assert not new,new
j.update(size=[a.shape[1],H],cells=int(on.sum()),colours=len(cols),palette=cols,feet={'middle':34.5,'row':H-1},anchor=[35.0,H],heightRows=H,
         fixedBy='requests/shaman-fix_master.py: %d cells set (skull after the picture, 2 tinted cells), rows %s removed, anchor between both boots; `source` is the untouched picture'%(n,GONE))
(out/'shaman.json').write_text(json.dumps(j,indent=1)); print(a.shape[1],H,len(cols),'colours,',n,'cells set, anchor',j['anchor'])
