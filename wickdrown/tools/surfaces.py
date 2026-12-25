"""Second pass over the textures: finer metal, leather, bark, roof and plaster, height maps for the parallax effect and the
shared close-up grain. Usage: python3 tools/surfaces.py <folder with one directory per ambientCG material>"""
import sys
from glob import glob
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
SRC=sys.argv[1].rstrip('/')+'/'; T=str(Path(__file__).resolve().parent.parent/'public'/'tex')+'/'; N=1024
def fbm(n,seed,octs=6,base=4,g=0.55):
    r=np.random.default_rng(seed); out=np.zeros((n,n)); a=1; s=0
    for o in range(octs):
        k=base*2**o
        if k>n: break
        q=np.pad(r.random((k,k)),((2,2),(2,2)),mode='wrap'); im=Image.fromarray(q.astype(np.float32),mode='F'); f=n/k
        q=np.asarray(im.resize((int((k+4)*f),int((k+4)*f)),Image.BICUBIC)); p=int(2*f); out+=a*q[p:p+n,p:p+n]; s+=a; a*=g
    return out/s
def load(i,kind,size=N): im=Image.open(glob(f'{SRC}{i}/*_{kind}.jpg')[0]); a=np.asarray(im.convert('F') if im.mode!='RGB' else im).astype(np.float64); a=a/(65535. if a.max()>255 else 255.); a=a if a.ndim==2 else a; m=Image.fromarray((np.clip(a,0,1)*255).astype(np.uint8)); return np.asarray(m.resize((size,size),Image.LANCZOS)).astype(np.float64)/255
def grey(a): return a.mean(-1) if a.ndim==3 else a
def slope(h,k): return (np.roll(h,-1,1)-np.roll(h,1,1))*k,(np.roll(h,-1,0)-np.roll(h,1,0))*k
def bend(xy,gx,gy):
    x=xy[...,0]*2-1; y=xy[...,1]*2-1; z=np.sqrt(np.clip(1-x*x-y*y,.05,1)); x=x/z-gx; y=y/z+gy; l=1/np.sqrt(x*x+y*y+1); return x*l*.5+.5,y*l*.5+.5
def put(name,c,n,q=(74,64)):
    if c is not None: Image.fromarray((np.clip(c,0,1)*255).astype(np.uint8)).save(T+name+'_c.webp',quality=q[0],method=6)
    if n is not None: Image.fromarray((np.clip(n,0,1)*255).astype(np.uint8)).save(T+name+'_n.webp',quality=q[1],method=6)
def height(name,h):
    lo,hi=np.percentile(h,.5),np.percentile(h,99.5); q=np.clip((h-lo)/(hi-lo),0,1); Image.fromarray((q*255).astype(np.uint8)).resize((512,512),Image.LANCZOS).filter(ImageFilter.GaussianBlur(.6)).save(T+name+'_h.webp',quality=70,method=6)
def scratches(seed,count,lo,hi,n=N):
    """Fine lines that wrap around the edges, 0 to 1."""
    r=np.random.default_rng(seed); o=np.zeros((n,n))
    for _ in range(count):
        L=int(r.integers(lo,hi)); a=r.uniform(0,np.pi); b=r.normal(0,.0016); x,y=r.uniform(0,n,2); t=np.arange(L); an=a+b*t; xs=x+np.cumsum(np.cos(an)); ys=y+np.cumsum(np.sin(an)); w=np.sin(np.pi*(t+.5)/L)*r.uniform(.25,1); np.maximum.at(o,(ys.astype(int)%n,xs.astype(int)%n),w)
    return o
def worley(n,k,seed):
    """Distance to the nearest and the second nearest of about k*k scattered points."""
    r=np.random.default_rng(seed); P=(np.mgrid[0:k,0:k].transpose(1,2,0)+r.uniform(.05,.95,(k,k,2))); Y,X=np.mgrid[0:n,0:n]*(k/n); ci,cj=Y.astype(int),X.astype(int); a=np.full((n,n),9.); b=np.full((n,n),9.)
    for di in (-1,0,1):
        for dj in (-1,0,1):
            i,j=ci+di,cj+dj; q=P[i%k,j%k]; d=np.hypot(q[...,0]+(i-i%k)-Y,q[...,1]+(j-j%k)-X); b=np.where(d<a,a,np.minimum(b,d)); a=np.minimum(a,d)
    return a,b
