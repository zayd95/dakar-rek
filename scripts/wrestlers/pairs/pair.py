"""Two wrestlers as real weights. Game axes: y up, A at -z looking +z, B at +z looking -z. Everything a director gives is a wish: springs of limited strength; holds, gravity, sand and the two bodies touching decide the rest."""
import mujoco, numpy as np, json, base64, sys
from fastq import R
from scipy.interpolate import PchipInterpolator
from rig import load
G,_,RIGB=load()
for _b in RIGB.values(): _b['q']=R.from_quat(_b['q'].as_quat())
def cross(a,b): return np.array((a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]))
def norm(a): return float(a[0]*a[0]+a[1]*a[1]+a[2]*a[2])**.5
ORDER=['hips','spine','chest','neck','head','shoulder.L','upper_arm.L','forearm.L','hand.L','shoulder.R','upper_arm.R','forearm.R','hand.R','thigh.L','shin.L','foot.L','thigh.R','shin.R','foot.R']
# share of his weight, and the shapes (local to each bone: x,y,z; y runs along a limb)
MASS={'hips':.15,'spine':.13,'chest':.19,'neck':.015,'head':.065,'shoulder':.02,'upper_arm':.028,'forearm':.018,'hand':.007,'thigh':.115,'shin':.045,'foot':.015}
def geoms(n,fat):
    k=n.split('.')[0]; s=1 if n.endswith('L') else -1
    cap=lambda a,b,r:('capsule',f'fromto="{" ".join(map(str,a))} {" ".join(map(str,b))}" size="{r*fat:.3f}"')
    if k=='hips': return [cap((-.06,-.02,-.015),(.06,-.02,-.015),.11)]
    if k=='spine': return [cap((-.07,.06,.005),(.07,.06,.005),.115)]
    if k=='chest': return [cap((-.10,.06,.0),(.10,.06,.0),.125)]
    if k=='neck': return [cap((0,.0,0),(0,.09,.01),.062)]
    if k=='head': return [cap((0,.07,.0),(0,.13,.02),.09)]
    if k=='shoulder': return [('sphere',f'pos="{-.0} {.10} {-.03}" size="{.07*fat:.3f}"')]
    if k=='upper_arm': return [cap((0,.03,0),(0,.22,0),.053)]
    if k=='forearm': return [cap((0,.03,0),(0,.25,0),.042)]
    if k=='hand': return [cap((0,.03,0),(0,.13,0),.032)]
    if k=='thigh': return [cap((0,.07,0),(0,.36,0),.078)]
    if k=='shin': return [cap((0,.04,.0),(0,.37,.0),.052)]
    if k=='foot': return [cap((0,-.02,-.0),(0,.15,-.01),.036)]
JOINT={ # kind, limits (rad), damping, tone
 'spine':('ball',.55,14,60),'chest':('ball',.5,14,60),'neck':('ball',.6,3,18),'head':('ball',.6,3,14),'shoulder':('ball',.38,3,30),
 'upper_arm':('ball',2.5,2.2,5),'forearm':('hinge',(0,2.5),1.6,5),'hand':('ball',2.3,.35,1.2),'thigh':('ball',2.0,7,12),'shin':('hinge',(0,2.45),4,8),'foot':('ball',.85,2,12)}
