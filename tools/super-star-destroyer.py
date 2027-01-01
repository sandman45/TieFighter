"""Builds the Super Star Destroyer (webGL/models/executor/executor.glb), ours from
nothing: nose to -Z, 100 long, plated with the ISD's tiles, which it takes from
the model as it is now (IN). Prints its engines as backdropModels.js has them
(a glow goes 0.003 deeper, inside its bell). From the repo root:

    blender -b --factory-startup --python tools/super-star-destroyer.py -- IN.glb OUT.glb
"""
import bpy,bmesh,sys,tempfile,json,struct,os,random,math,numpy as np
from mathutils import Vector,Matrix
from mathutils.bvhtree import BVHTree
old,out=sys.argv[sys.argv.index('--')+1:][:2]; W=tempfile.mkdtemp(prefix='executor-'); random.seed(7)
b=open(old,'rb').read(); n=struct.unpack_from('<I',b,12)[0]; g=json.loads(b[20:20+n]); pic={}
for k,i in enumerate(g['images']):
    v=g['bufferViews'][i['bufferView']]; a=28+n+v.get('byteOffset',0); p=W+'/tex%d.jpg'%k; open(p,'wb').write(b[a:a+v['byteLength']]); pic[k]=p
tex=lambda m:[g['textures'][t]['source'] for t in m]
bpy.ops.wm.read_factory_settings(use_empty=True); bm=bmesh.new(); u=random.uniform
tag=bm.faces.layers.int.new('part'); PARTS=['plain','deck','belly','floor','top','trench','bay','under','spine','bell','dome']
def plane(a,b,c):
    a,b,c=map(Vector,(a,b,c)); n=(b-a).cross(c-a); return lambda x,y:a.z-(n.x*(x-a.x)+n.y*(y-a.y))/n.z
# Everything here is measured by eye from photographs of the film's own model.
# Half the outline: a long arrowhead, cut in behind, and a broad tail, nearly
# parallel-sided, ending in a shallow point
NOSE,WIDE,NOTCH,TAIL=(.3,50),(16.2,-20.4),(7.7,-23.3),(5.9,-47.4); RIDGE,LAST=(0,-26),(0,-50)
front=plane((0,50,.3),(*RIDGE,3.5),(*WIDE,.2)); tail=plane((*RIDGE,3.5),(*LAST,4.0),(*NOTCH,front(*NOTCH)))
joint=lambda x:RIDGE[1]+(NOTCH[1]-RIDGE[1])*abs(x)/NOTCH[0]
deckz=lambda x,y:(front if y>joint(x) else tail)(abs(x),y)
# the city's outline, a smaller arrowhead sunk in the deck
X=(3.75,joint(3.75)); CITY=[(0,28),(.9,27.2),(7.4,-15.2),(4.2,-20.6),X,(2.3,-39.6),(0,-41.2)]; SUNK=.6
def reach(y):
    for (x0,y0),(x1,y1) in zip(CITY,CITY[1:]):
        if y1<=y<=y0: return x0+(x1-x0)*(y0-y)/(y0-y1)
    return 0
def solid(faces,part='plain',out=True):
    at={}; made=[]
    for f in faces:
        v=[]
        for p in f:
            k=tuple(round(c,4) for c in p)
            if k not in at: at[k]=bm.verts.new(p)
            if at[k] not in v: v.append(at[k])
        if len(v)>2: made.append(bm.faces.new(v)); made[-1][tag]=PARTS.index(part)
    if out: bmesh.ops.recalc_face_normals(bm,faces=made)
    return made
def sheet(points,z,part,up):     # one flat (or gently folded) face and its mirror, facing up or down
    for s in (1,-1):
        f=solid([[(s*x,y,z(x,y)) for x,y in points]],part,False)[0]; f.normal_update()
        if (f.normal.z>0)!=up: f.normal_flip()
def skirt(points,z0,z1,part,inward=False):   # a wall down from z0 to z1 along a line and its mirror, facing away from the ship's middle line
    for s in (1,-1):
        for (x0,y0),(x1,y1) in zip(points,points[1:]):
            f=solid([[(s*x0,y0,z0(x0,y0)),(s*x1,y1,z0(x1,y1)),(s*x1,y1,z1(x1,y1)),(s*x0,y0,z1(x0,y0))]],part,False)
            if not f: continue
            f=f[0]; f.normal_update(); out=Vector((s*(y0-y1),x1-x0,0))
            if (f.normal.dot(out)>0)==inward: f.normal_flip()
