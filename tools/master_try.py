"""Any character: the master's prompt before it is prepared. With an approved design (`master.design`, or art/master/<slug>) that one is used, and the numbers are the real ones. Before that the old
art of `design.ref` stands in, cut out of its white background: its width is only a guess. Everything goes to a folder of its own (nothing is registered, nothing to send). Read the printed prompt: do the sentences of `master.words` fit the tool's own, does one take back another, does a number mean what it should?
Without a design and without `design.ref` (a character that has no old picture) the approved design of a finished character stands in: name the one that is most like it.
usage: master_try.py <slug> <a scratch folder> [finished character, only without a design and without `design.ref`]"""
import json,shutil,sys; from pathlib import Path; import numpy as np; import scipy.ndimage as nd; from PIL import Image
F=Path(__file__).resolve().parent.parent; sys.path.insert(0,str(F/'tools')); import character as C
def main():
    slug,out=sys.argv[1],Path(sys.argv[2]).resolve(); spec=C.load_spec(slug); m=spec.d['master']; req=f'{slug}-ask'; shutil.rmtree(out/req,ignore_errors=True); out.mkdir(parents=True,exist_ok=True)
    own=F/m.get('design',spec.d['design'].get('out',f'art/master/{slug}')); subject=['--subject',json.loads((F/spec.d['design']['spec']).read_text())['recap']]
    if (own/'master_rgba.png').is_file(): cut,subject,used=own,[],f'the design {own.relative_to(F)}'
    elif 'design' in m: raise SystemExit(f'master.design: {m["design"]} does not exist yet')
    elif 'ref' not in spec.d['design']:
        if len(sys.argv)<4: raise SystemExit(f'{slug} has no old picture: name a finished character that is like it, e.g. master_try.py {slug} {sys.argv[2]} goblin_2')
        cut=F/f'art/master/{sys.argv[3]}/master_rgba.png'; used=f'{sys.argv[3]} as a stand-in (the width is not the real one)'
    else:
        a=np.array(Image.open(F/spec.d['design']['ref']).convert('RGBA')); l,_=nd.label(a[...,:3].min(-1)>=250); a[(l>0)&np.isin(l,np.r_[l[0],l[-1],l[:,0],l[:,-1]])]=0; cut=out/f'{slug}-cut.png'; Image.fromarray(a).save(cut); used='the old picture as a stand-in (the width is not the real one)'
    argv=[C.PY,str(C.PL),'ask-redraw','--design',str(cut),*subject,'--height',str(m['height']),'--ruler','pixel','--cell',str(m.get('cell',C.RULER_CELL)),'--output-dir',str(out/req),*spec.key_args]
    C.run(argv+(['--colors',str(m['rulerColors'])] if 'rulerColors' in m else [])+(['--line',m['line']] if 'line' in m else []),F,quiet=True)
    C.ask_transparent(out,f'{req}/prompt.txt','master'); C.ask_square_size(out,req,m['height']); C.ask_outline(out,req)
    if 'words' in m: C.ask_words(out,req,m['words'])
    t=(out/req/'prompt.txt').read_text(); print(f'===== {slug}: {len(t)} characters, from {used}\n'+t[t.index('The second figure is drawn on the same'):t.index('Pose: exactly')])
if __name__=='__main__': main()