def man(pre,kg,fat,bit,place):
    def body(n):
        b=RIGB[n];k=n.split('.')[0]
        if n=='hips': pos,q=b['p'],b['q']; a='<freejoint name="%s.root"/>'%pre
        else:
            pb=RIGB[b['parent']];pos=pb['q'].inv().apply(b['p']-pb['p']);q=pb['q'].inv()*b['q'];kind,lim,dmp,_=JOINT[k]
            if kind=='ball': a=f'<joint name="{pre}.{n}" type="ball" limited="true" range="0 {lim}" damping="{dmp}" armature=".012" solreflimit=".03 1"/>'
            else: ax='-1 0 0' if k=='forearm' else '1 0 0'; a=f'<joint name="{pre}.{n}" type="hinge" axis="{ax}" limited="true" range="{lim[0]} {lim[1]}" damping="{dmp}" armature=".012" solreflimit=".03 1"/>'
        x,y,z,w=q.as_quat(); m=MASS[k]*kg; gs=geoms(n,fat if k in('hips','spine','chest','thigh','upper_arm') else 1)
        s=f'<body name="{pre}.{n}" pos="{pos[0]:.5f} {pos[1]:.5f} {pos[2]:.5f}" quat="{w:.6f} {x:.6f} {y:.6f} {z:.6f}">{a}'
        fr='1.1 .02 .002' if k in('hand','foot') else '.75 .01 .001'
        for i,(t,args) in enumerate(gs): s+=f'<geom name="{pre}.{n}.{i}" type="{t}" {args} mass="{m/len(gs):.4f}" contype="{bit}" conaffinity="{(3-bit)|4}" friction="{fr}" solref=".022 1" solimp=".7 .95 .02"/>'
        return s+''.join(body(c) for c in ORDER if RIGB[c]['parent']==n)+'</body>'
    return body('hips')
def build(kgA=108,kgB=124,fatA=1.14,fatB=1.2):
    own=''
    for p in 'AB':
        for a in ['forearm.L','forearm.R','hand.L','hand.R','upper_arm.L','upper_arm.R']:
            for b in ['hips','spine','chest','head']:
                if a.startswith('upper') and b in('chest',): continue
                own+=f'<pair geom1="{p}.{a}.0" geom2="{p}.{b}.0" solref=".025 1" friction=".5 .5 .01 .001 .001"/>'
        for a in ['thigh.L','thigh.R']: own+=f'<pair geom1="{p}.{a}.0" geom2="{p}.spine.0" solref=".03 1"/><pair geom1="{p}.{a}.0" geom2="{p}.chest.0" solref=".03 1"/>'
        o='AB'['BA'.index(p)]; own+=f'<exclude body1="{p}.hand.L" body2="{o}.upper_arm.R"/><exclude body1="{p}.hand.L" body2="{o}.forearm.R"/><exclude body1="{p}.hand.R" body2="{o}.hips"/><exclude body1="{p}.hand.R" body2="{o}.spine"/>'
        own+=f'<pair geom1="{p}.thigh.L.0" geom2="{p}.thigh.R.0" solref=".03 1"/><pair geom1="{p}.shin.L.0" geom2="{p}.shin.R.0"/>'
    xml=f'''<mujoco><compiler angle="radian" balanceinertia="true"/><option gravity="0 -9.81 0" timestep=".002" integrator="implicitfast" cone="elliptic"/><size memory="64M"/>
    <worldbody><geom name="sand" type="plane" size="9 9 .1" quat=".70710678 -.70710678 0 0" contype="4" conaffinity="3" friction="1.0 .02 .003" solref=".03 1.1" solimp=".6 .93 .04"/>{man('A',kgA,fatA,1,-1)}{man('B',kgB,fatB,2,1)}</worldbody>
    <contact>{own}</contact></mujoco>'''
    return mujoco.MjModel.from_xml_string(xml)
def frame(f,n,side):
    # a hand laid down: fingers along f, palm toward n (its own x is the back of the left hand, the palm of the right one)
    f=np.array(f,float); f/=norm(f); n=np.array(n,float); n-=f*(n@f); n/=norm(n); x=-n*side; z=cross(x,f); m=np.stack([x,f,z],1); w=m[0,0]+m[1,1]+m[2,2]
    from scipy.spatial.transform import Rotation as S
    return R.from_quat(S.from_matrix(m).as_quat())