# Metals: hammered dents, hairline scratches that show bright metal, dirt in the hollows.
for name,src,seed in (('brass','Metal008',101),('iron','Metal021',111)):
    c=load(src,'Color'); xy=load(src,'NormalGL'); ro=grey(load(src,'Roughness')); s=scratches(seed,520,40,420); s2=scratches(seed+1,2600,8,60); dent=fbm(N,seed+2,3,9,.5); pit=np.clip((fbm(N,seed+3,4,70,.7)-.6)*8,0,1); dirt=np.clip((fbm(N,seed+4,6,4)-.44)*3,0,1)
    gx,gy=slope((dent-.5)*5-pit*.9-s*.35-s2*.2,1.2); x,y=bend(xy,gx,gy); m=np.clip(s*.5+s2*.35,0,1)[...,None]; lum=c.mean(-1,keepdims=True); c=lum+(c-lum)*(.8 if name=='brass' else .9); c=c*(1-.5*dirt[...,None])*(1-.4*pit[...,None]); c=c*(1-m)+np.minimum(1,c*1.7+.08)*m
    put(name,c,np.stack([x,y,np.clip(ro*.9+.28*dirt+.25*pit-.12*m[...,0],0,1)],-1))
c=load('Rust009','Color'); xy=load('Rust009','NormalGL'); h=grey(load('Rust009','Displacement')); f=fbm(N,121,6,36,.72); gx,gy=slope(h*3+(f-.5)*2.2,1.6); x,y=bend(xy,gx,gy); put('rust',c*(.7+.6*f[...,None]),np.stack([x,y,np.clip(grey(load('Rust009','Roughness'))+(f-.5)*.2,0,1)],-1))
c=load('Bark012','Color'); h=grey(load('Bark012','Displacement')); put('bark',c*(.62+.6*h[...,None]),np.dstack([load('Bark012','NormalGL')[...,:2],np.clip(grey(load('Bark012','Roughness')),0,1)]))
# Leather: pebbled grain with creases; neutral, coloured by the vertex tint.
a,b=worley(N,72,131); a2,b2=worley(N,150,132); cre=np.abs(fbm(N,133,4,6,.5)-.5); cre=np.clip(1-cre*26,0,1); cre2=np.abs(fbm(N,134,4,11,.5)-.5); cre2=np.clip(1-cre2*24,0,1); big=fbm(N,135,5,4); g=np.clip((b-a)*2.2,0,1)**.6; g2=np.clip((b2-a2)*2.2,0,1)**.6; h=g*.8+g2*.35-cre*1.1-cre2*.7; gx,gy=slope(h,.95); l=1/np.sqrt(gx*gx+gy*gy+1); v=np.clip(.36+.17*g+.09*g2-.2*cre-.12*cre2+(big-.5)*.55,0,1)
# Cloth: a woven ground with a tone-in-tone pattern of flowers, worn in places. Own work, no source picture.
n=512; yy,xx=np.mgrid[0:n,0:n]/n; th=72; wa=np.abs(np.sin(np.pi*xx*th)); we=np.abs(np.sin(np.pi*yy*th)); chk=((np.floor(xx*th)+np.floor(yy*th))%2); hc=np.where(chk>0,wa**.6*(.55+.45*we),we**.6*(.55+.45*wa))
def bloom(cx,cy,r):
    dx=(xx-cx+.5)%1-.5; dy=(yy-cy+.5)%1-.5; a=np.arctan2(dy,dx); d=np.hypot(dx,dy)/r
    return np.clip(1-np.abs(d-(.62+.3*np.cos(a*8)))/.1,0,1)+np.clip(1-np.abs(d-.24)/.09,0,1)+np.clip(1-np.abs(d-1.08)/.045,0,1)
