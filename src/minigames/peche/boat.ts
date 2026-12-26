import * as THREE from 'three';
import { ease, lerp, mat, paint, put } from '../stage';

/** The pirogue: a painted Soumbédioune hull (everything on it invented), what lies in it, and what one sees from it. Local +x is the side the line goes over. */
export const LEN = 11, HALF = 1.12, H = 1.0, KEEL = -0.32;
const half = (t: number) => (0.13 + Math.sin(t * Math.PI) * 0.94) * HALF, rise = (t: number) => Math.pow(Math.abs(t - 0.5) * 2, 3) * 0.95;
/** A hull skin between two heights (0 the keel, 1 the gunwale), painted: u runs bow to stern. */
function skin(lo: number, hi: number, inset: number, out: boolean, seg = 28): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], R = 4;
  for (const s of [-1, 1]) { const base = pos.length / 3;
    for (let i = 0; i <= seg; i++) for (let j = 0; j <= R; j++) { const t = i / seg, f = lerp(lo, hi, j / R); pos.push(s * Math.max(0.02, half(t) * (0.36 + 0.64 * Math.pow(f, 0.62)) - inset), KEEL + rise(t) + f * H, (t - 0.5) * LEN); uv.push(s > 0 ? 1 - t : t, j / R); }
    for (let i = 0; i < seg; i++) for (let j = 0; j < R; j++) { const a = base + i * (R + 1) + j, b = a + 1, c = a + R + 1, d = c + 1; if ((s > 0) === out) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** The side of a Soumbédioune pirogue: bands, teeth, lozenges, a name, an eye at the bow. All of it invented. */
const hullPaint = () => paint(2048, 256, (g, w, h) => {
  g.fillStyle = '#f7efdc'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#c93226'; g.fillRect(0, 0, w, 40); g.fillStyle = '#f4b61f'; g.fillRect(0, 40, w, 14); g.fillStyle = '#1b5fa8'; g.fillRect(0, 186, w, 70); g.fillStyle = '#15803d'; g.fillRect(0, 172, w, 14);
  for (let x = 0; x < w; x += 44) { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x, 40); g.lineTo(x + 22, 6); g.lineTo(x + 44, 40); g.fill(); g.fillStyle = '#f4b61f'; g.beginPath(); g.moveTo(x, 186); g.lineTo(x + 22, 216); g.lineTo(x + 44, 186); g.fill(); }
  const loz = (x: number, c: string, c2: string) => { g.fillStyle = c; g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 46, 113); g.lineTo(x, 162); g.lineTo(x - 46, 113); g.fill(); g.fillStyle = c2; g.beginPath(); g.moveTo(x, 86); g.lineTo(x + 25, 113); g.lineTo(x, 140); g.lineTo(x - 25, 113); g.fill(); };
  for (let i = 0; i < 6; i++) { loz(330 + i * 92, ['#c93226', '#1b5fa8', '#15803d'][i % 3], '#f4b61f'); loz(1420 + i * 92, ['#1b5fa8', '#15803d', '#c93226'][i % 3], '#f7efdc'); }
  g.font = "400 108px 'CT Anton', Impact, sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 12; g.strokeStyle = '#f4b61f'; g.strokeText('YAAY FATOU', 1110, 116); g.fillStyle = '#14213d'; g.fillText('YAAY FATOU', 1110, 116);
  g.fillStyle = '#fff'; g.beginPath(); g.ellipse(170, 108, 62, 36, 0, 0, 7); g.fill(); g.lineWidth = 9; g.strokeStyle = '#14213d'; g.stroke(); g.fillStyle = '#14213d'; g.beginPath(); g.arc(162, 108, 20, 0, 7); g.fill();
  g.globalAlpha = 0.1; g.fillStyle = '#3a2412'; for (let i = 0; i < 260; i++) g.fillRect(Math.random() * w, Math.random() * h, 10 + Math.random() * 60, 1.500); g.globalAlpha = 1;
});
const plankPaint = () => paint(1024, 256, (g, w, h) => { g.fillStyle = '#4f93b8'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 43) { g.fillStyle = 'rgba(12,30,46,.45)'; g.fillRect(0, y, w, 4); } for (let i = 0; i < 420; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(70,45,25,.12)'; g.fillRect(Math.random() * w, Math.random() * h, 8 + Math.random() * 70, 2); } });
/** One fish, 1 m long, nose at −x; its back and its belly in vertex colours. */
export function fishGeo(back: number, belly: number, deep: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(0.5, 12, 8), p = g.attributes.position as THREE.BufferAttribute, c = new Float32Array(p.count * 3), a = new THREE.Color(back), b = new THREE.Color(belly), k = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), taper = 1 - Math.pow(Math.max(0, x + 0.1) / 0.62, 2) * 0.86, y = p.getY(i) * deep * taper; k.copy(b).lerp(a, ease((p.getY(i) + 0.12) / 0.34)); if (x < -0.3 && Math.abs(p.getY(i)) < 0.16 && Math.abs(p.getZ(i)) > 0.2) k.set(0x111111); c.set([k.r, k.g, k.b], i * 3); p.setXYZ(i, x * 0.86, y, p.getZ(i) * deep * 0.5 * taper); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const tail = new THREE.BufferGeometry(); tail.setAttribute('position', new THREE.Float32BufferAttribute([0.34, 0, 0, 0.58, 0.2, 0, 0.5, 0, 0, 0.34, 0, 0, 0.5, 0, 0, 0.58, -0.2, 0], 3)); tail.setAttribute('color', new THREE.Float32BufferAttribute(Array(6).fill([a.r, a.g, a.b]).flat(), 3)); tail.computeVertexNormals();
  const n = g.toNonIndexed(), P = [n, tail], out = new THREE.BufferGeometry(); for (const at of ['position', 'color'] as const) { const A = P.flatMap(q => Array.from(q.attributes[at].array)); out.setAttribute(at, new THREE.Float32BufferAttribute(A, 3)); } n.computeVertexNormals(); g.dispose(); out.setAttribute('normal', new THREE.Float32BufferAttribute(P.flatMap(q => Array.from(q.attributes.normal.array)), 3)); return out;
}
export function pirogue(boat: THREE.Object3D): { flag: THREE.Mesh } {
  const wood = mat({ color: 0x9a6b40 }), dark = mat({ color: 0x5d3d24 });
  put(boat, skin(0, 1, 0, true), mat({ map: hullPaint(), roughness: 0.55 })); put(boat, skin(0, 1, 0.055, false), mat({ map: plankPaint(), roughness: 0.8 }));
  for (const s of [-1, 1]) { const pts = Array.from({ length: 29 }, (_, i) => { const t = i / 28; return new THREE.Vector3(s * (half(t) - 0.02), KEEL + rise(t) + H + 0.015, (t - 0.5) * LEN); }); put(boat, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.055, 6), mat({ color: 0xf4b61f, roughness: 0.5 })); }
  for (let i = 1; i < 11; i++) { const t = i / 11; put(boat, new THREE.BoxGeometry(half(t) * 0.96, 0.05, 0.07), dark, 0, KEEL + rise(t) + 0.12, (t - 0.5) * LEN); }
  put(boat, new THREE.BoxGeometry(1.15, 0.05, LEN * 0.62), wood, 0, 0.02, 0);
  for (const t of [0.16, 0.34, 0.7, 0.86]) put(boat, new THREE.BoxGeometry(half(t) * 1.66, 0.06, 0.3), wood, 0, KEEL + rise(t) + 0.66, (t - 0.5) * LEN);
  // the bow: a tall painted prow with its pennant; aft: crates, a jerrycan, the coiled rope
  put(boat, new THREE.CylinderGeometry(0.05, 0.1, 1.5, 6).rotateX(0.5), mat({ color: 0xc93226 }), 0, KEEL + 0.95 + H + 0.25, -LEN / 2 - 0.25);
  const flag = put(boat, new THREE.PlaneGeometry(0.8, 0.46, 8, 1).translate(0.4, 0, 0), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, map: paint(96, 56, g => { ['#0a8a43', '#fbd116', '#d7202c'].forEach((c, i) => { g.fillStyle = c; g.fillRect(i * 32, 0, 32, 56); }); g.fillStyle = '#0a8a43'; g.font = '30px serif'; g.textAlign = 'center'; g.fillText('★', 48, 39); }) }), 0, 2.45, -LEN / 2 - 0.6);
  const crate = (x: number, z: number, c: number, y = 0.05) => { const m = mat({ color: c }); for (const [w, h, d, X, Y, Z] of [[0.62, 0.05, 0.44, 0, 0, 0], [0.62, 0.3, 0.03, 0, 0.15, 0.21], [0.62, 0.3, 0.03, 0, 0.15, -0.21], [0.03, 0.3, 0.44, 0.3, 0.15, 0], [0.03, 0.3, 0.44, -0.3, 0.15, 0]] as const) put(boat, new THREE.BoxGeometry(w, h, d), m, x + X, y + Y, z + Z); };
  crate(-0.42, 2.7, 0x1f6fb2); crate(0.3, 2.75, 0xd9432b); crate(-0.1, 3.25, 0x1a8a4a);
  put(boat, new THREE.TorusGeometry(0.24, 0.045, 6, 18).rotateX(Math.PI / 2), mat({ color: 0xd8b26a }), 0.38, 0.1, 1.95); put(boat, new THREE.TorusGeometry(0.19, 0.045, 6, 18).rotateX(Math.PI / 2), mat({ color: 0xc79f58 }), 0.38, 0.18, 1.95);
  return { flag };
}
export function around(scene: THREE.Object3D, low: boolean): { far: THREE.Group[]; gulls: THREE.Mesh[] } {
  const isle = mat({ color: 0x6a5668 }); for (const [x, z, r, h] of [[-34, -120, 17, 7], [-16, -124, 9, 4], [-52, -118, 7, 3]]) { const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) p.setY(i, Math.max(0, p.getY(i)) * (0.75 + 0.25 * Math.sin(p.getX(i) * 9))); g.scale(r, h, r * 0.6).computeVertexNormals(); put(scene, g, isle, x, -0.4, z, false); }
  const far: THREE.Group[] = []; for (const [x, z, y] of [[-15, -24, 1.25], [9, -46, -0.9]]) { const g = new THREE.Group(); put(g, skin(0, 1, 0, true, 12), mat({ map: hullPaint(), side: THREE.DoubleSide })); for (let i = 0; i < 3; i++) put(g, new THREE.CapsuleGeometry(0.2, 0.7, 3, 6), mat({ color: [0x27407a, 0xf4c20d, 0x1f7a44][i] }), 0, 0.95, -1.6 + i * 1.5); g.position.set(x, 0, z); g.rotation.y = y; scene.add(g); far.push(g); }
  const gulls = Array.from({ length: low ? 3 : 7 }, (_, i) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.1, -0.7, 0, 0, 0, 0, 0.14, 0, 0, -0.1, 0, 0, 0.14, 0.7, 0, 0], 3)); g.computeVertexNormals(); const m = put(scene, g, new THREE.MeshBasicMaterial({ color: 0xfff4e0, side: THREE.DoubleSide }), 0, 0, 0, false); m.userData.k = i; return m; });
  return { far, gulls };
}