def ypr(y,p,r): return R.from_euler('YXZ',[y,p,r])   # turned to his left, bent forward, leaning to his right(-)/left
class Chan:
    """A wish over time: keys (t, value). Holds before the first and after the last."""
    def __init__(s,keys):
        s.t=np.array([k[0] for k in keys],float); s.v=np.array([np.atleast_1d(k[1]) for k in keys],float); s.one=len(keys)==1
        if not s.one: g=np.arange(s.t[0],s.t[-1]+.02,.01); s.g=PchipInterpolator(s.t,s.v)(np.minimum(g,s.t[-1]))
    def at(s,t):
        if s.one or t<=s.t[0]: return s.v[0]
        if t>=s.t[-1]: return s.v[-1]
        u=(t-s.t[0])*100; i=int(u); f=u-i; return s.g[i]*(1-f)+s.g[i+1]*f
class Man:
    def __init__(s,m,d,pre,home,yaw):
        s.m,s.d,s.pre=m,d,pre; s.id={n:m.body(f'{pre}.{n}').id for n in ORDER}; s.home=np.array(home,float); s.yaw=yaw; s.F=R.from_euler('Y',yaw); s.R0={n:RIGB[n]['q'] for n in ORDER}
        s.j={n:(m.joint(f'{pre}.{n}').qposadr[0],m.joint(f'{pre}.{n}').dofadr[0]) for n in ORDER if n!='hips'}; s.c={}; s.hold={}; s.step={}; s.place(0)
        q=m.joint(f'{pre}.root').qposadr[0]; h=s.F*s.R0['hips']; x,y,z,w=h.as_quat(); d.qpos[q:q+7]=[*(s.home+[0,.95,0]),w,x,y,z]; s.rq=q
    def script(s,**k):
        for n,v in k.items(): s.c[n]=Chan(v if isinstance(v,list) else [(0,v)])
    def g(s,n,t,dv=0.):
        c=s.c.get(n); return c.at(t) if c is not None else dv if isinstance(dv,(list,tuple)) else (dv,)
    def rot(s,n): x=s.d.xquat[s.id[n]]; return R.from_quat([x[1],x[2],x[3],x[0]])
    def pt(s,n,l): return s.d.xpos[s.id[n]]+s.rot(n).apply(l)
    def vel(s,b,p):
        d=s.d; w=d.cvel[b,:3]; v=d.cvel[b,3:]; return v+cross(w,p-d.subtree_com[s.m.body_rootid[b]]),w
    def push(s,b,p,f,tq=None):
        s.d.xfrc_applied[b,:3]+=f; s.d.xfrc_applied[b,3:]+=cross(p-s.d.xipos[b],f)+(0 if tq is None else tq)
    def pull(s,b,p,to,k,c,mx,vto=0.):
        v,_=s.vel(b,p); f=k*(to-p)+c*(vto-v); n=norm(f); s.push(b,p,f*min(1,mx/(n+1e-9))); return n
    def turn(s,n,to,k,c,mx):
        b=s.id[n]; e=(to*s.rot(n).inv()).as_rotvec(); _,w=s.vel(b,s.d.xpos[b]); tq=k*e-c*w; m=norm(tq); s.d.xfrc_applied[b,3:]+=tq*min(1,mx/(m+1e-9))
    drift=None; free=None
    def place(s,t):
        # the pair wanders and turns as they push: where its own middle is now
        if s.drift is None: s.off=np.zeros(3); s.psi=0.
        else: x,z,s.psi=s.drift.at(t); s.off=np.array([x,0,z])
        s.Y=R.ax(1,s.psi); s.FF=s.Y*s.F
    def world(s,v): return s.Y.apply(s.home+s.F.apply(v))+s.off
    def feet(s,t,S,f):
        # planted; he steps when his weight has left it behind, one foot at a time
        w=s.world([f[0],0,f[2]]); st=s.step.setdefault(S,dict(p=w.copy(),y=s.psi,t0=-9.,a=w.copy(),ya=s.psi)); o=s.step.get('R' if S=='L' else 'L'); u=(t-st['t0'])/.27
        if u>=1 and (norm(w-st['p'])>.13 or abs(s.psi-st['y'])>.22) and (o is None or t-o['t0']>.27): st['a']=st['p'].copy(); st['ya']=st['y']; st['t0']=t; v=(s.drift.at(t+.3)-s.drift.at(t)) if s.drift else np.zeros(3); st['p']=w+np.array([v[0],0,v[1]])*.7; st['y']=s.psi+v[2]*.7; u=0.
        if u<1: e=u*u*(3-2*u); return st['a']+(st['p']-st['a'])*e+np.array([0,.075*np.sin(np.pi*u),0]),st['ya']+(st['y']-st['ya'])*e
        return st['p'],st['y']
    def tone(s,t):
        d=s.d; k0=s.g('tone',t,1.)[0]
        for n,(qa,da) in s.j.items():
            k=n.split('.')[0]; kind,_,_,kt=JOINT[k]; side=1 if n.endswith('.L') else -1; want=s.c['j.'+n].at(t) if 'j.'+n in s.c else None; kt=kt*k0*(s.g('jk.'+n,t,1.)[0])
            if kind=='hinge':
                w=want[0] if want is not None else (.7 if k=='forearm' else .5); d.qfrc_applied[da]+=kt*(w-d.qpos[qa])
            else:
                q=d.qpos[qa:qa+4]; c=R.from_quat([q[1],q[2],q[3],q[0]]); w=R.from_rotvec(want if want is not None else [0,0,0]); d.qfrc_applied[da:da+3]+=kt*(c.inv()*w).as_rotvec()
    def act(s,t,men):
        d=s.d; s.place(t); s.tone(t); L=s.g('life',t,1.)[0]
        kp=s.g('kp',t,1.)[0]*L; ko=s.g('ko',t,1.)[0]*L
        if kp>0:
            b=s.id['hips']; s.pull(b,d.xpos[b].copy(),s.world(s.g('hips',t,[0,.8,0])),16000*kp,1500*kp,s.g('legs',t,2600.)[0]*kp)
        if ko>0:
            y,p,r=s.g('pelvis',t,[0,.3,0]); s.turn('hips',s.FF*ypr(y,p,r)*s.R0['hips'],900*ko,75*ko,420*ko)
            y,p,r=s.g('trunk',t,[0,.6,0]); s.turn('chest',s.FF*ypr(y,p,r)*s.R0['chest'],650*ko,48*ko,360*ko)
            y,p,r=s.g('head',t,[0,.2,0]); s.turn('head',s.FF*ypr(y,p,r)*s.R0['head'],70*ko,4*ko,45*ko)
        for S,sd in(('L',1),('R',-1)):
            kf=s.g('kf'+S,t,1.)[0]*L
            if kf>0:
                f=s.g('foot'+S,t,[.2*sd,0,.15*sd,.2*sd]); up=f[4] if len(f)>4 else 0.; b=s.id['foot.'+S]; yw=s.psi; to=s.world([f[0],.09+f[1],f[2]])
                if s.free is not None and t<s.free: to,yw=s.feet(t,S,f); to=to+np.array([0,.09,0])
                s.pull(b,d.xpos[b].copy(),to,9000*kf,420*kf,1500*kf); s.turn('foot.'+S,R.ax(1,yw)*s.F*ypr(f[3],up,0)*s.R0['foot.'+S],90*kf,5*kf,60*kf)
                b=s.id['shin.'+S]; kn=s.g('knee'+S,t,[.45*sd,.0,.5]); s.push(b,d.xpos[b],s.rot('hips').apply(np.array(kn))*90*kf)
            kh=s.g('kh'+S,t,1.)[0]; b=s.id['hand.'+S]; pm=s.pt('hand.'+S,[0,.07,0]); h=s.hold.get(S); on=False; Y=s.FF*R.from_euler('Y',s.g('trunk',t,[0,.6,0])[0])
            if h and kh>0:
                for t0,t1,man,bone,l,*lay in h:
                    if t0<=t<t1:
                        # a hold: the two bodies pull on each other, the same on both
                        on=True; o=man.id[bone]; q=man.pt(bone,l); v1,_=s.vel(b,pm); v2,_=man.vel(o,q); f=s.g('khand'+S,t,2500.)[0]*kh*(q-pm)+60*kh*(v2-v1); n=norm(f); f=f*min(1,s.g('mhand'+S,t,500.)[0]/(n+1e-9)); s.push(b,pm,f); man.push(o,q,-f)
                        if lay: s.turn('hand.'+S,man.rot(bone)*lay[0],40*kh,1.6*kh,30*kh)
            ka=s.g('arm'+S,t,0. if on else 1.)[0]*(1 if on else kh)
            if ka>0: s.pull(b,pm,s.d.xpos[s.id['chest']]+Y.apply(s.g('hand'+S,t,[.2*sd,-.1,.42])),1500.*ka,70*ka,s.g('march'+S,t,420.)[0]*ka)
            e=s.id['forearm.'+S]; s.push(e,d.xpos[e],Y.apply(s.g('elbow'+S,t,[.5*sd,-.6,0]))*22*max(kh,ka))
