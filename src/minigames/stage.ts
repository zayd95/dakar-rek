import * as THREE from 'three';
import { Sky } from '../world/sky';
import { RIM, type ShowLook } from './showLight';
import type { Juice } from './juice';

/**
 * What every stage starts from (docs/minigames/LOOK.md): a scene with its own sky, one sun that casts the shadows, the sky's and the ground's light, the dust.
 * `keep` collects what must be freed; `dispose` frees it and whatever the scene still holds.
 */
export class Set3 {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(45, 1, 0.1, 700);
  readonly sun = new THREE.DirectionalLight(); readonly hemi = new THREE.HemisphereLight(); readonly sky = new Sky();
  readonly exposure: number;
  private dir = new THREE.Vector3();
  private base = new THREE.Vector3(); private look = new THREE.Vector3(); private kick = 0; private t = 0;
  constructor(readonly L: ShowLook, readonly quality: 'low' | 'medium' | 'high', reach = 8, centre: [number, number, number] = [0, 0, 0]) {
    this.exposure = L.exposure;
    const s = this.scene; this.dir.set(...L.sun).normalize();
    this.sky.paint(L.zenith, L.horizon, L.haze, L.glow, this.dir, L.glow === 0);
    s.background = this.sky.horizon.clone(); s.fog = new THREE.Fog(new THREE.Color(L.haze).lerp(this.sky.horizon, 0.4), L.fog[0], L.fog[1]);
    this.sun.color.set(L.sunColor); this.sun.intensity = L.sunPower; this.sun.position.set(...centre).addScaledVector(this.dir, 40); this.sun.target.position.set(...centre);
    if (quality !== 'low') { this.sun.castShadow = true; const c = this.sun.shadow.camera; c.left = c.bottom = -reach; c.right = c.top = reach; c.near = 5; c.far = 90; this.sun.shadow.mapSize.setScalar(quality === 'high' ? 2048 : 1024); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.02; this.sun.shadow.radius = 3; }
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.fill;
    s.add(this.sky.mesh, this.sun, this.sun.target, this.hemi);
  }
  /** The camera's place and what it looks at; `shake` adds to it. */
  view(p: [number, number, number], t: [number, number, number], fov: number) { this.base.set(...p); this.look.set(...t); this.fov = fov; if (this.camera.fov !== fov) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); } }
  /** The host's juice (env.juice): its shake, punch and zoom reach this camera. */
  juice: Juice | null = null; private fov = 45;
  shake(k: number) { this.kick = Math.max(this.kick, k); }
  /** Each frame, after the game moved what it moves: the camera breathes a little (nobody holds a phone's camera still). */
  frame(dt: number, sway = 0.02) {
    this.t += dt; this.kick *= Math.exp(-dt * 7); const k = this.kick, t = this.t;
    this.camera.position.set(this.base.x + Math.sin(t * 0.7) * sway + Math.sin(t * 61) * k, this.base.y + Math.sin(t * 0.9 + 1) * sway * 0.7 + Math.sin(t * 73) * k, this.base.z);
    this.camera.lookAt(this.look.x + Math.sin(t * 0.5) * sway, this.look.y, this.look.z);
    if (this.juice) { const j = this.juice.offset(), c = this.camera; c.translateX(j.x); c.translateY(j.y); c.translateZ(-j.z); c.rotateZ(j.roll); const f = this.fov + j.fov; if (Math.abs(c.fov - f) > 0.02) { c.fov = f; c.updateProjectionMatrix(); } }
    this.sky.mesh.position.copy(this.camera.position);
    RIM.color.value.set(this.L.rim); RIM.power.value = this.L.rimPower;
  }
  size(w: number, h: number) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  dispose() {
    const seen = new Set<{ dispose(): void }>();
    this.scene.traverse(o => {
      const m = o as THREE.Mesh; if (m.userData.shared) return;
      if (m.geometry) seen.add(m.geometry);
      for (const x of m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []) { seen.add(x); for (const v of Object.values(x)) if (v instanceof THREE.Texture) seen.add(v); }
    });
    for (const x of seen) x.dispose();
    this.sun.shadow.map?.dispose(); this.scene.clear();
  }
}

