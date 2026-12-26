import * as THREE from 'three';
import { rng } from '../../core/rng';
import type { ShowLook } from '../showLight';
import { CrowdWall, type Spot3 } from '../crowdWall';
import { mat, paint, put } from '../stage';

/**
 * The pit: a ring of sandbags in the sand, a wall of people pressed against it, torches, the last sun. Three evenings of the same place (`place`): the quartier's ring at the end of the
 * afternoon, the same at dusk with the torches lit, the big night with the stands risen all round. One set, everything instanced, under 60 draw calls.
 */
export const PIT_LOOKS: readonly ShowLook[] = [
  { sun: [0.7, 0.3, -0.7], sunColor: 0xffa050, sunPower: 4.4, sky: 0xb8a8e8, ground: 0xc8743c, fill: 0.95, zenith: 0x33407c, horizon: 0xf0934a, haze: 0xb8683a, glow: 0xff9040, fog: [8, 46], exposure: 1.0, rim: 0xffc080, rimPower: 0.55 },
  { sun: [-0.6, 0.3, -0.74], sunColor: 0xff7a3c, sunPower: 3.6, sky: 0x8f86d8, ground: 0xb8623a, fill: 0.95, zenith: 0x1f2552, horizon: 0xe0603a, haze: 0x9a4a38, glow: 0xff6a30, fog: [12, 60], exposure: 1.1, rim: 0xff8a4a, rimPower: 0.75 },
  { sun: [0.5, 0.75, -0.6], sunColor: 0xffc890, sunPower: 2.6, sky: 0x5a62b0, ground: 0x9a5230, fill: 0.72, zenith: 0x05060f, horizon: 0x1c1428, haze: 0x3a1f1e, glow: 0x000000, fog: [10, 46], exposure: 1.2, rim: 0xffa060, rimPower: 0.85 },
];
export const RING = 5.2;
const CLOTH = [0xb8322a, 0x1f6b45, 0xd9a032, 0x27407a, 0xe8dcc0, 0x6b2f5a, 0xc8622a];