down=lambda z,d:(lambda x,y:z(x,y)-d)
# decks, with the city's pit in them
sheet([(0,50),NOSE,WIDE,NOTCH,X,CITY[3],CITY[2],CITY[1],CITY[0]],front,'deck',True); sheet([NOTCH,TAIL,LAST,CITY[6],CITY[5],X],tail,'deck',True)
sheet([*CITY[:5],RIDGE],down(front,SUNK),'floor',True); sheet([RIDGE,X,CITY[5],CITY[6]],down(tail,SUNK),'floor',True)
skirt(CITY,deckz,down(deckz,SUNK),'plain',True)
# the edge: a trench all the way round
def rim(points,inner,z,cuts):
    a,b,c=cuts; pick=dict(zip(inner,points)); zi=lambda x,y:z(*pick[(x,y)])
    skirt(points,z,down(z,a),'plain'); skirt(inner,down(zi,a),down(zi,b),'trench'); skirt(points,down(z,b),down(z,c),'plain')
    for s in (1,-1):
        for i in range(len(points)-1):
            for d,up in ((a,False),(b,True)):
                f=solid([[(s*x,y,zz) for (x,y),zz in ((points[i],z(*points[i])-d),(points[i+1],z(*points[i+1])-d),(inner[i+1],zi(*inner[i+1])-d),(inner[i],zi(*inner[i])-d))]],'plain',False)[0]
                f.normal_update()
                if (f.normal.z>0)!=up: f.normal_flip()
rim([(0,50),NOSE,WIDE,NOTCH],[(0,48.6),(.2,48.5),(15.75,-20.1),(7.5,-22.9)],front,(.36,.74,1.1))
rim([NOTCH,TAIL,LAST],[(7.4,-23.2),(5.6,-47.2),(0,-49.7)],tail,(.3,.66,.95))
# the keel, smooth, with the two engine bays cut in from behind
K=(0,-18.6,-3.1); keel=plane((0,50,front(0,50)-1.1),(*WIDE,front(*WIDE)-1.1),K); edge=lambda x:WIDE[1]+(NOTCH[1]-WIDE[1])*(WIDE[0]-x)/(WIDE[0]-NOTCH[0])
BAY=[(13.6,edge(13.6)),(12.7,-15.4),(9.9,-11),(8.3,-11),(4.9,-15.6),(3.1,-18.6),(0,-18.6)]
sheet([(0,50),NOSE,WIDE,*BAY],keel,'belly',False); roof=down(front,.95)
skirt(BAY,keel,roof,'bay',False); sheet([*BAY,RIDGE,NOTCH],roof,'bay',False); sheet([RIDGE,NOTCH,TAIL,LAST],down(tail,.95),'under',False)
def hexa(p,part='plain'): return solid([[p[i] for i in q] for q in ((3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7))],part)
def block(x,y,zz,low_=1.0,part='plain'):      # a box between ranges; low_: how much of its width is left at the bottom
    c,h=(x[0]+x[1])/2,(x[1]-x[0])/2; return hexa([(c+s*h*(low_ if b==0 else 1),y[a],zz[b]) for b in (0,1) for s,a in ((-1,0),(1,0),(1,1),(-1,1))],part)
def drum(x,y,rings,n=10,part='plain'):   # a stack of rings, (radius, height) from the bottom
    r=[[(x+q*math.cos(a*6.28318/n),y+q*math.sin(a*6.28318/n),h) for a in range(n)] for q,h in rings]
    solid([[a[i],a[(i+1)%n],b[(i+1)%n],b[i]] for a,b in zip(r,r[1:]) for i in range(n)]+[r[0],r[-1]],part)
# loose plates: boxes put in at the end, each with its own shade (`full`: seen from below too)
boxes=[]
def plate(x,y,z,full=False,hide=-1,open_=False): boxes.append(([(x[i],y[j],zz) for zz in z for i,j in ((0,0),(1,0),(1,1),(0,1))],full,hide,open_))   # hide: a side (front, right, back, left) that is never seen
LAYER=.115
def strata(x,half,y0,y1,z0,z1,full=False,taper=.0):
    """A ridge along the ship as the film's are: a core, and up both its sides thin
    plates one over another, each run of them broken and jutting by its own amount."""
    block((x-half*.8,x+half*.8),(y0,y1),(z0,z1-.02),1,'spine' if full else 'top'); n=max(2,round((z1-z0)/LAYER))
    for k in range(n):
        z=z0+(z1-z0)*k/n; w=half*(1-taper*k/n)
        for s in (-1,1):
            y=y0-u(0,.15)
            while y<y1:
                l=u(.25,1.3); out=w*.86+u(0,.16)*(1 if k%2 else .6); a,b=sorted((x+s*w*.6,x+s*out)); plate((a,b),(y,min(y+l-.02,y1+.12)),(z,z+(z1-z0)/n*u(.45,.8)),full,3 if s>0 else 1); y+=l
        for e,s in ((y0,-1),(y1,1)):
            a=x-w*.8
            while a<x+w*.8: l=u(.15,.5); q=sorted((e-s*.1,e+s*u(.03,.16))); plate((a,min(a+l,x+w*.85)),q,(z,z+(z1-z0)/n*.6),full,2 if s<0 else 0); a+=l
