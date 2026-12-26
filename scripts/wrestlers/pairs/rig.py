import os; ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../..'))
import json,struct,numpy as np
from scipy.spatial.transform import Rotation as R
def load(p=ROOT+'/public/assets/wrestlers/rda_wrestlers.glb'):
    f=open(p,'rb').read();n=struct.unpack('<I',f[12:16])[0];g=json.loads(f[20:20+n]);b=f[20+n+8:]
    N=g['nodes'];par={c:i for i,x in enumerate(N) for c in x.get('children',[])}
    def W(i):
        x=N[i];q=R.from_quat(x.get('rotation',[0,0,0,1]));t=np.array(x.get('translation',[0,0,0]),float)
        if i in par: Q,T=W(par[i]); return Q*q,T+Q.apply(t)
        return q,t
    J=g['skins'][0]['joints'];out={}
    for i in J: q,t=W(i);out[N[i]['name']]=dict(parent=N[par[i]]['name'],q=q,p=t)
    return g,b,out
if __name__=='__main__':
    g,b,o=load()
    for k,v in o.items(): print(k,np.round(v['p'],3),'x',np.round(v['q'].apply([1,0,0]),2),'y',np.round(v['q'].apply([0,1,0]),2),'z',np.round(v['q'].apply([0,0,1]),2))
    # extents of the body mesh by bone
    acc=g['accessors'];bv=g['bufferViews'];ct={5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'};nc={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}
    m=[m for m in g['meshes'] if m['name']=='RDA_Body'][0]['primitives'][0];print(m['attributes'],g.get('extensionsUsed'))
