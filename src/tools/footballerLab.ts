// Development only (not in the build): the footballers side by side, a clip scrubbed or the locomotion driven, for checking poses and kits.
import * as THREE from 'three';
import { Footballer, loadFootballers, type BodyId, type KitSpec } from '../game/campFootballer';
const W = innerWidth, H = innerHeight;
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(W, H); r.shadowMap.enabled = true; r.outputColorSpace = THREE.SRGBColorSpace; document.body.appendChild(r.domElement);
const s = new THREE.Scene(); s.background = new THREE.Color(0xdfe6ea);
s.add(new THREE.HemisphereLight(0xffffff, 0x8a7a60, 0.9)); const sun = new THREE.DirectionalLight(0xffffff, 1.7); sun.position.set(5, 10, 7); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 }); s.add(sun);
const g = new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xc9a46a })); g.receiveShadow = true; s.add(g);
const cam = new THREE.PerspectiveCamera(28, W / H, 0.1, 200); cam.position.set(0, 1.4, 8); cam.lookAt(0, 0.95, 0);
const KITS: KitSpec[] = [{ shirt: 0xc8302a, shorts: 0xf4f2ea, socks: 0xc8302a, boots: 0x1c1c1f, number: 9 }, { shirt: 0xf2c12e, shorts: 0x1f7a44, socks: 0x1f7a44, boots: 0xf4f2ea, number: 4 }, { shirt: 0x2f6fb3, shorts: 0x16181d, socks: 0xf4f2ea, boots: 0xff6a13, number: 10 }];
await loadFootballers(true, '/');
const ids: BodyId[] = ['A', 'B', 'C'];
const bodies = ids.map((id, i) => { const f = new Footballer(id, KITS[i], 1, true); s.add(f.group); return f; });
const place = () => bodies.forEach((b, i) => b.group.position.set((i - 1) * 1.6, 0, 0));
let drive = { vx: 0, vz: 0, f: 0, move: null as string | null, u: 0, layer: null as string | null, dribble: false };
const lab = {
  cam(p: number[], l: number[], fov = 28) { cam.position.set(p[0], p[1], p[2]); cam.lookAt(l[0], l[1], l[2]); cam.fov = fov; cam.updateProjectionMatrix(); },
  /** A move at progress u, every body facing `yaw`. */
  move(name: string, u: number, yaw = 0, dist = 8) { drive = { ...drive, vx: 0, vz: 0, f: yaw, move: name, u, layer: null }; for (let i = 0; i < 12; i++) bodies.forEach((b, k) => b.update(1 / 60, (k - 1) * 1.6, 0, 0, drive, dist)); place(); r.render(s, cam); },
  /** Running at `speed` toward `dir` (rad) facing `yaw`, `t` seconds of it. */
  loco(speed: number, dir: number, yaw: number, t: number, dribble = false, layer: string | null = null) { drive = { vx: Math.sin(dir) * speed, vz: Math.cos(dir) * speed, f: yaw, move: null, u: 0, layer, dribble }; const n = Math.round(t * 60); for (let i = 0; i < n; i++) bodies.forEach((b, k) => b.update(1 / 60, (k - 1) * 1.6, 0, 0, drive, 8)); place(); r.render(s, cam); },
  /** Debug: draw the bodies with the plain colour texture (no kit), or the mask. */
  plain(which: 'base' | 'mask') { bodies.forEach(b => b.group.traverse(o => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) { const k = (m.material as THREE.MeshStandardMaterial); const t = which === 'base' ? k.map : (k.userData.kit.kitMask.value as THREE.Texture); m.material = new THREE.MeshBasicMaterial({ map: t }); } })); r.render(s, cam); },
  info: () => bodies.map(b => b.info()), strides: () => Footballer.strides(),
};
(window as unknown as { lab: typeof lab }).lab = lab;
place(); r.render(s, cam);
(window as unknown as { labReady: boolean }).labReady = true;
