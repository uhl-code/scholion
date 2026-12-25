"""Draws the game's own textures and reworks the CC0 ones. Usage: python3 tools/textures.py <folder with the CC0 originals>"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
rng=np.random.default_rng(7); N=1024; T=str(Path(__file__).resolve().parent.parent/'public'/'tex')+'/'
def fbm(n,seed,octs=6,base=4,g=0.55):
    r=np.random.default_rng(seed); out=np.zeros((n,n)); a=1; s=0
    for o in range(octs):
        k=base*2**o
        if k>n: break
        q=r.random((k,k)); q=np.pad(q,((2,2),(2,2)),mode='wrap'); im=Image.fromarray((q*65535).astype(np.uint16).astype(np.int32),mode='I').convert('F')
        f=n/k; im=im.resize((int((k+4)*f),int((k+4)*f)),Image.BICUBIC); q=np.asarray(im)/65535.; p=int(2*f); out+=a*q[p:p+n,p:p+n]; s+=a; a*=g
    return out/s
def save(name,c,h,rough,strength):
    gx=(np.roll(h,-1,1)-np.roll(h,1,1))*strength; gy=(np.roll(h,-1,0)-np.roll(h,1,0))*strength; l=1/np.sqrt(gx**2+gy**2+1)
    n=np.stack([(-gx*l*.5+.5),(gy*l*.5+.5),rough],-1)
    Image.fromarray((np.clip(c,0,1)*255).astype(np.uint8)).save(T+name+'_c.webp',quality=80); Image.fromarray((np.clip(n,0,1)*255).astype(np.uint8)).save(T+name+'_n.webp',quality=82)
    if name in ('ashlar','parquet','books'): height(name,h)
def height(name,h):
    lo,hi=np.percentile(h,.5),np.percentile(h,99.5); q=np.clip((h-lo)/(hi-lo),0,1); Image.fromarray((q*255).astype(np.uint8)).resize((512,512),Image.LANCZOS).filter(ImageFilter.GaussianBlur(.6)).save(T+name+'_h.webp',quality=70)
# Dressed masonry: eight courses of blocks with worn edges.
Y,X=np.mgrid[0:N,0:N]; rows=8; H=N//rows; d=np.full((N,N),1e3); tone=np.zeros((N,N)); tilt=np.zeros((N,N)); warm=np.zeros((N,N)); wob=(fbm(N,1,5,16)-.5)*9
for r in range(rows):
    cuts=[]; x=int(rng.integers(0,120)); x0=x
    while x<x0+N-90: cuts.append(x); x+=int(rng.integers(150,290))
    if x0+N-cuts[-1]<120 and len(cuts)>2: cuts.pop()
    cuts=np.array(cuts); y0=r*H; Xs=X[y0:y0+H]; Ys=Y[y0:y0+H]-y0
    for i,c in enumerate(cuts):
        e=cuts[i+1] if i+1<len(cuts) else cuts[0]+N; u=(Xs-c)%N; w=e-c; m=u<w; W=wob[y0:y0+H]
        dist=np.minimum(np.minimum(u+W,w-u+W),np.minimum(Ys+W,H-Ys+W)); dd=d[y0:y0+H]; dd[m]=dist[m]; tone[y0:y0+H][m]=rng.normal(0,.09); warm[y0:y0+H][m]=rng.normal(0,.03); a,b=rng.normal(0,.0009,2); tilt[y0:y0+H][m]=((u-w/2)*a+(Ys-H/2)*b)[m]
edge=np.clip(d/9,0,1); edge=edge*edge*(3-2*edge); f1=fbm(N,2,7,6); f2=fbm(N,3,6,40,.7); f3=fbm(N,4,5,3); pits=np.clip((fbm(N,5,5,60,.7)-.62)*9,0,1)*edge
g=.5+tone+(f1-.5)*.42+(f2-.5)*.3; stain=np.clip((f3-.5)*2.6,0,1); g*=(1-.35*stain); g=g*(.38+.62*edge)*(1-.45*pits)
c=np.stack([g*(1.0+warm),g*.985,g*(.965-warm)],-1); h=edge*1.0+tilt*3+(f1-.5)*.5+(f2-.5)*.45-pits*.5
save('ashlar',c,h,np.clip(.82+(f2-.5)*.4-.1*stain,0,1),2.6)
# Chessboard floor: the photo is too contrasty and too polished for a floor that nobody has swept for years.
def lin(a): return (a/255.)**2.2
def enc(a): return (np.clip(a,0,1)**(1/2.2)*255).astype(np.uint8)
import os,shutil
S=sys.argv[1].rstrip('/')+'/'; os.makedirs(S,exist_ok=True)
for n in ['tiles_c','tiles_n','marble_c','marble_n','stone_c','stone_n','rock_c','crag_c']:
    if not os.path.exists(S+n+'.webp'): shutil.copy(T+n+'.webp',S+n+'.webp')
L=lambda n:np.asarray(Image.open(S+n+'.webp').convert('RGB')).astype(float)
c=lin(L('tiles_c')); lum=c.mean(-1,keepdims=True); c=lum+(c-lum)*.55; dirt=fbm(1024,11,7,5)[...,None]; c=(.05+c*.8)*(.45+1.1*dirt); Image.fromarray(enc(c)).save(T+'tiles_c.webp',quality=80)
n=L('tiles_n'); n[...,2]=np.clip(150+110*(dirt[...,0]),0,255); hh=fbm(1024,12,6,30,.7); n[...,0]+=(np.roll(hh,-1,1)-np.roll(hh,1,1))*280; n[...,1]+=(np.roll(hh,-1,0)-np.roll(hh,1,0))*280; Image.fromarray(np.clip(n,0,255).astype(np.uint8)).save(T+'tiles_n.webp',quality=82)
c=lin(L('marble_c')); dirt=fbm(512,13,6,4)[...,None]; c=(.16+c*1.3)*(.6+.8*dirt); Image.fromarray(enc(c)).save(T+'marble_c.webp',quality=82)
n=L('marble_n'); hh=fbm(512,14,6,20,.7); n[...,2]=np.clip(110+110*dirt[...,0],0,255); n[...,0]+=(np.roll(hh,-1,1)-np.roll(hh,1,1))*170; n[...,1]+=(np.roll(hh,-1,0)-np.roll(hh,1,0))*170; Image.fromarray(np.clip(n,0,255).astype(np.uint8)).save(T+'marble_n.webp',quality=82)
# Carved stone for pillars and ribs: grain and wear instead of folds.
f=fbm(1024,21,7,5); q=fbm(1024,22,6,40,.72); pit=np.clip((fbm(1024,23,5,50,.7)-.6)*8,0,1); g=.46+(f-.5)*.5+(q-.5)*.28; g*=1-.4*pit; c=np.stack([g,g*.985,g*.96],-1); save('stone',c,(f-.5)*2.2+(q-.5)*1.0-pit*.8,np.clip(.84+(q-.5)*.4,0,1),1.8)
o=Image.new('RGB',(4*480,960))
for i,k in enumerate(['ashlar','tiles','marble','stone']):
    o.paste(Image.open(T+k+'_c.webp').convert('RGB').resize((480,480)),(i*480,0)); o.paste(Image.open(T+k+'_n.webp').convert('RGB').resize((480,480)),(i*480,480))
# Book spines: four shelves of 36 cm each, 1.44 m wide.
W=1024; R=256; col=np.zeros((W,W,3)); hb=np.zeros((W,W)); rb=np.full((W,W),.7); PAL=np.array([[.30,.10,.07],[.12,.16,.10],[.28,.19,.09],[.08,.10,.17],[.17,.10,.06],[.33,.27,.17],[.10,.08,.08],[.22,.07,.10],[.16,.19,.17],[.38,.32,.22]]); wear=fbm(W,31,7,8); grain=fbm(W,32,5,64,.7)
for r in range(4):
    x=0; series=0
    while x<W:
        if series==0: series=int(rng.integers(1,6)); base=PAL[rng.integers(len(PAL))]*rng.uniform(.7,1.25); w=int(rng.integers(20,58)); ht=int(rng.integers(176,240)); bands=int(rng.integers(0,5)); gold=rng.random()<.6; style=int(rng.integers(3))
        if x+w>W-14: w=W-x
        series-=1; u=(np.arange(w)+.5)/w*2-1; rnd=np.sqrt(np.clip(1-u*u*.92,0,1)); y1=(r+1)*R-2; y0=y1-ht+int(rng.integers(-3,4)); H=y1-y0; c=np.repeat((base*rng.uniform(.85,1.15))[None,None,:],H,0).repeat(w,1)*(.35+.65*rnd)[None,:,None]; h=np.repeat(rnd[None,:],H,0)*.9; ro=np.full((H,w),.62)
        ys=np.arange(H)
        for k in range(bands):
            yb=int(H*(.12+.76*(k+.5)/bands)); m=np.abs(ys-yb)<3; h[m]+=.12
            if gold:
                for q in (-6,6):
                    mm=np.abs(ys-yb-q)<1.2; c[mm]=np.array([.62,.44,.16])*(.35+.65*rnd)[None,:,None]; ro[mm]=.35
        if style==1 and w>26:
            a,b=int(H*.2),int(H*.38); c[a:b,3:-3]=(np.array([.45,.12,.08]) if base.sum()<.45 else np.array([.08,.07,.06]))*(.4+.6*rnd[3:-3])[None,:,None]
            for q in range(a+6,b-5,7): e=int(rng.integers(5,max(6,w//3))); c[q:q+2,e:w-e]=[.6,.45,.18]
        if style==2 and w>24:
            cy=int(H*.62); yy,xx=np.mgrid[0:H,0:w]; m=np.abs(np.hypot(xx-w/2,yy-cy)-w*.24)<1.3; c[m]=[.58,.42,.16]
        col[y0:y1,x:x+w]=c; hb[y0:y1,x:x+w]=h; rb[y0:y1,x:x+w]=ro; x+=w
col*=(.6+.8*wear)[...,None]*(.85+.3*grain)[...,None]; save('books',np.clip(col,0,1)**(1/2.2),hb*2.2+(grain-.5)*.3,np.clip(rb+(wear-.5)*.4,0,1),1.6)
# Herringbone parquet: oak blocks 6 by 25 cm, seamless over two metres of floor.
W=1024; Cc=16; Lc=4; s=W//Cc; Y,X=np.mgrid[0:W,0:W]; cx=X//s; cy=Y//s; d=(cx-cy)%(2*Lc); hor=d<Lc; fx=(X%s)/s; fy=(Y%s)/s
al=np.where(hor,d+fx,(2*Lc-1-d)+fy); ac=np.where(hor,fy,fx); bx=np.where(hor,(cx-d)%Cc,cx); by=np.where(hor,cy,(cy-(2*Lc-1-d))%Cc); idx=(bx+by*Cc+np.where(hor,0,Cc*Cc)).astype(int)
r2=np.random.default_rng(77); K=2*Cc*Cc; tone=r2.normal(0,.17,K)[idx]; hue=r2.normal(0,.05,K)[idx]; sh=r2.random(K)[idx]; bow=r2.normal(0,.4,K)[idx]
g1=fbm(W,41,6,4,.6); g2=fbm(W,42,5,32,.7); wave=np.sin((ac*9+sh*40+(g1-.5)*7+bow*al)*3.2); streak=np.sin((ac*31+sh*90+(g1-.5)*11)*2.3)*.5+(g2-.5)*1.6
dist=np.minimum(np.minimum(ac,1-ac),np.minimum(al,Lc-al)); gap=np.clip(dist/.055,0,1); gap=gap*gap*(3-2*gap); dirt=np.clip((fbm(W,43,6,3)-.42)*2.2,0,1)
v=(.62+tone+wave*.05+streak*.08)*(.22+.78*gap)*(1-.35*dirt); col=np.stack([v*(.52+hue),v*(.33+hue*.2),v*(.185-hue*.3)],-1)
save('parquet',np.clip(col,0,1)**(1/2.2)*1.0,gap*1.1+wave*.05+streak*.10,np.clip(.42+.35*dirt+.25*(1-gap)+(g2-.5)*.4,0,1),1.8)
# Leather and cloth: neutral, coloured by the vertex tint.
a=fbm(512,51,5,48,.75); b2=fbm(512,52,5,4); v=np.clip(.5+(a-.5)*.7+(b2-.5)*.5,0,1); save('leather',np.repeat(v[...,None],3,2)**(1/1.6),a*1.6,np.clip(.55+(b2-.5)*.6,0,1),1.5)

# Coast: both rock photos are nearly black; lift them, keep their veins, add salt and rust.
for name,seed,warm in (('rock',61,(.95,.98,1.06)),('crag',62,(1.05,.99,.93))):
    c=lin(L(name+'_c')); W=c.shape[0]; lum=c.mean(-1,keepdims=True); c=lum+(c-lum)*.45; c=c/c.mean()*.105; salt=np.clip((fbm(W,seed,7,5)-.5)*2.4,0,1)[...,None]; tone=fbm(W,seed+5,6,3)[...,None]
    c=(.018+c*.86)*(.55+.9*tone)*np.array(warm)+salt*.05; Image.fromarray(enc(c)).save(T+name+'_c.webp',quality=80)
