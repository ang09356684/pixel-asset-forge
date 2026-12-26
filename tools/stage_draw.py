"""The game's stage drawn at its real size, for stage_hit.py: the ground of a battle scene, a figure on it, stand-ins for hearts, TARGET and the enemy's bar.
Placing and walking = layout.ts / walk.ts of the game. HUD boxes = measured in the running game."""
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFont
import stage_mock as M
from player_stage import sheet,FOOT,H as SH
F=Path(__file__).resolve().parent.parent; UPROOM=60; NODE=M.NODE; GAME=M.GAME; READY=M.READY
HUD={335:{'hearts':(22,-18,72,-4),'hp':(253,-13,323,-7),'label':(120,-37,182,-21),'value':(195,-52,215,-7)},307:{'hearts':(18,-18,68,-4),'hp':(229,-13,299,-7),'label':(104,-37,165,-21),'value':(179,-52,203,-7)}}
def layer(W,im,anchor,foot,s):
    o=Image.new('RGBA',(W,SH+UPROOM)); b=im.resize((round(im.width*s),round(im.height*s)),0); a=np.array(b); x,y=round(foot-anchor[0]*s),round(UPROOM+FOOT-anchor[1]*s); c=np.zeros((SH+UPROOM,W,4),np.uint8)
    Y,X=np.where(a[...,3]>0); k=(Y+y>=0)&(Y+y<SH+UPROOM)&(X+x>=0)&(X+x<W); c[Y[k]+y,X[k]+x]=a[Y[k],X[k]]; return Image.fromarray(c)
on=lambda im:np.array(im)[...,3]>0
FONT='/System/Library/Fonts/STHeiti Medium.ttc'; BG=F/'game-ready/scenes/forest'; CUT=UPROOM-56          # 56 px above the stage are shown
def ground(W):
    o=Image.new('RGBA',(W,SH+UPROOM),(20,20,28,255)); b=Image.new('RGBA',(W,SH),(15,20,42,255))
    for n in ('Background','Middleground','Foreground','Shadow'):
        t=Image.new('RGBA',b.size); t.paste(Image.open(BG/f'{n.lower()}.png').convert('RGBA').resize((640,360),0),(round((W-640)/2),SH-360)); b.alpha_composite(t)
    b.alpha_composite(Image.new('RGBA',b.size,(6,9,20,97))); o.paste(b,(0,UPROOM)); return o
def hud(im,W,Z):                                   # stand-ins for the hearts, TARGET and the enemy's bar at their measured places
    d=ImageDraw.Draw(im); at=lambda b:[v*Z for v in (b[0],b[1]+UPROOM-CUT,b[2],b[3]+UPROOM-CUT)]; h=HUD[W]
    x0,y0,x1,y1=at(h['hearts']); f=ImageFont.truetype(FONT,13*Z)
    for k in range(3): c=x0+(k+.5)*(x1-x0)/3; r=6*Z; d.ellipse((c-r,y0+Z,c,y0+Z+r),fill=(240,70,80)); d.ellipse((c,y0+Z,c+r,y0+Z+r),fill=(240,70,80)); d.polygon([(c-r,y0+Z+r*.6),(c+r,y0+Z+r*.6),(c,y1-Z)],fill=(240,70,80))
    x0,y0,x1,y1=at(h['label']); d.text((x0,y0),'TARGET',font=ImageFont.truetype(FONT,14*Z),fill=(170,190,215)); x0,y0,x1,y1=at(h['value']); d.text((x0-2*Z,y0),'8',font=ImageFont.truetype(FONT,42*Z),fill=(255,255,255))
    x0,y0,x1,y1=at(h['hp']); d.rectangle((x0,y0,x1,y1),fill=(230,120,60),outline=(90,90,90),width=Z)
