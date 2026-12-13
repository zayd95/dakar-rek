"""blender -b -t 2 -P assets-src/coast/sillage.py -- public/assets/coast
Sillage GT. Metres. Write vertices in vehicle space, convert to Blender Z up.
"""
import bpy as b, sys, os, math
from math import cos, sin, pi
b.ops.wm.read_factory_settings(use_empty=True)
materials=[]
for name,c in [('Lagon','0bb6b5'),('Carbone','141821'),('Verre','22344a'),('Titane','b1c3cc'),('Stop','ff1435'),('LED','eaffff'),('Gomme','24242a'),('Reflet','426179'),('Cuivre','ff8a36')]:
 m=b.data.materials.new(name)
 m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF')
 rgba=[(v/255)**2.2 for v in bytes.fromhex(c)]+[1]
 p.inputs['Base Color'].default_value=rgba
 p.inputs['Metallic'].default_value=.32 if name in ('Lagon','Titane') else .05
 p.inputs['Roughness'].default_value=.21 if name!='Gomme' else .78
 if name in ('LED','Stop'):
  p.inputs['Emission Color'].default_value=rgba
  p.inputs['Emission Strength'].default_value=2
 m.use_backface_culling=False
 materials.append(m)
parts={}
part='Shell'
def face(m,*pts):
 v,f,ids=parts.setdefault(part,([],[],[]))
 f.append(list(range(len(v),len(v)+len(pts))))
 v.extend((x,-z,y) for x,y,z in pts)
 ids.append(m)
def loft(rows,col,ends=True):
 for a,c in zip(rows,rows[1:]):
  for j in range(len(a)):
   h=(j+1)%len(a)
   if part=='Shell' and len(a)==12 and a[0][2]==-.84 and j in (0,1,2):continue
   face(col[j] if isinstance(col,list) else col,a[j],a[h],c[h],c[j])
 if ends:
  face(col if isinstance(col,int) else col[0],*rows[0][::-1])
  face(col if isinstance(col,int) else col[0],*rows[-1])
def box(m,x,y,z,w,h,l,angle=0):
 loft([[(x+i*w/2,y+j*h/2*cos(angle)-k*l/2*sin(angle),z+j*h/2*sin(angle)+k*l/2*cos(angle)) for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]] for k in [-1,1]],m)
def ring(m,x,y,z,r,r2,dx,n=24):
 loft([[(x+d,y+rad*cos(a*2*pi/n),z+rad*sin(a*2*pi/n)) for a in range(n)] for d,rad in [(0,r),(dx,r2)]],m,False)
# A continuous shoulder line over cut-out wheel wells
rows=[]
for z,w,h in [(-2.44,.84,.85),(-2.32,.985,.95),(-1.96,1.02,.97),(-1.48,1.04,1),(-1.02,.99,.965),(-.84,.976,.95),(.88,.965,.9),(1.1,1,.89),(1.51,1.02,.91),(1.96,.988,.84),(2.32,.933,.72),(2.46,.81,.65)]:
 arch=.33+math.sqrt(max(0,.456**2-(abs(z)-1.5)**2)) if abs(abs(z)-1.5)<.48 else .19
 row=[(w*.9,arch,z),(w,arch+.037,z),(w*.998,max(arch+.045,h-.14),z),(w*.94,h-.034,z),(w*.78,h,z),(w*.58,h-.046,z)]
 rows.append(row+[(-x,y,z) for x,y,z in row[::-1]])
loft(rows,[1,0,0,0,0,0,0,0,0,0,1,1])
# Smoked wraparound canopy with a recessed panoramic roof
rows=[]
for z,w,h,base in [(-1.97,.73,.97,.88),(-1.67,.755,1.1,.92),(-.69,.72,1.435,.92),(-.31,.71,1.475,.9),(.35,.68,1.46,.88),(.58,.685,1.39,.86),(1.3,.795,.91,.83)]:
 row=[(.86,base,z),(w+.03,h-.07,z),(w,h-.018,z),(w-.068,h,z),(0,h+.016,z)]
 rows.append(row+[(-x,y,z) for x,y,z in row[:-1][::-1]])
loft(rows,[2,0,0,2,2,0,0,2,1])
for side in [-1,1]:
 for z in [-1.5,1.5]:
  part='Wheel'+('L' if side>0 else 'R')+('F' if z>0 else 'B')
  ring(6,-.13*side,0,0,.37,.389,.24*side)
  ring(6,.11*side,0,0,.389,.356,.034*side)
  ring(6,.144*side,0,0,.356,.285,.004*side)
  ring(3,.148*side,0,0,.285,.269,.002*side)
  ring(1,.15*side,0,0,.269,.001,-.027*side)
  for i in range(10):
   a=i*pi/5
   box(3,.155*side,cos(a)*.153,sin(a)*.153,.018,.231,.026,a+.19)
  ring(8,.17*side,0,0,.059,.001,.008*side)
 part='Door' if side==1 else 'Shell'
 box(0,.963*side,.537,.02,.057,.68,1.72)
 box(1,.929*side,.54,.02,.026,.62,1.67)
 box(1,.997*side,.761,-.56,.018,.039,.227)
 box(1,1.035*side,.946,.69,.22,.066,.075)
 box(0,1.145*side,1,.69,.21,.106,.164)
 part='Shell'
 box(1,.985*side,.211,0,.1,.099,1.96)
 box(8,1.038*side,.19,0,.01,.018,1.92)
 box(1,.76*side,.41,2.375,.28,.25,.112)
 box(5,.632*side,.659,2.433,.46,.039,.061)
 box(5,.838*side,.607,2.438,.045,.112,.05)
 box(1,.705*side,.315,-2.425,.38,.195,.08)
 for j in [-1,1]:
  x=.695*side+j*.079
  for r,m,z in [(.073,3,-2.485),(.055,1,-2.49)]:
   face(m,*[(x+r*cos(i*pi/8),.31+r*sin(i*pi/8),z) for i in range(16)])
 box(1,.634*side,.99,-2.246,.05,.18,.105)
 for i in range(3): box(4,side*(.55+.118*i),.693,-2.461,.079,.101,.02)
box(1,0,.185,2.346,1.98,.067,.28)
box(1,0,.395,2.469,1.125,.264,.042)
for i in range(13): box(7,(i-6)*.08,.384,2.494,.013,.213,.021)
box(1,0,.71,-2.44,1.75,.211,.036)
box(4,0,.786,-2.464,1.69,.032,.027)
box(1,0,.21,-2.389,1.94,.109,.208)
for i in range(-3,4): box(1,i*.138,.254,-2.41,.027,.19,.227)
box(1,0,1.094,-2.242,1.978,.051,.226,-.09)
box(8,0,1.106,-2.356,1.97,.018,.015)
box(3,0,.49,-2.447,.466,.112,.018)
for name,(v,f,ids) in parts.items():
 mesh=b.data.meshes.new(name)
 mesh.from_pydata(v,[],f)
 for m in materials: mesh.materials.append(m)
 for poly,idx in zip(mesh.polygons,ids): poly.material_index=idx
 obj=b.data.objects.new(name,mesh)
 b.context.collection.objects.link(obj)
 if name.startswith('Wheel'): obj.location=(.9 if 'L' in name else -.9,-1.5 if name.endswith('F') else 1.5,.39)
b.ops.export_scene.gltf(filepath=os.path.abspath(os.path.join(sys.argv[-1],'sillage.glb')),export_format='GLB')
