import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { vehicleSpec } from '../actors/vehicleKit';
import { berline } from '../transport/premiumCars';

// A baked skyline on a tiny cube, sampled by the paint and glazing as the car turns.
// No second scene render or phone-sized reflection target.
function skyline() {
  const faces = Array.from({ length: 6 }, (_, i) => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const b = c.getContext('2d')!,
      sky = b.createLinearGradient(0, 0, 0, 128);
    sky.addColorStop(0, '#708eb4');
    sky.addColorStop(0.37, '#f6dfc0');
    sky.addColorStop(0.51, '#ffa75a');
    sky.addColorStop(0.52, '#433d49');
    sky.addColorStop(1, '#141924');
    b.fillStyle = i === 2 ? '#708eb4' : i === 3 ? '#141924' : sky;
    b.fillRect(0, 0, 128, 128);
    if (i !== 2 && i !== 3)
      for (let x = 0; x < 128; x += 9) {
        const y = 41 + Math.sin(i + x) * 11;
        b.fillStyle = '#283448';
        b.fillRect(x, y, 9, 67 - y);
        b.fillStyle = '#ac8968';
        b.fillRect(x, y, 1, 67 - y);
      }
    return c;
  });
  const map = new T.CubeTexture(faces);
  map.colorSpace = T.SRGBColorSpace;
  map.needsUpdate = true;
  return map;
}
function plate() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const a = c.getContext('2d')!;
  a.fillStyle = '#f5f1df';
  a.fillRect(0, 0, 256, 64);
  a.fillStyle = '#0b2974';
  a.fillRect(0, 0, 27, 64);
  a.fillStyle = '#141626';
  a.font = 'bold 42px sans-serif';
  a.fillText('DK 221 GT', 32, 48);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  const p = new T.Mesh(new T.PlaneGeometry(0.46, 0.11), new T.MeshBasicMaterial({ map: tex }));
  p.rotation.y = Math.PI;
  p.position.set(0, 0.49, -2.46);
  return p;
}
// Batch the four materials on each rim into one draw. Keep the wheels separate for spin and steering.
export async function loadCoupe() {
  const { scene } = await new GLTFLoader().loadAsync('./assets/coast/sillage.glb');
  const rim = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.54, side: T.DoubleSide });
  for (const w of scene.children.filter((x) => x.name.startsWith('Wheel'))) {
    const parts = w.children.map((o) => {
      const m = o as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
      const g = m.geometry.clone(),
        n = g.attributes.position.count;
      const colors = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) m.material.color.toArray(colors, i * 3);
      g.setAttribute('color', new T.BufferAttribute(colors, 3));
      return g;
    });
    const merged = mergeGeometries(parts);
    if (merged) {
      w.clear();
      w.add(new T.Mesh(merged, rim));
    }
    parts.forEach((p) => p.dispose());
  }
  const envMap = skyline();
  const paint = new T.MeshPhongMaterial({
    color: 0x00bdba,
    emissive: 0x003b40,
    side: T.DoubleSide,
    envMap,
    reflectivity: 0.19,
    combine: T.AddOperation,
    shininess: 60,
  });
  const glass = new T.MeshPhongMaterial({
    color: 0x0a2032,
    side: T.DoubleSide,
    envMap,
    reflectivity: 0.31,
    combine: T.AddOperation,
    shininess: 95,
  });
  scene.add(plate());
  scene.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    if (o.material.name === 'Lagon') o.material = paint;
    if (o.material.name === 'Verre') o.material = glass;
    o.receiveShadow = true;
    o.castShadow = true;
    o.geometry.userData.shared = o.material.userData.shared = true;
  });
  const kit = vehicleSpec('luxury', { driver: false, passengers: false, seed: 1 });
  berline.contractBody = () => {
    const g = scene.clone(),
      pivot = new T.Group(),
      door = g.getObjectByName('Door')!;
    pivot.position.set(0.96, 0, 0.88);
    g.add(pivot);
    pivot.attach(door);
    g.userData.kitDoor = pivot;
    g.userData.vehicleSpec = kit;
    g.userData.gtWheels = g.children.filter((x) => x.name.startsWith('Wheel'));
    g.name = 'SillageGT';
    return g;
  };
}
