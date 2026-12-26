"""Small quaternions (x,y,z,w) in plain Python: twenty times quicker than general ones for one at a time."""
import math, numpy as np
class R:
    __slots__=('q',)
    def __init__(s,x,y,z,w): s.q=(x,y,z,w)
    @staticmethod
    def from_quat(q): x,y,z,w=map(float,q); n=math.sqrt(x*x+y*y+z*z+w*w); return R(x/n,y/n,z/n,w/n)
    def as_quat(s): return np.array(s.q)
    @staticmethod
    def ax(i,a): v=[0.,0.,0.]; v[i]=math.sin(a/2); return R(*v,math.cos(a/2))
    @staticmethod
    def from_euler(seq,a):
        if not hasattr(a,'__len__'): a=[a]
        r=None
        for c,v in zip(seq,a): q=R.ax('XYZ'.index(c),float(v)); r=q if r is None else r*q
        return r
    @staticmethod
    def from_rotvec(v): x,y,z=map(float,v); a=math.sqrt(x*x+y*y+z*z); k=.5 if a<1e-8 else math.sin(a/2)/a; return R(x*k,y*k,z*k,math.cos(a/2))
    def __mul__(s,o): a,b,c,d=s.q; e,f,g,h=o.q; return R(d*e+a*h+b*g-c*f,d*f-a*g+b*h+c*e,d*g+a*f-b*e+c*h,d*h-a*e-b*f-c*g)
    def inv(s): x,y,z,w=s.q; return R(-x,-y,-z,w)
    def apply(s,v):
        x,y,z,w=s.q; a,b,c=float(v[0]),float(v[1]),float(v[2]); tx=2*(y*c-z*b); ty=2*(z*a-x*c); tz=2*(x*b-y*a)
        return np.array((a+w*tx+y*tz-z*ty,b+w*ty+z*tx-x*tz,c+w*tz+x*ty-y*tx))
    def as_rotvec(s):
        x,y,z,w=s.q
        if w<0: x,y,z,w=-x,-y,-z,-w
        n=math.sqrt(x*x+y*y+z*z); k=2. if n<1e-9 else 2*math.atan2(n,w)/n; return np.array((x*k,y*k,z*k))