# the city: ridges along the ship with canyons between, higher toward the bridge
def high(x,y): return (.2+.72*max(0,min(1,(30-y)/48))*(1-.72*abs(x)/7.4))*(1 if y>-22 else .7)
def dish(x,y,z,r):     # a round turret or dish, as stand all over the film's city
    k=random.random()
    if k<.5: drum(x,y,[(r*.8,z-.1),(r*.8,z+r*.5),(r,z+r*.5),(r,z+r*.8),(r*.62,z+r*.8),(r*.55,z+r*1.15)])
    elif k<.8: drum(x,y,[(r*.5,z-.1),(r*.5,z+r*1.2),(r,z+r*1.3),(r,z+r*1.6),(r*.7,z+r*1.6),(r*.6,z+r*1.4)],8)
    else: drum(x,y,[(r,z-.1),(r,z+r*.35),(r*.8,z+r*.75),(r*.4,z+r*.95)],8)
TOWER=-19.6
for lane,(x,half) in enumerate(((0,.74),(1.72,.56),(3.12,.5),(4.4,.44),(5.5,.36),(6.4,.24))):
    for s in ((1,) if lane==0 else (-1,1)):
        y=27.4-u(0,.6)
        while y>-40.6:
            l=u(1.6,6.5); a=max(y-l,-40.9); h=u(.6,1.3)
            # drawn back to where the outline has room for it
            while a<y and min(reach(y),reach(a),*(reach(q) for q in (-20.6,) if a<q<y),99)<x+half+.02:
                if reach(y)<reach(a): y-=.25
                else: a+=.25
            if y-a>.7:
                b=min(deckz(x,y),deckz(x,a))-SUNK; top=max(deckz(x,y),deckz(x,a))*.5+(b+SUNK)*.5+high(x,(y+a)/2)*h
                wide=half*u(.78,1.12); strata(s*x+u(-.06,.06),wide,a,y,b,top)
                m=a+.3
                while m<y-.3:    # what stands on top of it
                    q=u(.3,1.3); k=random.random(); w=half*u(.35,.8)
                    if k<.76:
                        z=top
                        for _ in range(random.choice((1,2,2,3))): t=u(.04,.1); plate((s*x-w,s*x+w*u(.6,1)),(m,min(m+q,y)),(z-.03,z+t)); z+=t; w*=u(.55,.85); m+=q*.08; q*=.75
                    elif k<.87: dish(s*x+u(-.3,.3)*half,m+.15,top,half*u(.2,.42)); q=.45
                    else:
                        for e in range(4): plate((s*x-w,s*x+w),(m+e*.12,m+e*.12+.06),(top-.03,top+.1))
                    m+=q+u(0,.25)
                y=a-u(.06,.3)
            else: y=min(y,a+.3)-.5
    # bridges over the canyon beside this lane, and pipes along its bottom
    if lane:
        for s in (-1,1):
            for _ in range(5-lane//2):
                y=u(-34,22) if lane<2 else u(-14,20-lane*7)
                if reach(y)>x+half: z=deckz(x,y)+high(x,y)*.55; block(sorted((s*(x-half-.5),s*(x-half+.2))),(y,y+u(.12,.5)),(z,z+.12))
            for k in range(2):
                y0=max(-38,-14 if lane>1 else -38); y1=27.2-(x-half)*6.5-2
                if y1>y0+4:
                    for q in range(8): a,b=(y0+(y1-y0)*e/8 for e in (q,q+1)); xx=x-half-.1-k*.16; z=min(deckz(xx,a),deckz(xx,b))-SUNK+.02; plate(sorted((s*xx,s*(xx+.07))),(a,b),(z,z+.16))
for k in range(900):
    y=u(-40,26.5); c=reach(y); x=c*u(.05,1)**.6; w,l=u(.06,.24),u(.3,1.5)
    if x+w<c and min(reach(y-l),reach(y+l))>x: z=min(deckz(x-w,y-l),deckz(x+w,y+l),deckz(x,y-l)); t=u(.25,1)*(SUNK+.35*high(x,y)); s=random.choice((-1,1)); plate((s*x-w,s*x+w),(y-l/2,y+l/2),(z-SUNK,z-SUNK+t)); plate((s*x-w*.6,s*x+w*1.25),(y-l*.4,y+l*.3),(z-SUNK+t*.5,z-SUNK+t*.68))
# the jagged hem where deck meets city, and the plates trailing off down the tail
for (x0,y0),(x1,y1) in zip(CITY,CITY[1:]):
    L=math.hypot(x1-x0,y1-y0)
    for s in (-1,1):
        for row in range(3):
            t=0
            while t<L:
                w,l=u(.14,.42),u(.2,.8); k=t/L; off=(row*.22+u(-.12,.16)); nx,ny=(y0-y1)/L,(x1-x0)/L; x=x0+(x1-x0)*k+nx*off; y=y0+(y1-y0)*k+ny*off; z=max(deckz(x-w/2,y),deckz(x+w/2,y)); plate((s*x-w/2,s*x+w/2),(y-l/2,y+l/2),(z-.16,z+(.1-.03*row)*u(.5,1)),open_=row>0); t+=(w if abs(y1-y0)<abs(x1-x0) else l)*.8
for k in range(210):
    t=random.random()**1.6; y=-41-7*t; x=random.gauss(0,1)*(1.5*(1-t)**2+.16); w,l=u(.1,.4),u(.15,.7); z=deckz(x,y); plate((x-w/2,x+w/2),(y-l/2,y+l/2),(z-.1,z+u(.03,.1)*(1.3-t)),open_=True)
# the bridge: a jagged pyramid, and on it the neck and the head of a Star Destroyer, leaning forward
b=deckz(0,TOWER)+high(0,TOWER)*.75
for k in range(9):
    w,l,z=1.75-k*.145,2.0-k*.17,b+k*.1; block((-w*.9,w*.9),(TOWER-l*.95,TOWER+l*.85),(z-.1,z+.09))
    for s in (-1,1):
        y=TOWER-l
        while y<TOWER+l*.85: q=u(.15,.5); plate(sorted((s*w*.7,s*(w+u(-.06,.16)))),(y,y+q-.02),(z,z+.065)); y+=q
        x=-w
        while x<w: q=u(.12,.45); e=TOWER+(l*.85 if s>0 else -l*.95); plate((x,min(x+q-.02,w)),sorted((e-s*.2,e+s*u(0,.15))),(z,z+.065)); x+=q
b+=.88; H=TOWER+.42       # the head's middle, ahead of the neck's foot
hexa([(-.42,TOWER-.5,b),(.42,TOWER-.5,b),(.42,TOWER+.35,b),(-.42,TOWER+.35,b),(-.3,H-.28,b+.62),(.3,H-.28,b+.62),(.3,H+.22,b+.62),(-.3,H+.22,b+.62)])
for s in (-1,1):
    hexa([(s*q,y,z) for q,y,z in ((.4,TOWER-.3,b),(.5,TOWER-.3,b),(.5,TOWER+.15,b),(.4,TOWER+.15,b),(.28,H-.14,b+.6),(.36,H-.14,b+.6),(.36,H+.1,b+.6),(.28,H+.1,b+.6))])
def head(w0,w1,w2,z0,z1,z2,y0,y1):    # six-sided from the front, its face raked
    front_=[(-w0,z0),(w0,z0),(w1,z1),(w2,z2),(-w2,z2),(-w1,z1)]; n=6; rake=lambda z:(z-z0)*.28
    f=[(x,y1+rake(z),z) for x,z in front_]; r=[(x*.93,y0+rake(z)*.6,z) for x,z in front_]; solid([f,r]+[[f[i],f[(i+1)%n],r[(i+1)%n],r[i]] for i in range(n)])
z=b+.5; head(.72,1.0,.86,z,z+.16,z+.42,H-.3,H+.3); head(.62,.7,.6,z+.42,z+.47,z+.52,H-.22,H+.3)
for zz,w in ((.1,.8),(.2,.92),(.3,.86)):    # the lit decks across its face
    x=-w
    while x<w-.05: q=u(.08,.22); plate((x,min(x+q-.03,w)),(H+.2,H+.325+zz*.28),(z+zz,z+zz+.045),True); x+=q
block((-.3,.3),(H-.12,H+.3),(z+.5,z+.58)); block((-.13,.13),(H-.1,H+.16),(z+.56,z+.68)); block((-.24,.24),(H+.0,H+.05),(z+.68,z+.72)); block((-.025,.025),(H,H+.05),(z+.68,z+.86))
for s in (-1,1):
    drum(s*.66,H+.06,[(.13,z+.38),(.13,z+.5),(.09,z+.5),(.09,z+.6)]); g0=len(bm.faces)
    v=bmesh.ops.create_icosphere(bm,subdivisions=2,radius=.155,matrix=Matrix.Translation((s*.66,H+.06,z+.7)))['verts']
    for f in {f for q in v for f in q.link_faces}: f[tag]=PARTS.index('dome')
# the thirteen engines, of four sizes: three great ones under the tail, a pair each
# side where it joins, and three each side deep in the bays
ENGINES=[(0,-36.2,.15,1.0),*[(s*2.75,-36.2,.75,1.0) for s in (-1,1)],*[(s*x,-25.3,zz,r) for s in (-1,1) for x,zz,r in ((4.75,.55,.66),(6.75,.5,.84))],*[(s*x,-18.2,zz,r) for s in (-1,1) for x,zz,r in ((7.2,-1.0,.62),(9.15,-.95,.76),(11.1,-.9,.6))]]
def bell(x,y,zz,R,n=26):     # from the throat out to the lip, then forward along the outside
    prof=[(0,1.5),(.3,1.45),(.34,1.25),(.5,1.2),(.9,.02),(.96,-.03),(1,.03),(.93,1.25),(1.02,1.3),(1.1,1.4),(1.1,1.75),(1.0,1.85),(1.0,2.6),(1.05,2.65),(1.05,2.85),(.94,2.9),(.9,3.9),(.55,4.5),(0,4.6)]
    rings=[[(x+r*R*math.cos(a*6.28318/n),y+d*R,zz+r*R*math.sin(a*6.28318/n)) for a in range(n)] for r,d in prof]
    solid([[a[i],a[(i+1)%n],b[(i+1)%n],b[i]] for a,b in zip(rings,rings[1:]) for i in range(n)],'bell')
    for a in range(12):       # ribs along the barrel
        t=a*.5236; c,d=math.cos(t)*R*1.02,math.sin(t)*R*1.02; plate((x+c-.045,x+c+.045),(y+1.9*R,y+2.58*R),(zz+d-.045,zz+d+.045),True)
for q in ENGINES: bell(*q)
def hang(x,zz,y0,y1,w):     # what an engine hangs by
    top=min(deckz(x,y0),deckz(x,y1))-.8; block((x-w,x+w),(y0,y1),(zz,top),1,'spine')
for x,y,zz,R in ENGINES: hang(x,zz+R*.3,y+2.9*R,y+5.2*R,R*.8); hang(x,zz+R*.6,y+2*R,y+3.2*R,R*.45)
# the spine: layered machinery from the keel's end to the great engines, a round hatch in it
strata(0,2.1,-32.4,-18.2,-.9,2.3,True); strata(0,1.45,-31.2,-17.6,-1.75,-.9,True); strata(0,.9,-27,-17.9,-2.5,-1.7,True)
for s in (-1,1):
    strata(s*2.5,.55,-31.4,-19,-.2,2.0,True); strata(s*3.3,.35,-27.5,-17.5,.1,1.9,True)
    hexa([(s*x,y,z) for z in (.5,2.6) for x,y in ((1.9,-31.6),(3.6,-33.4),(4.5,-33.0),(2.9,-29.5))],'spine')   # swept struts to the outer two
drum(0,-29.6,[(1.15,-2.02),(1.15,-1.7)],8,'spine'); drum(0,-29.6,[(.8,-2.12),(.8,-1.9)],20); drum(0,-29.6,[(.45,-2.2),(.62,-2.05)],20)
# stepped conduits bending out from the spine to the bays
for s in (-1,1):
    for k in range(4):
        o=k*.42; zt=-.35-.16*(3-abs(k-1.5)*2)/3
        path=[(3.3,-24.4+o*.6),(4.6+o*.2,-22.6+o),(5.9,-19.0+o*1.3),(6.0,-15.2+o*.6)]
        for (x0,y0),(x1,y1) in zip(path,path[1:]):
            L=math.hypot(x1-x0,y1-y0); nx,ny=(y0-y1)/L*.15,(x1-x0)/L*.15
            hexa([(s*x,y,z) for z in (zt-k*.05,1.6) for x,y in ((x0-nx,y0-ny),(x1-nx,y1-ny),(x1+nx,y1+ny),(x0+nx,y0+ny))],'spine')
# under the tail: its raised frame, nested angular ridges behind the engines, two pits, a rib and the last slope
ut=lambda x,y:tail(abs(x),y)-.95
def bar(p,q,w,h,part='plain'):
    (x0,y0),(x1,y1)=p,q; L=math.hypot(x1-x0,y1-y0); nx,ny=(y0-y1)/L*w/2,(x1-x0)/L*w/2
    hexa([(x,y,ut(x,y)+d) for d in (-h,.1) for x,y in ((x0-nx,y0-ny),(x1-nx,y1-ny),(x1+nx,y1+ny),(x0+nx,y0+ny))],part)
for s in (-1,1):
    bar((s*7.1,-24.5),(s*5.45,-46.9),.55,.16); bar((s*5.5,-46.9),(0,-49.4),.5,.16); bar((s*5.5,-44.8),(0,-45.9),.28,.3)
    for k in range(4): w=.9+k*.55; d=k*.42; bar((s*w*.55,-39.6-d),(0,-39.6-d),.3,.5-k*.09); bar((s*w,-38.5-d*.6),(s*w*.55,-39.6-d),.3,.5-k*.09); bar((s*w,-36),(s*w,-38.5-d*.6),.3,.5-k*.09)
    for p,q in (((.5,-42.2),(2.9,-42.2)),((.5,-44.4),(3.3,-44.4)),((.5,-42.2),(.5,-44.4)),((2.9,-42.2),(3.3,-44.4))): bar((s*p[0],p[1]),(s*q[0],q[1]),.22,.34)
# hangars and bays in the keel: rims standing proud of it, and the docking bay's ribs
for y0,y1,w in ((-9.5,-2,1.5),(5,9,1.0),(15,18,.7)):
    zz=keel(0,(y0+y1)/2)
    for x in ((-w-.2,-w),(w,w+.2)): block(x,(y0,y1),(zz-.16,zz+1))
    for y in ((y0-.2,y0),(y1,y1+.2)): block((-w-.2,w+.2),y,(zz-.16,zz+1))
    for k in range(int((y1-y0)/.5)): plate((-w,w),(y0+k*.5+.1,y0+k*.5+.2),(zz-.06,zz+.3),True)
# the bays' rims, and a strip of machinery let into the corner of each wing
for s in (-1,1):
    for (x0,y0),(x1,y1) in zip(BAY[:-1],BAY[1:-1]):
        L=math.hypot(x1-x0,y1-y0); nx,ny=(y0-y1)/L*.12,(x1-x0)/L*.12
        hexa([(s*x,y,keel(x,y)+d) for d in (-.1,.2) for x,y in ((x0-nx,y0-ny),(x1-nx,y1-ny),(x1+nx,y1+ny),(x0+nx,y0+ny))])
    for _ in range(150):
        r,t=sorted((random.random(),random.random())); p=[(14.3,-20.2),(15.5,-19.9),(13.5,-14.2)]; x,y=(p[0][i]*r+p[1][i]*(t-r)+p[2][i]*(1-t) for i in (0,1)); w,l=u(.05,.2),u(.1,.5); z=keel(x,y); plate((s*x-w,s*x+w),(y-l/2,y+l/2),(z-u(.03,.1),z+.15),True)
bmesh.ops.triangulate(bm,faces=bm.faces)
hull=BVHTree.FromBMesh(bm); pools={}
for f in bm.faces: pools.setdefault(PARTS[f[tag]],[]).append((f.calc_area(),f.normal.copy(),[v.co.copy() for v in f.verts]))
print({q:(len(l),round(sum(f[0] for f in l))) for q,l in pools.items()})
def lay(pool,count,size,sink=.02,slack=.05,keep=None):
    l=[f for f in pools.get(pool,[]) if f[0]>.003 and (keep is None or keep(f[1]))]; w=[f[0] for f in l]; done=tries=0
    while done<count and tries<count*12:
        tries+=1; a,nn,t=random.choices(l,w)[0]; r,s=random.random(),random.random()
        if r+s>1: r,s=1-r,1-s
        p=t[0]+(t[1]-t[0])*r+(t[2]-t[0])*s; long_,wide,high_=size()
        y=Vector((0,1,0))-nn*nn.y if abs(nn.y)<.9 else Vector((1,0,0))-nn*nn.x; y.normalize(); x=y.cross(nn)
        ok=True
        for i,j in ((-1,-1),(1,-1),(1,1),(-1,1)):
            h=hull.ray_cast(p+x*i*wide/2+y*j*long_/2+nn*.3,-nn)
            if h[0] is None or abs(h[3]-.3)>slack: ok=False; break
        if not ok: continue
        boxes.append(([p+x*i*wide/2+y*j*long_/2+nn*z for z in (-sink,high_) for i,j in ((-1,-1),(1,-1),(1,1),(-1,1))],False,-1,pool in ('deck','belly'))); done+=1
    print(pool,done)
# decks as the film's: plates hardly thicker than their lines, and only a few small boxes
lay('deck',1700,lambda:(u(.3,2.6)*u(.4,1),u(.1,.7),u(.003,.012))); lay('deck',380,lambda:(u(.1,.3),u(.06,.16),u(.03,.07)))
lay('belly',800,lambda:(u(.4,2.6),u(.15,.8),u(.004,.014))); lay('belly',160,lambda:(u(.1,.4),u(.06,.2),u(.03,.08)))
lay('floor',1500,lambda:(u(.15,.9),u(.06,.26),u(.05,.28)),.03,.2); lay('top',1100,lambda:(u(.08,.4),u(.05,.16),u(.03,.12)),.03,.1,lambda n:n.z>.7)
lay('trench',1500,lambda:(u(.1,.7),u(.05,.16),u(.08,.3)),.02,.06)
lay('bay',2000,lambda:(u(.15,1.1),u(.08,.4),u(.05,.32)),.03,.2); lay('spine',1200,lambda:(u(.12,.7),u(.06,.28),u(.04,.16)),.03,.1)
lay('under',2000,lambda:(u(.15,1.3),u(.07,.34),u(.03,.16)),.03,.2)
# long edges cut, so that the shading worked out at the corners has somewhere to go
for _ in range(6):
    e=[e for e in bm.edges if e.calc_length()>2.2]
    if not e: break
    bmesh.ops.subdivide_edges(bm,edges=e,cuts=1); bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>3])
