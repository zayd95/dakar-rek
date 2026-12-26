import * as THREE from 'three';
import { UV, type CellId, type Rect } from './paint';

/**
 * A small modeller: boxes, tubes, balls and cards written into one indexed buffer with painted corners, for the street's shared material (stuff.ts).
 * Frame: x left, y up, z forward (the game's own: front = +z). `anchor` keeps a house or a tree stiff when the street bends under it: every corner built while it is
 * set turns with the road at that z; without it a thing bends with the road.
 */
export type V = readonly [number, number, number];
type Skin = CellId | Rect | null;
const col = new THREE.Color();
export class Mold {
  private P: number[] = []; private N: number[] = []; private C: number[] = []; private U: number[] = []; private A: number[] = []; private B: number[] = []; private I: number[] = [];
  anchor: number | null = null; /** Rigid part, for the riders (bones). */ bone = 0;
  /** Corners darken toward the ground: multiplier at y ≤ y0, gone at y0 + h. */ foot: { k: number; y0: number; h: number } | null = null;
  private m = new THREE.Matrix4(); private nm = new THREE.Matrix3(); private stack: THREE.Matrix4[] = []; private v = new THREE.Vector3(); private n = new THREE.Vector3();
  get triangles() { return this.I.length / 3; }
  at(x: number, y: number, z: number, f: () => void, ry = 0, rx = 0, rz = 0, s: number | V = 1) { this.stack.push(this.m.clone()); const k: V = typeof s === 'number' ? [s, s, s] : s; this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(k[0], k[1], k[2]))); this.nm.getNormalMatrix(this.m); f(); this.m = this.stack.pop()!; this.nm.getNormalMatrix(this.m); }
  private vert(p: V, n: V, c: number, u: number, v: number, dark = 1): number {
    this.v.set(p[0], p[1], p[2]).applyMatrix4(this.m); this.n.set(n[0], n[1], n[2]).applyMatrix3(this.nm).normalize(); let k = dark; if (this.foot) { const q = Math.min(1, Math.max(0, (this.v.y - this.foot.y0) / this.foot.h)); k *= this.foot.k + (1 - this.foot.k) * q; }
    this.P.push(this.v.x, this.v.y, this.v.z); this.N.push(this.n.x, this.n.y, this.n.z); col.setHex(c, THREE.LinearSRGBColorSpace); this.C.push(col.r * k, col.g * k, col.b * k); this.U.push(u, v); this.A.push(this.anchor ?? this.v.z); this.B.push(this.bone); return this.P.length / 3 - 1;
  }
  /** a b c d counter-clockwise from the side it faces: bottom left, bottom right, top right, top left. `dark`: shade of the bottom and top corners. */
  quad(a: V, b: V, c: V, d: V, color: number, skin: Skin = null, dark: readonly [number, number] = [1, 1], normal?: V) {
    const r = rect(skin); let n = normal; if (!n) { const e: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f: V = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; }
    const i = this.vert(a, n, color, r[0], r[1], dark[0]); this.vert(b, n, color, r[2], r[1], dark[0]); this.vert(c, n, color, r[2], r[3], dark[1]); this.vert(d, n, color, r[0], r[3], dark[1]); this.I.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** A box by its size and the middle of its floor. `skins`: f front (+z), b back, l (+x), r (−x), t top. `skip`: faces left out ('b', 'o' floor always). */
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, o: { f?: Skin; b?: Skin; l?: Skin; r?: Skin; t?: Skin; all?: Skin; skip?: string; top?: number; floor?: boolean; taper?: number } = {}) {
    const x0 = x - w / 2, x1 = x + w / 2, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2, t = o.taper ?? 1, X0 = x - w / 2 * t, X1 = x + w / 2 * t, Z0 = z - d / 2 * t, Z1 = z + d / 2 * t, s = o.skip ?? '', S = (k: 'f' | 'b' | 'l' | 'r' | 't') => o[k] ?? o.all ?? null;
    if (!s.includes('f')) this.quad([x0, y, z1], [x1, y, z1], [X1, y1, Z1], [X0, y1, Z1], color, S('f')); if (!s.includes('b')) this.quad([x1, y, z0], [x0, y, z0], [X0, y1, Z0], [X1, y1, Z0], color, S('b'));
    if (!s.includes('l')) this.quad([x1, y, z1], [x1, y, z0], [X1, y1, Z0], [X1, y1, Z1], color, S('l')); if (!s.includes('r')) this.quad([x0, y, z0], [x0, y, z1], [X0, y1, Z1], [X0, y1, Z0], color, S('r'));
    if (!s.includes('t')) this.quad([X0, y1, Z1], [X1, y1, Z1], [X1, y1, Z0], [X0, y1, Z0], o.top ?? color, S('t')); if (o.floor) this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], color, null, [0.6, 0.6]);
  }
  /** A round section swept along points with a radius each; smooth sides, closed ends when `caps`. */
  tube(path: readonly (readonly [number, number, number, number, number?])[], color: number, seg = 8, skin: Skin = null, caps = true) {
    const r = rect(skin), n = path.length, rows: number[][] = []; let ref = new THREE.Vector3(0, 0, 1); const t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i < n; i++) { const p = path[i], q0 = path[Math.max(0, i - 1)], q1 = path[Math.min(n - 1, i + 1)]; t.set(q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]).normalize(); if (Math.abs(t.dot(ref)) > 0.92) ref = Math.abs(t.x) < 0.8 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0); a.crossVectors(ref, t).normalize(); b.crossVectors(t, a); const ry = p[4] ?? p[3]; const slope = n > 1 ? (q0[3] - q1[3]) / Math.max(0.001, Math.hypot(q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2])) : 0; const row: number[] = [];
      for (let k = 0; k <= seg; k++) { const w = k / seg * Math.PI * 2, c = Math.cos(w), s = Math.sin(w), nx = a.x * c + b.x * s, ny = a.y * c + b.y * s, nz = a.z * c + b.z * s; row.push(this.vert([p[0] + a.x * c * p[3] + b.x * s * ry, p[1] + a.y * c * p[3] + b.y * s * ry, p[2] + a.z * c * p[3] + b.z * s * ry], [nx + t.x * slope, ny + t.y * slope, nz + t.z * slope], color, r[0] + (r[2] - r[0]) * k / seg, r[1] + (r[3] - r[1]) * i / Math.max(1, n - 1))); } rows.push(row); }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) { const A = rows[i][k], B = rows[i][k + 1], C = rows[i + 1][k + 1], D = rows[i + 1][k]; this.I.push(A, B, C, A, C, D); }
    if (caps) for (const [i, sg] of [[0, -1], [n - 1, 1]] as const) { if (path[i][3] < 0.004) continue; const p = path[i], q = path[i === 0 ? 1 : n - 2]; const nn: V = [(p[0] - q[0]), (p[1] - q[1]), (p[2] - q[2])]; const o = this.vert([p[0], p[1], p[2]], nn, color, r[0], r[1]); const ring = rows[i].map(j => { this.P.push(this.P[j * 3], this.P[j * 3 + 1], this.P[j * 3 + 2]); const w = this.n.set(nn[0], nn[1], nn[2]).applyMatrix3(this.nm).normalize(); this.N.push(w.x, w.y, w.z); this.C.push(this.C[j * 3], this.C[j * 3 + 1], this.C[j * 3 + 2]); this.U.push(this.U[j * 2], this.U[j * 2 + 1]); this.A.push(this.A[j]); this.B.push(this.B[j]); return this.P.length / 3 - 1; }); for (let k = 0; k < seg; k++) if (sg > 0) this.I.push(o, ring[k], ring[k + 1]); else this.I.push(o, ring[k + 1], ring[k]); }
  }
  ball(rx: number, ry: number, rz: number, x: number, y: number, z: number, color: number, seg = 10, rings = 7, skin: Skin = null, from = 0, to = 1) {
    const r = rect(skin), rows: number[][] = []; for (let j = 0; j <= rings; j++) { const v = from + (to - from) * j / rings, th = v * Math.PI, sy = Math.cos(th), sr = Math.sin(th), row: number[] = []; for (let k = 0; k <= seg; k++) { const w = k / seg * Math.PI * 2, c = Math.sin(w), s = Math.cos(w); row.push(this.vert([x + rx * sr * c, y + ry * sy, z + rz * sr * s], [sr * c / rx, sy / ry, sr * s / rz], color, r[0] + (r[2] - r[0]) * k / seg, r[3] - (r[3] - r[1]) * v)); } rows.push(row); }
    for (let j = 0; j < rings; j++) for (let k = 0; k < seg; k++) { const A = rows[j][k], B = rows[j][k + 1], C = rows[j + 1][k + 1], D = rows[j + 1][k]; this.I.push(D, C, B, D, B, A); }
  }
  /** A wheel lying on the x axis. */
  wheel(r: number, w: number, x: number, y: number, z: number, tyre: number, rim: number, seg = 16) { this.at(x, y, z, () => { const t = w / 2; this.tube([[-t, 0, 0, r * 0.78], [-t * 0.9, 0, 0, r * 0.95], [-t * 0.4, 0, 0, r], [t * 0.4, 0, 0, r], [t * 0.9, 0, 0, r * 0.95], [t, 0, 0, r * 0.78]], tyre, seg); this.tube([[-t * 1.04, 0, 0, r * 0.72], [t * 1.04, 0, 0, r * 0.72]], rim, seg); this.tube([[-t * 1.3, 0, 0, r * 0.2], [t * 1.3, 0, 0, r * 0.2]], 0x6d6a64, 8); for (let k = 0; k < 5; k++) this.at(0, 0, 0, () => this.box(w * 1.12, r * 0.62, r * 0.14, 0, r * 0.1, 0, 0x2a2a2a), 0, k * Math.PI * 2 / 5); }); }
  /** A flat card seen from both sides (leaves): normal given, so a crown is lit like a ball. */
  card(c: V, right: V, up: V, w: number, h: number, color: number, skin: Skin, normal: V, dark: readonly [number, number] = [1, 1]) { const p = (a: number, b: number): V => [c[0] + right[0] * a * w / 2 + up[0] * b * h / 2, c[1] + right[1] * a * w / 2 + up[1] * b * h / 2, c[2] + right[2] * a * w / 2 + up[2] * b * h / 2]; this.quad(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), color, skin, dark, normal); }
  /** Gives the last quad another part of the sheet, turned along its length (a palm's leaf). */
  fixUv(r: Rect) { const n = this.U.length; this.U.splice(n - 8, 8, r[0], r[1], r[0], r[3], r[2], r[3], r[2], r[1]); }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), n = this.P.length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.N.map(x => Math.round(x * 127))), 3, true)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.C.map(x => Math.round(Math.min(1, Math.max(0, x)) * 255))), 3, true)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2));
    g.setAttribute('anchor', new THREE.Float32BufferAttribute(this.A, 1)); g.setAttribute('bone', new THREE.BufferAttribute(new Uint8Array(this.B), 1)); g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(this.I, 1) : new THREE.Uint16BufferAttribute(this.I, 1)); return g;
  }
}
const rect = (s: Skin): Rect => s === null ? UV.white : typeof s === 'string' ? UV[s] : s;
/** Part of a cell (0…1 across and up). */
export function part(id: CellId, u0: number, v0: number, u1: number, v1: number): Rect { const r = UV[id], w = r[2] - r[0], h = r[3] - r[1]; return [r[0] + w * u0, r[1] + h * v0, r[0] + w * u1, r[1] + h * v1]; }