def run(m,A,B,dur,settle=1.2,fps=30,hook=None,start=None,snap=None):
    d=A.d; n=0; frames=[]; dt=m.opt.timestep; T=-settle; nxt=0.; deep=0.; slip=0.
    if start is not None: T,d.qpos[:],d.qvel[:]=start[0],start[1],start[2]; nxt=T
    mujoco.mj_forward(m,d)
    while T<dur:
        d.xfrc_applied[:]=0; d.qfrc_applied[:]=0
        for M in(A,B): M.act(max(T,0) if T<0 else T,(A,B))
        if snap is not None and T>=snap: return (T,d.qpos.copy(),d.qvel.copy())
        if hook: hook(T,A,B)
        mujoco.mj_step(m,d); T+=dt
        if n%5==0 and d.ncon:
            g=d.contact.geom; ab=(m.geom_contype[g[:,0]]+m.geom_contype[g[:,1]])==3; deep=min(deep,float(d.contact.dist[ab].min()) if ab.any() else 0.)
        n+=1
        if not np.isfinite(d.qpos).all(): print('blew up at',T); break
        if T>=nxt-1e-9:
            frames.append([[M.d.xpos[M.id[n]].copy() for n in ORDER]+[M.d.xquat[M.id[n]].copy() for n in ORDER] for M in(A,B)]); nxt+=1/fps
    A.deep=deep
    return frames