bmesh.ops.dissolve_degenerate(bm,edges=bm.edges,dist=1e-4); bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>3])
seen=set(); twice=[]
for f in bm.faces:
    q=frozenset(f.verts)
    (twice.append(f) if q in seen else seen.add(q))
bmesh.ops.delete(bm,geom=twice,context='FACES'); print('doubled',len(twice)); bm.faces.ensure_lookup_table()
nh=len(bm.faces)
of=[]
for k,(c,full,hide,_) in enumerate(boxes):
    v=[bm.verts.new(p) for p in c]
    for q in [(4,5,6,7)]+[w for e,w in enumerate(((0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7))) if e!=hide]+([(3,2,1,0)] if full else []): bm.faces.new([v[i] for i in q]); of.append(k)
bm.normal_update(); uv=bm.loops.layers.uv.new('UVMap'); T=1.9
shade=np.ones(len(bm.faces),np.float32); open_=np.zeros(len(bm.faces),bool)
for i,f in enumerate(bm.faces):
    part=of[i-nh] if i>=nh else -1; nn=f.normal; smooth=part<0 and PARTS[f[tag]] in ('bell','dome'); f.material_index=0 if abs(nn.z)>.6 or smooth else 1; f.smooth=PARTS[f[tag]]=='dome' and part<0; plain=boxes[part][3] if part>=0 else PARTS[f[tag]] in ('deck','belly')
    if plain: f.material_index=2; open_[i]=True
    rng=random.Random(part); du,dv,swap=(rng.random(),rng.random(),rng.random()<.5) if part>=0 else (0,0,False)
    shade[i]=(rng.uniform(.84,1) if plain else rng.uniform(.72,.97)) if part>=0 else (1 if plain or smooth else .8)
    for l in f.loops:
        c=l.vert.co
        if abs(nn.z)>.6: t=1.25 if f.material_index==2 else T; q=(c.y/t,c.x/t) if swap else (c.x/t,c.y/t)
        else: q=((c.y if abs(nn.x)>=abs(nn.y) else c.x)/T,c.z/T*2)
        l[uv].uv=(q[0]+du,q[1]+dv)
