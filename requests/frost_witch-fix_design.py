"""frost_witch v2 design take 1 -> art/inbox/frost_witch-take1-fix.png (no new request)
1 the cloak from steel blue to indigo  2 the face from grey-green to grey-blue  3 both eyes large enough for 76 rows  4 the cloak right of the rear boot's middle pressed to 0.76 of its width
coordinates: px of the figure's crop at 1.5x with an 8 px margin (the picture they were read in)"""
import sys, numpy as np
from PIL import Image, ImageDraw
import scipy.ndimage as nd
src='art/inbox/frost_witch-take1.png'; out=sys.argv[1] if len(sys.argv)>1 else 'art/inbox/frost_witch-take1-fix.png'
a=np.array(Image.open(src).convert('RGBA')).astype(float); a[a[...,3]<8]=0; H,W=a.shape[:2]; rgb=a[...,:3]; on=a[...,3]>127; Y0=np.where(on.any(1))[0][0]-8; X0=np.where(on.any(0))[0][0]-8
X=lambda x:x/1.5+X0; Y=lambda y:y/1.5+Y0
def P(pts,b=0): im=Image.new('L',(W,H)); ImageDraw.Draw(im).polygon([(X(x),Y(y)) for x,y in pts],fill=255); m=np.array(im)/255.; return nd.gaussian_filter(m,b) if b else m
r,g,b=rgb[...,0].copy(),rgb[...,1].copy(),rgb[...,2].copy()
w=np.clip((38-(g-r))/10,0,1)*np.clip((b-g-8)/14,0,1)*(a[...,3]>0); face=P([(478,190),(530,165),(662,175),(668,300),(628,376),(520,370),(480,290)],2); w=(nd.gaussian_filter(w,.8)*(1-face))[...,None]
rgb[:]=rgb*(1-w)+np.clip(rgb*np.array([.95,.92,1.13])+np.array([1,0,5]),0,255)*w
f=(P([(478,205),(530,180),(662,190),(664,300),(628,372),(520,366),(484,290)],2)*(rgb@np.array([.3,.59,.11])>45))[...,None]; rgb[:]=rgb*(1-f)+np.clip(rgb*np.array([1.02,.985,1.10])+np.array([2,1,6]),0,255)*f
im=Image.fromarray(np.clip(a,0,255).astype(np.uint8)); S=4; big=Image.new('RGBA',(W*S,H*S)); d=ImageDraw.Draw(big)
for cx,cy,rx in ((506,211,17),(592,209,18)):
    d.ellipse([S*X(cx-rx-4),S*Y(cy-13),S*X(cx+rx+4),S*Y(cy+13)],fill=(12,16,38,255)); d.ellipse([S*X(cx-rx),S*Y(cy-9),S*X(cx+rx),S*Y(cy+9)],fill=(118,206,248,255))
im.alpha_composite(big.resize((W,H),Image.LANCZOS)); a=np.array(im).astype(float)
x0=X(790); gx=np.arange(W)[None,:].repeat(H,0).astype(float); gx=np.where(gx>x0,x0+(gx-x0)/.76,gx); gy=np.arange(H)[:,None].repeat(W,1); al=a[...,3:]/255; pre=np.concatenate([a[...,:3]*al,a[...,3:]],-1)
o=np.stack([nd.map_coordinates(pre[...,i],[gy,gx],order=1) for i in range(4)],-1); al=o[...,3:]/255; o[...,:3]=np.where(al>0,o[...,:3]/np.maximum(al,1e-3),0); o=np.clip(o,0,255).astype(np.uint8); Image.fromarray(o).save(out)
on=o[...,3]>127; ys=np.where(on.any(1))[0]; xs=np.where(on.any(0))[0]; k=(ys[-1]-ys[0]+1)/76; print('figure %.1f cells wide at 76 rows; middle of both boots at cell %.1f'%((xs[-1]-xs[0]+1)/k,(X(630)-xs[0])/k))