export class Pit {
  readonly group = new THREE.Group(); readonly crowd: CrowdWall; private readonly flames: { m: THREE.Sprite; l: THREE.PointLight | null; k: number; y: number }[] = []; private t = 0; private readonly drums: { m: THREE.Object3D; k: number }[] = []; private readonly motes: THREE.Points; private readonly cloths: THREE.Mesh[] = []; beat = 0; private lastBeat = -1;
  constructor(scene: THREE.Scene, place: 0 | 1 | 2, quality: 'low' | 'medium' | 'high', colour: number, map: THREE.Texture | null) {
    const G = this.group, R = rng(41 + place); scene.add(G); const night = place === 2, lit = true;
    // ---- the sand, trodden
    const sand = paint(1024, 1024, (g, w) => {
      g.fillStyle = '#b98a58'; g.fillRect(0, 0, w, w); for (let i = 0; i < 5200; i++) { const x = R() * w, y = R() * w, r = 1 + R() * 9; g.fillStyle = `rgba(${R() < 0.5 ? '90,58,30' : '226,184,132'},${0.03 + R() * 0.08})`; g.beginPath(); g.ellipse(x, y, r * 1.8, r, R() * 3, 0, 7); g.fill(); }
      for (let i = 0; i < 520; i++) { const a = R() * 6.283, d = R() ** 0.7 * 300, x = 512 + Math.cos(a) * d, y = 512 + Math.sin(a) * d; g.save(); g.translate(x, y); g.rotate(R() * 6.283); g.fillStyle = 'rgba(70,42,20,.16)'; g.beginPath(); g.ellipse(0, 0, 4.5, 11, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(240,204,152,.14)'; g.beginPath(); g.ellipse(4, 1, 2.4, 11, 0, 0, 7); g.fill(); g.restore(); }
      const v = g.createRadialGradient(512, 512, 180, 512, 512, 512); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.75, 'rgba(40,20,8,.25)'); v.addColorStop(1, 'rgba(30,14,6,.6)'); g.fillStyle = v; g.fillRect(0, 0, w, w);
    }); const bump = sand.clone(); bump.colorSpace = THREE.NoColorSpace; bump.needsUpdate = true;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(9.5, 48).rotateX(-Math.PI / 2), mat({ map: sand, bumpMap: bump, bumpScale: 1.6, roughness: 1, color: [0xe6d6c4, 0xc4aa94, 0xa88a70][place] })); floor.receiveShadow = true; G.add(floor);
    const far = new THREE.Mesh(new THREE.RingGeometry(9.4, 60, 40).rotateX(-Math.PI / 2), mat({ color: night ? 0x3a2618 : 0x8a6238, roughness: 1 })); far.position.y = -0.01; G.add(far);
    // ---- the ring drawn in the sand, and its sandbags
    const line = new THREE.Mesh(new THREE.RingGeometry(RING - 0.75, RING - 0.6, 72).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf2e6cc, transparent: true, opacity: 0.35, roughness: 1, depthWrite: false })); line.position.y = 0.006; line.receiveShadow = true; G.add(line);
    const bagG = new THREE.CapsuleGeometry(0.17, 0.42, 3, 8).rotateZ(Math.PI / 2).scale(1, 0.82, 1.15), hess = paint(64, 64, g => { g.fillStyle = '#c9ad82'; g.fillRect(0, 0, 64, 64); g.strokeStyle = 'rgba(80,56,30,.35)'; for (let i = 0; i < 64; i += 4) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 64); g.moveTo(0, i); g.lineTo(64, i); g.stroke(); } }, [3, 1]);
    const n = 46, bags = new THREE.InstancedMesh(bagG, mat({ map: hess, roughness: 1 }), n * 2), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), C = new THREE.Color();
    for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) { const a = (i + k * 0.5) / n * 6.283, r = RING + 0.42 + (R() - 0.5) * 0.06; Q.setFromEuler(E.set((R() - 0.5) * 0.16, -a + Math.PI / 2 + (R() - 0.5) * 0.12, (R() - 0.5) * 0.1)); M.compose(P.set(Math.cos(a) * r, 0.13 + k * 0.23, Math.sin(a) * r), Q, S); bags.setMatrixAt(k * n + i, M); bags.setColorAt(k * n + i, C.set(R() < 0.18 ? colour : 0xffffff).multiplyScalar(0.72 + R() * 0.4)); }
    bags.castShadow = bags.receiveShadow = true; G.add(bags);
    // ---- the steps they stand on: a pit seen from its bottom
    const rows = quality === 'low' ? 3 : night ? 6 : place ? 5 : 4, rise = night ? 0.52 : 0.34, wood = mat({ color: night ? 0x4a3020 : 0x7a5434, roughness: 0.95 });
    for (let k = 1; k < rows; k++) { const g = new THREE.CylinderGeometry(6.55 + k * 0.62 + 0.86, 6.55 + k * 0.62, k * rise, 48, 1, true); const wall = new THREE.Mesh(new THREE.CylinderGeometry(6.2 + k * 0.62 - 0.3, 6.2 + k * 0.62 - 0.3, rise * 0.78, 48, 1, true), wood); g.dispose(); (wall.material as THREE.MeshStandardMaterial).side = THREE.BackSide; wall.position.y = (k - 0.5) * rise * 0.78; wall.receiveShadow = true; G.add(wall); const top = new THREE.Mesh(new THREE.RingGeometry(6.2 + k * 0.62 - 0.3, 6.2 + k * 0.62 + 0.34, 48).rotateX(-Math.PI / 2), mat({ color: night ? 0x3a271a : 0x6a4a2e })); top.position.y = k * rise * 0.78; G.add(top); }
    // ---- the people
    const slots: Spot3[] = [], Cn = quality === 'low' ? 44 : 54;
    for (let k = 0; k < rows + 1; k++) { const r = 6.2 + k * 0.62, m = Math.round(Cn * r / 6.2 * (k ? 0.95 : 1)); for (let i = 0; i < m; i++) { const a = (i + (k % 2) * 0.5) / m * 6.283 + (R() - 0.5) * 0.06, q = r + (R() - 0.5) * 0.2; slots.push({ x: Math.cos(a) * q, y: k * rise * 0.78, z: Math.sin(a) * q, side: Math.cos(a) < 0 ? 0 : 1 }); } }
    this.crowd = new CrowdWall(slots, { map, seed: 7 + place, tint: [0xd2c0b0, 0xa08070, 0x7c6252][place] }); G.add(this.crowd.mesh);
    // ---- torches
    const pole = mat({ color: 0x3a2414 }), poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.05, 2.5, 6), pole, 8), cups = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.08, 0.22, 8), mat({ color: 0x2a1a10, metalness: 0.4, roughness: 0.6 }), 8); Q.identity();
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * 6.283, x = Math.cos(a) * (RING + 0.78), z = Math.sin(a) * (RING + 0.78); poles.setMatrixAt(i, M.compose(P.set(x, 1.25, z), Q, S)); cups.setMatrixAt(i, M.compose(P.set(x, 2.55, z), Q, S)); if (!lit) continue;
      const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: flame(), color: 0xffd9a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); fl.position.set(x, 2.88, z); fl.scale.set(0.5, 0.85, 1); fl.renderOrder = 5; G.add(fl); let l: THREE.PointLight | null = null; if (i % 2 === 0 && quality !== 'low') { l = new THREE.PointLight(0xff8a3c, night ? 26 : place ? 16 : 8, 11, 1.7); l.position.set(x * 0.92, 2.8, z * 0.92); G.add(l); } this.flames.push({ m: fl, l, k: R() * 9, y: 2.88 }); }
    poles.castShadow = true; G.add(poles, cups);
    // ---- cloths hung between the poles behind them, the écuries' colours
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, r = 6.5 + rows * 0.62, m = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.15, 10, 1), mat({ map: banner(i, CLOTH[i % CLOTH.length], CLOTH[(i + 3) % CLOTH.length]), side: THREE.DoubleSide, roughness: 1 })); m.position.set(Math.cos(a) * r, rows * rise * 0.78 + 2.5, Math.sin(a) * r); m.lookAt(0, rows * rise * 0.78 + 1.6, 0); const p = m.geometry.attributes.position; for (let v = 0; v < p.count; v++) { const u = p.getX(v) / 2.2; p.setY(v, p.getY(v) - (1 - u * u) * 0.34); p.setZ(v, Math.sin(u * 7) * 0.1); } m.geometry.computeVertexNormals(); G.add(m); this.cloths.push(m); }
    // ---- the drummers' corner: five sabars at the ring's edge
    const skinM = mat({ color: 0xe6d2a8, roughness: 0.7 }), pegs = mat({ color: 0x5a3018 }), shell = [0x8a3a22, 0x3a5a3a, 0x7a4a22]; for (let i = 0; i < 5; i++) { const a = -1.57 + (i - 2) * 0.17, d = new THREE.Group(), h = 0.6 + (i % 3) * 0.17; put(d, new THREE.CylinderGeometry(0.17, 0.12, h, 12), mat({ color: shell[i % 3], roughness: 0.55 }), 0, h / 2, 0); put(d, new THREE.CylinderGeometry(0.175, 0.175, 0.03, 12), skinM, 0, h, 0, false); put(d, new THREE.TorusGeometry(0.168, 0.014, 5, 14).rotateX(Math.PI / 2), pegs, 0, h - 0.06, 0, false); d.position.set(Math.cos(a) * (RING + 0.98), 0, Math.sin(a) * (RING + 0.98)); d.rotation.z = 0.1; G.add(d); this.drums.push({ m: d, k: i }); }
    // ---- dust in the light
    const mn = quality === 'low' ? 60 : 150, mp = new Float32Array(mn * 3); for (let i = 0; i < mn; i++) { mp[i * 3] = (R() - 0.5) * 12; mp[i * 3 + 1] = R() * 3.4; mp[i * 3 + 2] = (R() - 0.5) * 12; } const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3)); this.motes = new THREE.Points(mg, new THREE.PointsMaterial({ color: lit ? 0xffa860 : 0xffd9a0, size: 0.02, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending })); this.motes.frustumCulled = false; G.add(this.motes);
  }
  /** 0–1: how loud they are; at the top they bounce on the drum. */
  hype(k: number) { this.crowd.mood(k); }
  update(dt: number) {
    this.t += dt; const t = this.t; this.crowd.update(dt, this.beat);
    for (const f of this.flames) { const n = Math.sin(t * 11 + f.k) * 0.5 + Math.sin(t * 17.3 + f.k * 3) * 0.3 + Math.sin(t * 29 + f.k * 5) * 0.2; f.m.scale.set(0.5 + 0.06 * n, 0.86 + 0.16 * n, 1); f.m.position.y = f.y + 0.05 * n; f.m.material.rotation = 0.12 * Math.sin(t * 5 + f.k); if (f.l) { f.l.userData.base ??= f.l.intensity; f.l.intensity = f.l.userData.base * (0.88 + 0.2 * n); } }
    const p = this.motes.geometry.attributes.position; for (let i = 0; i < p.count; i++) { let y = p.getY(i) + dt * (0.05 + 0.04 * Math.sin(i)); if (y > 3.4) y = 0; p.setXYZ(i, p.getX(i) + Math.sin(t * 0.4 + i) * dt * 0.09, y, p.getZ(i) + Math.cos(t * 0.33 + i * 2) * dt * 0.09); } p.needsUpdate = true;
    const b = Math.floor(this.beat * 2); if (b !== this.lastBeat) { this.lastBeat = b; for (const d of this.drums) if ((b + d.k) % 3 !== 0) d.m.userData.hit = 1; } for (const d of this.drums) { const h = d.m.userData.hit = (d.m.userData.hit ?? 0) * Math.exp(-dt * 14); d.m.scale.y = 1 - 0.05 * h; d.m.rotation.x = 0.04 * h; }
    for (let i = 0; i < this.cloths.length; i++) this.cloths[i].rotation.z = Math.sin(t * 0.9 + i) * 0.012;
  }
}
let FL: THREE.CanvasTexture | null = null;
const flame = () => FL ??= paint(64, 128, g => { const q = g.createRadialGradient(32, 88, 2, 32, 78, 40); q.addColorStop(0, 'rgba(255,250,220,1)'); q.addColorStop(0.3, 'rgba(255,190,80,.95)'); q.addColorStop(0.65, 'rgba(240,90,20,.5)'); q.addColorStop(1, 'rgba(160,30,0,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(32, 4); g.bezierCurveTo(40, 40, 62, 60, 56, 94); g.bezierCurveTo(52, 124, 12, 124, 8, 94); g.bezierCurveTo(2, 62, 26, 46, 32, 4); g.fill(); });
const banner = (i: number, a: number, b: number) => paint(256, 64, g => { const c = (x: number) => `#${x.toString(16).padStart(6, '0')}`; g.fillStyle = c(a); g.fillRect(0, 0, 256, 64); g.fillStyle = c(b); g.fillRect(0, 0, 256, 8); g.fillRect(0, 56, 256, 8); for (let k = 0; k < 9; k++) { g.save(); g.translate(14 + k * 28.5, 32); g.rotate(Math.PI / 4); g.strokeStyle = c(b); g.lineWidth = 3; if ((k + i) % 2) g.strokeRect(-7, -7, 14, 14); else { g.fillStyle = c(b); g.fillRect(-6, -6, 12, 12); } g.restore(); } });