pat=np.clip(bloom(0,0,.27)+bloom(.5,.5,.27)+bloom(.5,0,.1)+bloom(0,.5,.1),0,1); wear=np.clip((fbm(n,71,6,4)-.5)*3+.5,0,1); hc=hc*(.75+.25*pat)
cc=(.5+.26*hc+.17*pat)*(.72+.34*wear)+(np.random.default_rng(5).random((n,n))-.5)*.06; gx,gy=slope(hc,2.2); l=1/np.sqrt(gx*gx+gy*gy+1)
put('cloth',np.repeat(cc[...,None],3,2)*np.array([1,.985,.96]),np.stack([-gx*l*.5+.5,gy*l*.5+.5,np.clip(.93-.1*pat+(.5-wear)*.1,0,1)],-1))
put('leather',np.repeat(v[...,None],3,2)**(1/1.5),np.stack([-gx*l*.5+.5,gy*l*.5+.5,np.clip(.62-.2*g+(big-.5)*.6+.2*cre,0,1)],-1))
# Roof: every slate has its own tone, rain has left streaks, moss sits in the joints.
h=grey(load('RoofingTiles013A','Displacement')); c=load('RoofingTiles013A','Color'); k=16; Y,X=np.mgrid[0:N,0:N]; r=np.random.default_rng(141); tone=r.normal(0,.16,(k,k))[(Y*k//N),(X*k//N)]; st=fbm(N,142,5,5); fine=fbm(N,143,5,64,.7); moss=np.clip((fbm(N,144,6,5)-.5)*4,0,1)*np.clip(1.2-h*1.6,0,1); v=c*(1+tone+(st-.5)*.9+(fine-.5)*.5)[...,None]*(.45+.75*h)[...,None]; v=v*(1-.7*moss[...,None])+np.array([.17,.2,.1])*moss[...,None]*.7; gx,gy=slope((fine-.5)*1.4,1.4); x,y=bend(load('RoofingTiles013A','NormalGL'),gx,gy); put('roof',v,np.stack([x,y,np.clip(grey(load('RoofingTiles013A','Roughness'))+(fine-.5)*.3+moss*.3,0,1)],-1)); height('roof',h)
# Plaster: hairline cracks, damp stains, patches that have flaked.
c=load('PaintedPlaster017','Color'); a,b=worley(N,5,151); wob=fbm(N,152,6,12); cr=np.clip(1-np.abs((b-a)+(wob-.5)*.5)*48,0,1)*np.clip((fbm(N,153,4,3)-.42)*5,0,1); st=fbm(N,154,6,3); fl=np.clip((fbm(N,155,6,5,.6)-.6)*30,0,1); fine=fbm(N,156,4,90,.75); v=c*(.72+.62*(st-.2))[...,None]*(1-.55*cr)[...,None]*(.93+.14*fine)[...,None]; v=v*(1-.42*fl[...,None])+np.array([.42,.33,.25])*.25*fl[...,None]; gx,gy=slope(-cr*2.6-fl*1.8,1.1); x,y=bend(load('PaintedPlaster017','NormalGL'),gx,gy); put('plaster',v,np.stack([x,y,np.clip(grey(load('PaintedPlaster017','Roughness'))+.15*fl,0,1)],-1),(78,74))
for name,src in (('cobble','PavingStones119'),('rubble','Bricks075A'),('rock','Rock035'),('crag','Rock031'),('mud','Ground109'),('planks','Planks012'),('boards','Planks023B')): height(name,grey(load(src,'Displacement')))
# Grain for everything seen from close by: red and green bend the surface, blue lightens and darkens it.
n=512; a,b=worley(n,46,161); g=fbm(n,162,5,24,.8); s=scratches(163,240,12,120,n); p=np.clip((fbm(n,164,4,44,.7)-.6)*8,0,1); h=(g-.5)*2.4+np.clip((b-a),0,.5)*.7-p*1.1-s*.35; gx,gy=slope(h,.9); l=1/np.sqrt(gx*gx+gy*gy+1); t=(g-.5)*1.5+(fbm(n,165,5,3)-.5)*.7-p*.35+s*.12; t=t-t.mean(); Image.fromarray((np.clip(np.stack([-gx*l*.5+.5,gy*l*.5+.5,.5+t*.8],-1),0,1)*255).astype(np.uint8)).save(T+'grain.webp',quality=80,method=6)
