import sys,json,time,numpy as np; from multiprocessing import Pool; from throw import *
KEYS=dict(turn=(2.2,3.6),z=(.3,.62),x=(-.12,.2),low=(.5,.74),up=(.82,1.0),bend=(1.2,2.3),yaw2=(3.0,4.8),legs=(3500,6500),go=(.28,.7),free=(.08,.4),t2=(.62,1.1),pull=(.1,1.6),wx=(-.14,.12),wy=(-.04,.2),roll=(-.9,.9),fz=(.1,.5),lean=(.2,1.2)); K=list(KEYS); LO=np.array([KEYS[k][0] for k in K]); HI=np.array([KEYS[k][1] for k in K])
def ev(a):
    u,full=a; P={k:float(LO[i]+(HI[i]-LO[i])*u[i]) for i,k in enumerate(K)}
    try:
        m,A,B=hip(P); s=run(m,A,B,9,snap=T); f=run(m,A,B,T+2.4,hook=A.hook,start=s)
    except Exception as e: return -99,P,{}
    if len(f)<70: return -99,P,{}
    I={n:i for i,n in enumerate(ORDER)}; N=len(ORDER); F=np.array([[M[:N] for M in x] for x in f]); Q=[[[R.from_quat(np.roll(M[N+I[n]],-1)) for n in('hips','chest')] for M in x] for x in f]
    hB=F[:,1,I['hips'],1]; ft=np.minimum(F[:,1,I['foot.L'],1],F[:,1,I['foot.R'],1]); upB=np.array([q[1][0].apply([0,1,0])[1] for q in Q]); frB=np.array([q[1][1].apply([0,0,1])[1] for q in Q]); upA=np.array([q[0][0].apply([0,1,0])[1] for q in Q])
    air=float((ft>.22).sum()/30); land=int(np.argmax((hB<.32)&(np.arange(len(f))>12))); hipA=F[:,0,I['hips'],1]
    acc=np.diff(F[:land+1 if land>15 else 40,0],2,axis=0)*900; jerk=float(np.percentile(np.linalg.norm(acc,axis=2).max(1),92))
    sep=float(np.linalg.norm((F[-1,1,I['chest']]-F[-1,0,I['hips']])[[0,2]]))
    r=dict(peak=float(hB[8:].max()),feet=float(ft.max()),air=air,inv=float(upB[:max(land,20)].min()),back=float(frB[-20:].mean()),headdown=float(F[:,1,I['head'],1][8:max(land,20)].min()),jerk=jerk,deep=A.deep,upA=float(upA.min()),hipA=float(hipA[-20:].mean()),land=land/30,sep=sep)
    sc=2.2*min(r['peak'],1.15)+2.4*min(r['feet'],1.0)+1.6*min(air,.6)-1.0*max(-.9,r['inv'])+2.6*r['back']-.02*max(0,jerk-50)-14*max(0,-r['deep']-.035)-3*max(0,.45-r['hipA'])-1.5*max(0,-r['upA'])-2.2*max(0,r['land']-1.15)
    return sc,P,r
if __name__=='__main__':
    seed=int(sys.argv[1]); secs=float(sys.argv[2]); out=sys.argv[3]; rng=np.random.default_rng(seed); n=len(K); t0=time.time(); best=(-99,)
    if len(sys.argv)>4: P=json.load(open(sys.argv[4])); mu=np.clip((np.array([P[k] for k in K])-LO)/(HI-LO),0,1); sg=np.ones(n)*.14
    else: mu=np.clip((np.array([P0[k] for k in K])-LO)/(HI-LO),.05,.95); sg=np.ones(n)*.28
    with Pool(4) as p:
        while time.time()-t0<secs:
            U=np.clip(mu+sg*rng.normal(size=(24,n)),0,1); U[0]=mu; r=p.map(ev,[(u,0) for u in U],1); o=np.argsort([-x[0] for x in r]); e=U[o[:6]]; w=np.array([.32,.23,.17,.12,.09,.07]); mu=w@e; sg=.45*sg+.55*np.maximum(np.sqrt(w@(e-mu)**2)*1.25,.03)
            if r[o[0]][0]>best[0]: best=r[o[0]]; json.dump(best[1],open(out,'w'))
            print(f'{time.time()-t0:.0f}s {r[o[0]][0]:.2f} best {best[0]:.2f}',{k:round(v,2) for k,v in best[2].items()},flush=True)