export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const ease = (x: number) => { const k = clamp01(x); return k * k * (3 - 2 * k); };
/** Overshoots and settles: something put down, something that pops up. */
export const spring = (x: number) => { const k = clamp01(x); return 1 - Math.cos(k * Math.PI * 2.4) * Math.exp(-k * 5.2) * (1 - k); };

/** A canvas painted once into a texture. */
export function paint(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat?: [number, number]): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
export const mat = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...o });
/** A mesh that casts and takes shadows, placed. */
export function put(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, shadow = true): THREE.Mesh {
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = true; parent.add(o); return o;
}
/** Which object under a list is touched, from screen coordinates. */
const RC = new THREE.Raycaster(), P2 = new THREE.Vector2();
export function pick(cam: THREE.Camera, x: number, y: number, w: number, h: number, list: THREE.Object3D[]): THREE.Object3D | null {
  RC.setFromCamera(P2.set((x / w) * 2 - 1, 1 - (y / h) * 2), cam); const hit = RC.intersectObjects(list, true)[0]; if (!hit) return null;
  let o: THREE.Object3D | null = hit.object; while (o && !list.includes(o)) o = o.parent; return o;
}
/** Small bits thrown up — sand, drops, coins — falling back: one Points, reused. */
export class Bits {
  readonly points: THREE.Points; private p: Float32Array; private v: Float32Array; private life: Float32Array; private n = 0;
  constructor(parent: THREE.Object3D, readonly max: number, color: number, size: number, private g = 7, opacity = 1) {
    this.p = new Float32Array(max * 3).fill(-999); this.v = new Float32Array(max * 3); this.life = new Float32Array(max);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(this.p, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ color, size, transparent: opacity < 1, opacity, map: dot(), alphaTest: 0.3 })); this.points.frustumCulled = false; parent.add(this.points);
  }
  burst(x: number, y: number, z: number, n: number, up: number, out: number, life = 0.9) {
    for (let k = 0; k < n; k++) { const i = this.n++ % this.max, a = Math.random() * 6.283, s = Math.random() * out; this.p.set([x, y, z], i * 3); this.v.set([Math.cos(a) * s, up * (0.45 + Math.random() * 0.7), Math.sin(a) * s], i * 3); this.life[i] = life * (0.6 + Math.random() * 0.6); }
  }
  update(dt: number) {
    let any = false;
    for (let i = 0; i < this.max; i++) { if (this.life[i] <= 0) continue; any = true; this.life[i] -= dt; const j = i * 3; if (this.life[i] <= 0) { this.p[j + 1] = -999; continue; } this.v[j + 1] -= this.g * dt; this.p[j] += this.v[j] * dt; this.p[j + 1] += this.v[j + 1] * dt; this.p[j + 2] += this.v[j + 2] * dt; }
    if (any) this.points.geometry.attributes.position.needsUpdate = true;
  }
}
let DOT: THREE.CanvasTexture | null = null;
export function dot(): THREE.Texture { return DOT ??= paint(32, 32, g => { const r = g.createRadialGradient(16, 16, 2, 16, 16, 15); r.addColorStop(0, '#fff'); r.addColorStop(0.7, 'rgba(255,255,255,.9)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); }); }
/** A tongue of fire, for an additive sprite. */
let FL: THREE.CanvasTexture | null = null;
export const flameTex = (): THREE.Texture => FL ??= paint(64, 128, g => { const q = g.createRadialGradient(32, 88, 2, 32, 78, 40); q.addColorStop(0, 'rgba(255,250,220,1)'); q.addColorStop(0.3, 'rgba(255,190,80,.95)'); q.addColorStop(0.65, 'rgba(240,90,20,.5)'); q.addColorStop(1, 'rgba(160,30,0,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(32, 4); g.bezierCurveTo(40, 40, 62, 60, 56, 94); g.bezierCurveTo(52, 124, 12, 124, 8, 94); g.bezierCurveTo(2, 62, 26, 46, 32, 4); g.fill(); });
/** A puff of smoke or dust, for a soft sprite. */
let PF: THREE.CanvasTexture | null = null;
export const puffTex = (): THREE.Texture => PF ??= paint(64, 64, g => { for (let i = 0; i < 9; i++) { const a = i * 0.7, x = 32 + Math.cos(a) * 11, y = 32 + Math.sin(a) * 11, r = g.createRadialGradient(x, y, 1, x, y, 19); r.addColorStop(0, 'rgba(255,255,255,.3)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); } });
