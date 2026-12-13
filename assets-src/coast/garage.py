"""blender -b -t 2 -P garage.py -- /absolute/output. Front faces glTF +Z."""
import bpy as b,sys,os
out=sys.argv[-1]
b.ops.wm.read_factory_settings(use_empty=True)
mats=[]
for name,color,metal in [('Limewash','ead6af',0),('Atlantic','086267',.25),('Brass','ed9c37',.48),('Steel','32444b',.6),('Glass','182c39',.35)]:
 m=b.data.materials.new(name)
 m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF')
 p.inputs['Base Color'].default_value=[(v/255)**2.2 for v in bytes.fromhex(color)]+[1]
 p.inputs['Metallic'].default_value=metal
 p.inputs['Roughness'].default_value=.38 if metal else .86
 mats.append(m)
def box(x,y,z,w,d,h,i,bevel=0):
 b.ops.mesh.primitive_cube_add(size=1,location=(x,y,z))
 a=b.context.object
 a.dimensions=(w,d,h)
 b.ops.object.transform_apply(location=False,rotation=False,scale=True)
 a.data.materials.append(mats[i])
 if bevel:
  mod=a.modifiers.new('Soft edges','BEVEL')
  mod.width=bevel
  b.ops.object.modifier_apply(modifier=mod.name)
for lod in [0,1]:
 b.ops.object.select_all(action='SELECT')
 b.ops.object.delete()
 box(0,.25,1.8,6,3.5,3.6,0,.045)
 box(0,0,3.52,6.2,4.2,.2,1,.04)
 box(0,-1.6,2.96,6,.3,.72,1)
 box(-1,-1.55,1.29,3.6,.12,2.58,3)
 box(1.85,-1.55,1.29,1.54,.14,2.58,1)
 box(1.85,-1.64,1.67,1.29,.06,1.48,4)
 box(0,-1.8,2.61,6.15,.65,.1,2)
 if not lod:
  for i in range(17): box(-1,-1.63,.1+i*.147,3.59,.05,.037,1)
  for i in range(4): box(1.4+i*.3,-1.69,1.67,.032,.04,1.5,2)
  for i in range(5): box(-2.7+i*1.3,-1.87,3.37,.75,.32,.07,2,.02)
  for x in [-2.9,.94,2.85]: box(x,-1.67,1.29,.14,.22,2.58,2,.02)
  box(1.4,-1.74,.81,.32,.06,.05,2)
  for i in range(20): box(-2.85+i*.3,0,3.63,.05,4.15,.06,1)
 b.ops.object.select_all(action='SELECT')
 b.ops.object.join()
 a=b.context.object
 b.ops.object.origin_set(type='ORIGIN_CURSOR')
 a.name='Atelier_v1_LOD'+str(lod)
 if not lod: b.ops.wm.save_as_mainfile(filepath=os.path.join(out,'atelier-v1.blend'),compress=True)
 b.ops.export_scene.gltf(filepath=os.path.join(out,'atelier'+str(lod)+'.glb'),export_format='GLB')