# ---- a quick look: sticks with thickness, drawn with PIL
def draw(frames,out,every=3,cols=8,view=(0.6,.25),size=(300,250),fps=30):
    from PIL import Image,ImageDraw
    LINK=[('hips','spine'),('spine','chest'),('chest','neck'),('neck','head')]+[(a+S,b+S) for S in('.L','.R') for a,b in(('upper_arm','forearm'),('forearm','hand'),('thigh','shin'),('shin','foot'))]
    W={'hips':.12,'spine':.12,'chest':.125,'neck':.06,'upper_arm':.053,'forearm':.042,'thigh':.075,'shin':.05}
    sel=frames[::every]; rows=-(-len(sel)//cols); im=Image.new('RGB',(size[0]*cols,size[1]*rows),(214,178,130)); dr=ImageDraw.Draw(im); ya,pi=view; V=R.from_euler('XY',[pi,ya]); sc=size[1]/2.25
    for i,f in enumerate(sel):
        ox,oy=size[0]*(i%cols),size[1]*(i//cols); mid=(f[0][0]+f[1][0])/2; mid=np.array([mid[0],.0,mid[2]]); P=lambda p:(lambda q:(ox+size[0]/2+q[0]*sc,oy+size[1]*.86-q[1]*sc,q[2]))(V.apply(np.array(p)-mid)); items=[]
        for k,M in enumerate(f):
            pos={n:M[j] for j,n in enumerate(ORDER)}; rot={n:R.from_quat(np.roll(M[len(ORDER)+j],-1)) for j,n in enumerate(ORDER)}; base=[(150,84,50),(70,40,30)][k]
            pos['tip.head']=pos['head']+rot['head'].apply([0,.14,.02])
            for a,b in LINK: items.append((P(pos[a]),P(pos[b]),W[a.split('.')[0]],base))
            items.append((P(pos['head']+rot['head'].apply([0,.07,.01])),P(pos['tip.head']),.085,base)); items.append((P(pos['head']+rot['head'].apply([0,.08,.09])),P(pos['head']+rot['head'].apply([0,.08,.12])),.025,(240,210,170)))
            for S in('.L','.R'):
                items.append((P(pos['upper_arm.L']),P(pos['upper_arm.R']),.07,base)); items.append((P(pos['hand'+S]),P(pos['hand'+S]+rot['hand'+S].apply([0,.12,0])),.035,(220,120,80) if S=='.R' else base)); items.append((P(pos['foot'+S]),P(pos['foot'+S]+rot['foot'+S].apply([0,.15,0])),.035,base))
            items.append((P(pos['hips']+rot['hips'].apply([-.09,0,0])),P(pos['hips']+rot['hips'].apply([.09,0,0])),.13,[(245,245,240),(60,110,220)][k]))
        dr.line([(ox,oy+size[1]*.86),(ox+size[0],oy+size[1]*.86)],fill=(196,158,110))
        for a,b,w,c in sorted(items,key=lambda x:x[0][2]+x[1][2]):
            r=w*sc; sh=1+.35*max(-1,min(1,(a[2]+b[2])/2)); c=tuple(int(min(255,v*sh)) for v in c); dr.line([a[:2],b[:2]],fill=c,width=max(1,int(2*r)))
            for p in(a,b): dr.ellipse([p[0]-r,p[1]-r,p[0]+r,p[1]+r],fill=c)
        dr.text((ox+4,oy+4),f'{i*every/fps:.2f}',fill=(40,20,0))
    im.save(out,quality=88)
def bake(frames,out,fps=30,marks={}):
    """The pair as the game reads it: per man, per bone, local turns; the hips in the pair's own space (metres)."""
    N=len(ORDER); men=[]
    for k in(0,1):
        q={n:[] for n in ORDER}; h=[]
        for f in frames:
            M=f[k]; W={n:R.from_quat(np.roll(M[N+i],-1)) for i,n in enumerate(ORDER)}
            L={n:(W[n] if n=='hips' else W[RIGB[n]['parent']].inv()*W[n]) for n in ORDER}
            for S in('.L','.R'):
                # the wrist's turn is shared with the forearm, as it is in an arm
                h0=L['hand'+S]; y,w=h0.q[1],h0.q[3]; a=2*np.arctan2(y,w); a=(a+np.pi)%(2*np.pi)-np.pi; L['forearm'+S]=L['forearm'+S]*R.ax(1,a*.6); L['hand'+S]=R.ax(1,-a*.6)*h0
            for i,n in enumerate(ORDER):
                r=L[n]; a=np.array(r.q)
                if q[n] and np.dot(a,q[n][-1])<0: a=-a
                q[n].append(a)
            h.append(M[0])
        e=lambda a,s:base64.b64encode(np.round(np.array(a)*s).astype('<i2').tobytes()).decode()
        men.append(dict(q={n.replace('.',''):e(v,32767) for n,v in q.items()},hips=e(h,1000)))
    json.dump(dict(fps=fps,frames=len(frames),marks=marks,men=men),open(out,'w'),separators=(',',':'))
