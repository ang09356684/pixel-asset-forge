"""Any character: prepare the pixel master's request again after the spec's `master.words` or `master.line` changed. The first request is made by `character.py requests <slug> master`; this makes
the next one with the same tools (pixel_look ask-redraw, then character.py's own ask_transparent, ask_square_size, ask_outline, ask_words). `--line` takes the place of the spec's `master.line`, the ruler's outline colour. The ruler takes the darkest
colour of the design for its outline and the reading closes the outline of the new master with the ruler's colour, so a nearly black ruler gives a black outline whatever the prompt says.
A request that was never answered (no download) keeps its id and its attempts and gets the new files (the old ones move to rejected/_replaced/, as `--redo` does); an answered one gets the next number, and its picture the next free file name (also after `--again`).
usage: master_resend.py <slug> <round, 2 or more> [--line #rrggbb]     then: Flow -> intake -> "take": N, "request": "art/pixel/<slug>-ask-h<H>-r<round>" in `master`"""
import argparse,sys; from pathlib import Path
F=Path(__file__).resolve().parent.parent; sys.path.insert(0,str(F/'tools')); import character as C
def main():
    ap=argparse.ArgumentParser(); ap.add_argument('slug'); ap.add_argument('round',type=int); ap.add_argument('--line'); o=ap.parse_args()
    spec=C.load_spec(o.slug); mas=spec.d['master']; h=int(mas['height']); tag=f'h{h}-r{o.round}'; req=f'art/pixel/{o.slug}-ask-{tag}'; assert o.round>1 and not (F/req).exists(),f'{req} exists'
    assert (spec.d.get('prompt') or {}).get('background','transparent')=='transparent','only for a transparent answer'
    argv=[C.PY,str(C.PL),'ask-redraw','--design',mas.get('design',f'art/master/{o.slug}'),'--height',str(h),'--ruler','pixel','--cell',str(mas.get('cell',C.RULER_CELL)),'--output-dir',req,*spec.key_args]
    argv+=(['--colors',str(mas['rulerColors'])] if 'rulerColors' in mas else [])+(['--line',o.line or mas['line']] if o.line or 'line' in mas else []); print(C.show(argv)); C.run(argv,F,quiet=True)
    C.ask_transparent(F,f'{req}/prompt.txt','master'); C.ask_square_size(F,req,h); C.ask_outline(F,req)
    if 'words' in mas: C.ask_words(F,req,mas['words'])
    ups=[C.put_upload(F,f'{req}/reference.png',f'{o.slug}-{tag}-ruler.png'),C.put_upload(F,f'{req}/design.png',f'{o.slug}-{tag}-design.png')]; flat=C.put_flat(F,f'{req}/prompt.txt',f'{o.slug}-{tag}-prompt-flat.txt')
    state=C.load_state(F,o.slug); mine=[r for r in state['requests'] if r['kind']=='master']; last=mine[-1]; stamp=C.now().strftime('%Y-%m-%d %H:%M:%S')
    if last['downloads']:
        n,k=len(mine)+1,C.next_take(F,state,f'{o.slug}-redraw'); rid=f'{o.slug}-redraw-h{h}-t{n:02d}'; new=dict(id=rid,kind='master',upload=ups,flat=flat,takes=1,targets=[f'art/inbox/{o.slug}-redraw-take{k}.jpg'],flow=last['flow'],preparedAt=stamp,status='prepared',downloads=[]); state['requests'].append(new)
        C.index_add(F,C.index_entry(spec,rid,f'像素母圖（redraw，{h} 列）',True,f'先尺規 {ups[0]}、後設定稿 {ups[1]}',f'{req}/prompt.txt',flat,ratio='3:2'),*spec.log_args)
    else:
        rid=last['id']; old=[*last['upload'],last['flat']]; last.update(upload=ups,flat=flat,preparedAt=stamp); import json,shutil; p=spec.prompt_log(F); L=json.loads(p.read_text()); e=[x for x in L if x['id']==rid]; assert len(e)==1; bin_=F/'rejected/_replaced'/o.slug/C.now().strftime('%Y%m%d-%H%M%S')
        for x in [str(Path(e[0]['promptFile']).parent),*old]:
            if (F/x).exists(): (bin_/x).parent.mkdir(parents=True,exist_ok=True); shutil.move(str(F/x),str(bin_/x)); print('moved',x)
        e[0].update(attachments=f'先尺規 {ups[0]}、後設定稿 {ups[1]}',promptFile=f'{req}/prompt.txt',flatFile=flat); p.write_text(json.dumps(L,ensure_ascii=False,indent=1)+'\n')
    C.save_state(F,state); print('prepared',rid,ups,flat,'| read it with "request":',req)
if __name__=='__main__': main()
