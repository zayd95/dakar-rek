import * as THREE from 'three';

// Analytic footprint baked once, shared even on phones without shadow maps.
const plane = new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);
plane.userData.shared=true;
function shade(power:number){
  const n=64, bytes=new Uint8Array(n*n*4);
  for(let i=0;i<n*n;i++){
    const u=Math.abs((i%n+.5)*2/n-1), v=Math.abs((Math.floor(i/n)+.5)*2/n-1);
    bytes[4*i+3]=Math.round(255*(1-THREE.MathUtils.smoothstep(u**power+v**power,0,1)));
  }
  const map=new THREE.DataTexture(bytes,n,n);
  map.magFilter=map.minFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  const m=new THREE.MeshBasicMaterial({map,transparent:true,opacity:.39,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  m.userData.shared=true;
  return m;
}
const human=shade(2),car=shade(4);
export function contact(width:number,length:number,person=false){
  const mesh=new THREE.Mesh(plane,person?human:car);
  mesh.name='Contact'; mesh.userData.shared=true;
  mesh.scale.set(width,1,length);
  mesh.position.y=.012;
  mesh.raycast=()=>{};
  return mesh;
}