me=bpy.data.meshes.new('EXECUTOR'); bm.to_mesh(me); print('BROKEN',me.validate(verbose=True)); ship=bpy.data.objects.new('EXECUTOR',me); bpy.context.collection.objects.link(ship); None
def material(name,m):
    t=[x['source'] for x in g['textures']]; r=bpy.data.materials.new(name); r.use_nodes=True; N,L=r.node_tree.nodes,r.node_tree.links; p=next(x for x in N if x.type=='BSDF_PRINCIPLED')
    def im(i,data=False):
        x=N.new('ShaderNodeTexImage'); x.image=bpy.data.images.load(pic[t[i]],check_existing=True)
        if data: x.image.colorspace_settings.name='Non-Color'
        return x.outputs['Color']
    L.new(im(m['pbrMetallicRoughness']['baseColorTexture']['index']),p.inputs['Base Color'])
    nm=N.new('ShaderNodeNormalMap'); L.new(im(m['normalTexture']['index'],True),nm.inputs['Color']); L.new(nm.outputs[0],p.inputs['Normal'])
    if 'emissiveTexture' in m: L.new(im(m['emissiveTexture']['index']),p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value=1
    p.inputs['Metallic'].default_value=.1; p.inputs['Roughness'].default_value=.75; return r
for m in g['materials'][:2]: me.materials.append(material(m['name'],m))
# the open decks and belly: the same plating, paler and with its blotches faded, as the film's are
m=g['materials'][0]; hull_=material('Hull',m); x=next(x for x in hull_.node_tree.nodes if x.type=='TEX_IMAGE' and x.image.colorspace_settings.name!='Non-Color'); img=x.image.copy(); n_=np.empty(len(img.pixels),np.float32); img.pixels.foreach_get(n_); n_=n_.reshape(-1,4)
hi=np.percentile(n_[:,:3],90,axis=0); n_[:,:3]=np.clip(hi*1.06-(hi-n_[:,:3])*.42,0,1); pale=bpy.data.images.new('hull',*img.size); pale.pixels.foreach_set(n_.ravel()); pale.filepath_raw=W+'/hull.jpg'; pale.file_format='JPEG'; pale.save(); x.image=bpy.data.images.load(W+'/hull.jpg'); me.materials.append(hull_)
col=me.color_attributes.new('Color','FLOAT_COLOR','CORNER'); me.color_attributes.active_color=col
s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.samples=24; s.world=bpy.data.worlds.new('w'); s.world.light_settings.distance=1.1
bpy.context.view_layer.objects.active=ship; ship.select_set(True); s.render.bake.target='VERTEX_COLORS'; bpy.ops.object.bake(type='AO')
a=np.empty(len(col.data)*4,np.float32); col.data.foreach_get('color',a); a=a.reshape(-1,4); print('AO mean',a[:,0].mean()); light=a[:,0].copy()
which=np.empty(len(me.polygons),np.int32); me.polygons.foreach_get('loop_total',which); tint=np.repeat(shade,which)
a[np.repeat(open_,which),:3]=.8      # the corners of the big open faces lie under plates: no shading from those
a[:,:3]=((.2+.8*np.clip(a[:,:1],0,1)**.85)*tint[:,None]); a[:,3]=1; col.data.foreach_set('color',a.ravel())
# sides of plates that no light reaches at all are buried in others: left out
start=np.empty(len(which),np.int32); me.polygons.foreach_get('loop_start',start); lit=np.maximum.reduceat(light,start)
bm=bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); gone=[bm.faces[i] for i in range(nh,len(which)) if lit[i]<.004]; print('buried',len(gone),'of',len(which))
bmesh.ops.delete(bm,geom=gone,context='FACES'); bm.to_mesh(me); bm.free()
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',export_yup=True,export_image_format='AUTO',export_vertex_color='ACTIVE',export_all_vertex_colors=False)
# packed: normals in bytes (KHR_mesh_quantization) and shades in bytes, a third off the file
b=open(out,'rb').read(); n=struct.unpack_from('<I',b,12)[0]; g=json.loads(b[20:20+n]); data=b[28+n:]; parts=[]; at=0
small={q['attributes'][k]:k for m in g['meshes'] for q in m['primitives'] for k in ('NORMAL','COLOR_0')}; view={g['accessors'][i]['bufferView']:(i,k) for i,k in small.items()}
for k,v in enumerate(g['bufferViews']):
    d=data[v.get('byteOffset',0):][:v['byteLength']]
    if k in view:
        i,what=view[k]; c=g['accessors'][i]
        if what=='NORMAL': x=np.frombuffer(d,np.float32).reshape(-1,3); y=np.zeros((len(x),4),np.int8); y[:,:3]=np.round(x*127); c.update(componentType=5120,normalized=True); v['byteStride']=4
        else: assert c['componentType']==5123 and c['type']=='VEC4'; y=(np.frombuffer(d,np.uint16)>>8).astype(np.uint8); c.update(componentType=5121,normalized=True)
        c.pop('min',None); c.pop('max',None); d=y.tobytes()
    v['byteOffset']=at; v['byteLength']=len(d); d+=b'\0'*(-len(d)%4); parts.append(d); at+=len(d)
g['buffers'][0]['byteLength']=at; g['extensionsUsed']=sorted({*g.get('extensionsUsed',[]),'KHR_mesh_quantization'}); g['extensionsRequired']=sorted({*g.get('extensionsRequired',[]),'KHR_mesh_quantization'})
j=json.dumps(g,separators=(',',':')).encode(); j+=b' '*(-len(j)%4); open(out,'wb').write(struct.pack('<4sII',b'glTF',2,28+len(j)+at)+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',at,b'BIN\0')+b''.join(parts))
Q=np.array([v.co for v in me.vertices]); lo2,hi2=Q.min(0),Q.max(0); S=hi2-lo2; mid=(lo2+hi2)/2
for x,y,zz,R in ENGINES:
    if x>=0: print('ENGINE u %.3f v %.3f r %.4f d %.3f'%(x/S[0],(zz-mid[2])/S[2],.7*R/S[0],(y-lo2[1])/S[1]))
print('SIZE',S.round(2),'TRIS',sum(len(p.vertices)-2 for p in me.polygons),'BYTES',os.path.getsize(out))
