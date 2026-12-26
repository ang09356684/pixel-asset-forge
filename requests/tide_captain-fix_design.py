"""tide_captain design take 1 -> art/inbox/tide_captain-take1-fix.png (no new request)
1 everything above the chin 1.20x larger; the scale runs out smoothly between the chin and the shoulders, so nothing is cut  2 two tiny specks beside the barnacles painted over
3 more contrast and saturation: the design was flatter and greyer than the finished enemies
coordinates: px of the figure's crop (bounding box of alpha > 127)"""
import sys, numpy as np
from PIL import Image, ImageDraw
import scipy.ndimage as nd
src='art/inbox/tide_captain-take1.png'; out=sys.argv[1] if len(sys.argv)>1 else 'art/inbox/tide_captain-take1-fix.png'
S,PX,CHIN,SHOULDER=1.20,720,432,505
im=Image.open(src).convert('RGBA'); x0,y0,x1,y1=im.getchannel('A').point(lambda v:255*(v>127)).getbbox()
T=120; can=Image.new('RGBA',(x1-x0+160,y1-y0+T+20)); can.paste(im.crop((x0-20,max(y0-20,0),x1+140,y1+20)),(0,T-20)); a=np.array(can).astype(float); H,W=a.shape[:2]          # figure (x, y) = array (x+20, y+T)
def dot(x,y,r,fx,fy):                                                                                                              # 2
    gy,gx=np.mgrid[0:H,0:W]; m=nd.gaussian_filter((((gx-x-20)**2+(gy-y-T)**2)<r*r).astype(float),1.5)[...,None]; a[...,:3]=a[...,:3]*(1-m)+a[fy+T,fx+20,:3]*m
dot(875,125,12,895,120); dot(572,552,12,590,560)
al=a[...,3:]/255; rgb=a[...,:3]; on=a[...,3]>0                                                                                     # 3
l=(rgb@np.array([.3,.59,.11]))[...,None]; t=np.clip(l/255,0,1); cur=t+.55*t*(1-t)*(2*t-.82); rgb=np.clip((l+(rgb-l)*1.28)*np.where(l>1,cur*255/np.maximum(l,1),1),0,255)
pre=np.concatenate([rgb*al,a[...,3:]],-1)
ys=np.arange(H,dtype=float); u=np.clip((SHOULDER+T-ys)/(SHOULDER-CHIN),0,1); s=1+(S-1)*u*u*(3-2*u)                                 # 1
f=ys.copy(); 
for y in range(H-2,-1,-1): f[y]=f[y+1]-(s[y]+s[y+1])/2
shift=max(0,-f[0]) ; top=int(np.ceil(shift)); oy=np.arange(-top,H,dtype=float); sy=np.interp(oy,f,ys,left=-9); sx=np.interp(sy,ys,s); gx=np.arange(-60,W+60,dtype=float)
mx=(gx[None,:]-PX-20)/sx[:,None]+PX+20; my=np.repeat(sy[:,None],mx.shape[1],1)
o=np.stack([nd.map_coordinates(pre[...,i],[my,mx],order=1) for i in range(4)],-1); oa=o[...,3:]/255; o[...,:3]=np.where(oa>0,o[...,:3]/np.maximum(oa,1e-3),0); o[o[...,3]<8]=0
o=np.clip(o,0,255).astype(np.uint8); on=o[...,3]>127; r=np.where(on.any(1))[0]; c=np.where(on.any(0))[0]; fig=Image.fromarray(o).crop((c[0]-4,r[0]-4,c[-1]+5,r[-1]+5))
k=min(1,2000/fig.height); fig=fig.resize((round(fig.width*k),round(fig.height*k)),Image.LANCZOS) if k<1 else fig
big=Image.new('RGBA',(2048,2048)); big.alpha_composite(fig,((2048-fig.width)//2,(2048-fig.height)//2)); big.save(out)
n=(r[-1]-r[0]+1); print('figure %d x %d px, chin at %.2f of 8, %.1f cells wide at 72 rows'%(c[-1]-c[0]+1,n,8*(np.interp(CHIN+T,ys,f)+top-r[0])/n,(c[-1]-c[0]+1)/n*72))
