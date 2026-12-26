import type * as THREE from 'three';
import { Mold, part, type V } from './mold';
import type { CellId } from './paint';
import { CHUNK, ZONES, rng, type Rnd, type Zone, type ZoneId } from './track';
import { POST, posts } from './sim';

/**
 * The street's sides, a piece of 48 m at a time and a side at a time, in the street's own metres (x left, z along). Three of each for every district; the graphics chip bends them
 * along the road (stuff.ts), so they are built once. Two meshes a piece: what is solid, and what is cut out (leaves, railings, nets).
 */
export interface Piece { solid: THREE.BufferGeometry; leaf: THREE.BufferGeometry | null }
const PAINT: Record<ZoneId, number[]> = {
  plateau: [0xf0dfba, 0xe6cf9f, 0xe0b886, 0xf3ead6, 0xd2c19f, 0xdba878], marche: [0xecc985, 0xdf9a62, 0xb5d3c6, 0xeedcb0, 0xdb8a64, 0xcdbd8a], medina: [0xeeb765, 0xdd7f57, 0x9fcdb4, 0x84b9cd, 0xf0d692, 0xe0948a, 0xd2bf9a], corniche: [0xf7efde, 0xefdcb8, 0xf2e2c4, 0xe0cda8],
  vdn: [0xefe4cc, 0xd9c096, 0xc6cdc4, 0xe6c48e, 0xafc0bc], pikine: [0xe0ab62, 0xada390, 0xcf7f50, 0x7fb3ba, 0xe9d29f, 0xbca172], yoff: [0xf4ecd9, 0xa3cddb, 0xf0d494, 0xd8e6dc, 0xccb182] };
const TRIM = [0x2f7f8f, 0x8f3324, 0x2f6b3f, 0xc98a2b, 0x5b4632, 0x1f4f8f];
const WIN: CellId[] = ['shutA', 'shutB', 'alu', 'grille'], DOORS: CellId[] = ['doorA', 'doorB', 'doorC'], SHOP: CellId[] = ['shop0', 'shop1', 'shop2', 'shop3', 'shop4', 'shop5', 'shop6', 'shop7'], SHOPSIGN = [0, 10, 8, 1, 3, 6, 4, 9];
const F = 3.15, BAY = 3.3;
interface House { floors: number; shops: number; paint: number; trim: number; r: Rnd; zone: ZoneId; back?: number }

/** One house: its front at z = 0 facing +z, centred on x. Built bay by bay, with real slabs, balconies and awnings: what moves past the eye is the relief. */
function house(m: Mold, c: Mold, w: number, o: House) {
  const { r, floors, paint, trim } = o, bays = Math.max(1, Math.round(w / BAY)), b = w / bays, H = floors * F + 0.5, deep = 9, x0 = -w / 2, modern = o.zone === 'vdn' || o.zone === 'corniche' ? r() < 0.6 : o.zone === 'plateau' && r() < 0.4, wall: CellId = r() < 0.5 ? 'wallA' : 'wallB', win = WIN[Math.floor(r() * 4)], raw = o.zone === 'pikine' && r() < 0.35;
  m.foot = null; const W: CellId = raw ? 'block' : wall, P = raw ? 0xe8e0d2 : paint;
  for (let i = 0; i < bays; i++) m.quad([x0 + i * b, 0, 0], [x0 + (i + 1) * b, 0, 0], [x0 + (i + 1) * b, H, 0], [x0 + i * b, H, 0], P, part(W, i / bays, 0, (i + 1) / bays, 1), [0.86, 1]);
  m.quad([x0, 0, -deep], [x0, 0, 0], [x0, H, 0], [x0, H, -deep], P, raw ? 'block' : 'wallB', [0.8, 0.98]); m.quad([-x0, 0, 0], [-x0, 0, -deep], [-x0, H, -deep], [-x0, H, 0], P, raw ? 'block' : 'wallB', [0.8, 0.98]);
  if (floors < 3) m.quad([x0, H - 0.35, 0], [-x0, H - 0.35, 0], [-x0, H - 0.35, -deep], [x0, H - 0.35, -deep], 0xcbbfa8, null, [0.8, 0.8]);
  if (!o.shops && !raw) m.box(w + 0.04, 0.95, 0.08, 0, 0, 0.04, trim, { skip: 'b', t: null });
  m.box(w + 0.1, 0.5, 0.16, 0, H - 0.25, 0.02, raw ? 0xb8b0a2 : 0xf3ead8, { skip: 'b' });
  for (let f = 0; f < floors; f++) {
    const y = f * F; if (f) m.box(w + 0.06, 0.2, 0.18, 0, y - 0.1, 0.05, modern ? 0xf6f1e6 : 0xd9ccb4, { skip: 'b' });
    let loggia = f > 0 && r() < (modern ? 0.7 : 0.45);
    for (let i = 0; i < bays; i++) {
      const x = x0 + (i + 0.5) * b;
      if (f === 0) {
        if (i < o.shops) { const k = Math.floor(r() * 8); m.quad([x - b * 0.46, 0.04, 0.05], [x + b * 0.46, 0.04, 0.05], [x + b * 0.46, 2.45, 0.05], [x - b * 0.46, 2.45, 0.05], 0xffffff, SHOP[k]); const q = SHOPSIGN[k]; m.at(x, 2.5, 0.1, () => m.box(b * 0.95, 0.6, 0.1, 0, 0, 0, 0xffffff, { f: `sign${q}` as CellId, skip: 'b' }), 0, 0.09);
          if (r() < 0.62) { const s = r(), cell: CellId = s < 0.3 ? 'stripe' : s < 0.55 ? 'stripe2' : s < 0.8 ? 'tin' : (`wax${Math.floor(r() * 4)}` as CellId), l = 1.35 + r() * 0.5; m.quad([x - b * 0.5, 2.12, l], [x + b * 0.5, 2.12, l], [x + b * 0.5, 2.62, 0.12], [x - b * 0.5, 2.62, 0.12], 0xffffff, cell); m.quad([x + b * 0.5, 2.1, l], [x - b * 0.5, 2.1, l], [x - b * 0.5, 2.6, 0.12], [x + b * 0.5, 2.6, 0.12], 0x8a7a68, cell); m.quad([x - b * 0.5, 1.92, l], [x + b * 0.5, 1.92, l], [x + b * 0.5, 2.12, l], [x - b * 0.5, 2.12, l], 0xffffff, cell); } }
        else if (r() < 0.36) { const d = DOORS[Math.floor(r() * 3)]; m.box(1.5, 0.18, 0.5, x, 0, 0.2, 0xb9ab94, { skip: 'b' }); m.quad([x - 0.72, 0.18, 0.09], [x + 0.72, 0.18, 0.09], [x + 0.72, 2.5, 0.09], [x - 0.72, 2.5, 0.09], 0xffffff, d); m.box(1.9, 0.12, 0.7, x, 2.62, 0.3, 0xd9ccb4, { skip: 'b', floor: true }); }
        else if (r() < 0.75) m.quad([x - 0.62, 1.05, 0.09], [x + 0.62, 1.05, 0.09], [x + 0.62, 2.45, 0.09], [x - 0.62, 2.45, 0.09], 0xffffff, r() < 0.5 ? 'grille' : 'shutA');
        continue;
      }
      if (loggia && i % 2 === 0) { m.box(b * 0.96, 0.14, 1.05, x, y - 0.04, 0.52, 0xf0e6d2, { skip: 'b', floor: true }); m.quad([x - 0.7, y + 0.1, 0.05], [x + 0.7, y + 0.1, 0.05], [x + 0.7, y + 2.35, 0.05], [x - 0.7, y + 2.35, 0.05], 0xffffff, 'porte'); if (r() < 0.45) m.box(b * 0.96, 0.92, 0.09, x, y + 0.1, 1.0, 0xffffff, { f: 'claustra', b: 'claustra', skip: '' }); else { for (let k = 0; k <= 7; k++) m.box(0.05, 0.9, 0.05, x - b * 0.46 + k * b * 0.92 / 7, y + 0.1, 1.0, 0x2c2a28, { skip: 'bt' }); m.box(b * 0.96, 0.07, 0.07, x, y + 0.98, 1.0, 0x2c2a28, { skip: 'b' }); }
        if (r() < 0.4) c.quad([x - 0.9, y + 0.35, 1.08], [x + 0.2, y + 0.35, 1.08], [x + 0.2, y + 1.1, 1.08], [x - 0.9, y + 1.1, 1.08], 0xffffff, `wax${Math.floor(r() * 4)}` as CellId); continue; }
      const ww = win === 'alu' ? 1.05 : 0.68; if (r() < 0.93) m.quad([x - ww, y + 0.95, 0.06], [x + ww, y + 0.95, 0.06], [x + ww, y + 2.5, 0.06], [x - ww, y + 2.5, 0.06], 0xffffff, r() < 0.8 ? win : WIN[Math.floor(r() * 4)]); if (modern) m.box(ww * 2 + 0.3, 0.09, 0.42, x, y + 2.58, 0.2, 0xf6f1e6, { skip: 'b', floor: true }); if (r() < 0.24) m.box(0.8, 0.55, 0.34, x + b * 0.32, y + 0.3, 0.18, 0xffffff, { f: 'ac', skip: 'b' });
    }
    loggia = false;
  }
  // the roof tells the rest: a tank, irons left for the next floor, washing
  if (r() < 0.6) m.tube([[x0 * 0.4, H, -2.5, 0.62], [x0 * 0.4, H + 1.25, -2.5, 0.62]], r() < 0.5 ? 0x22252a : 0xe8e2d4, 9);
  if (o.zone !== 'corniche' && r() < 0.55) for (let i = 0; i <= bays; i++) for (const q of [0, 0.16]) m.box(0.04, 0.9 + r() * 0.5, 0.04, x0 + i * b * 0.98 + q, H, -0.2, 0x7a4b30, { skip: 'bt' });
  if (floors < 4 && r() < 0.45) { let x = x0 + 0.6; while (x < -x0 - 1.4) { const q = 0.7 + r() * 0.7; c.quad([x, H + 0.35, -1.1], [x + q, H + 0.35, -1.1], [x + q, H + 1.55, -1.1], [x, H + 1.55, -1.1], 0xffffff, r() < 0.7 ? (`wax${Math.floor(r() * 4)}` as CellId) : 'mattress'); x += q + 0.15; } }
}

/** A neem: a bare trunk that forks, a round crown of small leaves, light on top. */
export function tree(m: Mold, c: Mold, x: number, z: number, h: number, R: number, r: Rnd, flower = false) {
  const lean = (r() - 0.5) * 0.7; m.tube([[x, 0, z, 0.2], [x + lean * 0.3, h * 0.42, z, 0.15], [x + lean, h * 0.72, z + 0.1, 0.12]], 0xd9ccb8, 7, 'bark', false); m.tube([[x + lean * 0.3, h * 0.42, z, 0.12], [x - 0.7 + lean, h * 0.72, z + 0.3, 0.06]], 0xd9ccb8, 5, 'bark', false); m.box(0.46, 0.9, 0.46, x, 0, z, 0xf4efe4, { skip: 't', taper: 0.9 });
  const cy = h * 0.8; for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + r(), up = i % 3 === 0 ? 0.75 : i % 3 === 1 ? 0.12 : -0.25, q = i % 3 === 0 ? 0.3 : 0.62, px = x + lean + Math.cos(a) * R * q, pz = z + Math.sin(a) * R * q, py = cy + up * R * 0.75, s = R * (1.15 + r() * 0.35), n: V = [Math.cos(a) * 0.5, 0.75 + up * 0.4, Math.sin(a) * 0.5], tt = a + 1.2 + r(); c.card([px, py, pz], [Math.cos(tt), 0.1, Math.sin(tt)], [Math.sin(tt) * -0.22, 0.97, Math.cos(tt) * 0.22], s * 1.25, s, flower ? 0xffffff : [0xffffff, 0xeef4d8, 0xf6ead0][i % 3], flower && i % 2 ? 'flower' : 'leaf', n, [0.6, 1.05]); }
}
export function palm(m: Mold, c: Mold, x: number, z: number, h: number, r: Rnd) {
  const lean = (r() - 0.5) * 1.6; m.tube([[x, 0, z, 0.24], [x + lean * 0.2, h * 0.35, z, 0.16], [x + lean * 0.6, h * 0.75, z, 0.13], [x + lean, h, z, 0.15]], 0xe6d8c0, 7, 'bark', false); m.box(0.5, 1.1, 0.5, x, 0, z, 0xf6f2e8, { skip: 't', taper: 0.86 }); const cx = x + lean;
  for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283 + r() * 0.3, l = 2.7 + r() * 0.7, dx = Math.cos(a), dz = Math.sin(a), w = 0.62, sx = -dz * w, sz = dx * w, up = 0.5 + r() * 0.5; const p: V[] = [[cx, h, z], [cx + dx * l * 0.5, h + up, z + dz * l * 0.5], [cx + dx * l, h - 0.5 - r() * 0.7, z + dz * l]]; for (let k = 0; k < 2; k++) { const A = p[k], B = p[k + 1], q = part('frond', k * 0.5, 0, k * 0.5 + 0.5, 1); c.quad([A[0] + sx, A[1], A[2] + sz], [A[0] - sx, A[1], A[2] - sz], [B[0] - sx, B[1], B[2] - sz], [B[0] + sx, B[1], B[2] + sz], 0xffffff, null, [0.75, 1], [dx * 0.3, 0.9, dz * 0.3]); c.fixUv(q); } }
}
function lamp(m: Mold, x: number, z: number, toRoad: number, two: boolean) { m.tube([[x, 0, z, 0.1], [x, 6.4, z, 0.06], [x + toRoad * 0.5, 7.1, z, 0.05], [x + toRoad * 1.9, 7.3, z, 0.05]], 0x8d9194, 6); m.box(0.62, 0.1, 0.26, x + toRoad * 2, 7.24, z, 0xf4f1e2, { floor: true }); if (two) { m.tube([[x, 6.4, z, 0.05], [x - toRoad * 1.4, 7.2, z, 0.05]], 0x8d9194, 5); m.box(0.5, 0.1, 0.26, x - toRoad * 1.5, 7.14, z, 0xf4f1e2, { floor: true }); } }
function pole(m: Mold, x: number, z: number) { m.tube([[x, 0, z, 0.13], [x, 8, z, 0.09]], 0x7d6a54, 6); m.box(1.8, 0.1, 0.1, x, 7.4, z, 0x6a5742, { floor: true }); m.box(1.3, 0.1, 0.1, x, 6.9, z, 0x6a5742, { floor: true }); }
/** A bundle of wires that sags from post to post, along the whole piece (it bends with the road). */
function wires(m: Mold, x: number, y: number) { const keep = m.anchor; m.anchor = null; for (const [dx, dy] of [[0.7, 0.05], [-0.5, 0], [0.1, -0.5]] as const) for (let i = 0; i < 8; i++) { const z0 = i * 6, z1 = z0 + 6, s = (z: number) => { const u = ((z - POST.at + POST.every) % POST.every) / POST.every; return -4 * u * (1 - u) * 0.75; }; m.quad([x + dx, y + dy + s(z0), z0], [x + dx, y + dy + s(z1), z1], [x + dx, y + dy + 0.045 + s(z1), z1], [x + dx, y + dy + 0.045 + s(z0), z0], 0x201c1a); m.quad([x + dx, y + dy + s(z1), z1], [x + dx, y + dy + s(z0), z0], [x + dx, y + dy + 0.045 + s(z0), z0], [x + dx, y + dy + 0.045 + s(z1), z1], 0x201c1a); } m.anchor = keep; }
function boundary(m: Mold, x: number, face: number, h: number, color: number, cell: CellId) { const k = m.anchor; m.anchor = null; for (let i = 0; i < 12; i++) { const z0 = i * 4, z1 = z0 + 4, u = part(cell, (i % 4) / 4, 0, (i % 4 + 1) / 4, 0.72); if (face > 0) m.quad([x, 0, z1], [x, 0, z0], [x, h, z0], [x, h, z1], color, u, [0.75, 0.95]); else m.quad([x, 0, z0], [x, 0, z1], [x, h, z1], [x, h, z0], color, u, [0.75, 0.95]); } m.anchor = k; }

/** Builds piece `v` of a district's side; `sg` + for the right-hand side. */
export function piece(z: Zone, sg: 1 | -1, v: number): Piece {
  const m = new Mold(), c = new Mold(), r = rng(v * 977 + z.id.length * 131 + z.id.charCodeAt(0) * 17 + (sg > 0 ? 5 : 0)), lim = sg > 0 ? z.limR : z.limL, X = -sg * lim, ry = sg * Math.PI / 2, inn = sg;   // `inn`: the way to the road along x
  const face = (zc: number, f: () => void, off = 0) => { m.anchor = c.anchor = zc; const t = X - inn * off; m.at(t, 0, zc, () => c.at(t, 0, zc, f, ry), ry); m.anchor = c.anchor = null; };
  const P = PAINT[z.id], pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const kind = posts(z, sg);
  if (z.beach && sg < 0) {
    // the sea side: palms, a low painted wall with ways down, boats and huts on the sand
    if (z.id === 'corniche') { m.anchor = null; for (let i = 0; i < 24; i++) { if (i % 8 >= 5) continue; const x = z.half + z.walkL - 0.1; m.box(0.28, 0.5, 1.86, x, 0.1, i * 2 + 1, i % 2 ? 0xf6f1e4 : 0xd9a441, { taper: 0.9 }); } }
    for (let i = 0; i < 2; i++) { const zz = POST.at + i * 24; m.anchor = c.anchor = zz; palm(m, c, z.half + POST.off, zz, 6.6 + r() * 1.6, r); }
    for (let i = 0; i < 2; i++) if (r() < 0.7) { const zz = 6 + i * 22 + r() * 10, x = lim - 7 - r() * 2; m.anchor = c.anchor = zz; if (r() < 0.6) m.at(x, -3.1, zz, () => pirogueMold(m, r() < 0.5 ? 'hull' : 'hull2'), Math.PI / 2 + r() * 0.5); else { for (const [a, b] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) m.box(0.12, 2.6, 0.12, x + a, -3.1, zz + b, 0x8a6a48, { skip: 't' }); m.box(3.6, 0.22, 3.6, x, -0.6, zz, 0xb98f52, { taper: 0.6, all: 'wood', floor: true }); } }
    m.anchor = c.anchor = null; return { solid: m.build(), leaf: c.triangles ? c.build() : null };
  }
  if (z.id === 'vdn' && sg < 0) {
    m.anchor = null; for (let i = 0; i < 24; i++) m.box(0.5, 0.85, 1.98, -X, 0, i * 2 + 1, i % 4 < 2 ? 0xf2ecdf : 0xc9c2b4, { taper: 0.55, skip: 'fb' });
    for (let i = 0; i < 2; i++) { const zz = POST.at + 12 + i * 24; m.anchor = c.anchor = zz; if (i) lamp(m, -X + 1.2, zz, -1, true); else palm(m, c, -X + 1.4, zz, 6, r); } boundary(m, -X + 22, -1, 5.5, 0xe9ddc4, 'wallB'); for (let i = 0; i < 3; i++) { const zz = 8 + i * 16; m.anchor = c.anchor = zz; m.at(-X + 24, 0, zz, () => c.at(-X + 24, 0, zz, () => house(m, c, 13, { floors: 2 + Math.floor(r() * 4), shops: 2, paint: pick(P), trim: pick(TRIM), r, zone: 'vdn' }), -Math.PI / 2), -Math.PI / 2); }
    m.anchor = c.anchor = null; return { solid: m.build(), leaf: c.triangles ? c.build() : null };
  }
  boundary(m, X - inn * 0.7, sg, z.id === 'vdn' ? 2.4 : 2.7, pick(P), r() < 0.5 && z.id !== 'plateau' ? 'block' : 'wallB');
  let at = 0; const set = z.id === 'vdn' ? 4 : 0;
  while (at < CHUNK - 0.5) {
    const left = CHUNK - at; let w = z.id === 'plateau' ? 12 + r() * 6 : z.id === 'marche' ? 9 + r() * 5 : z.id === 'corniche' ? 12 + r() * 6 : z.id === 'vdn' ? 13 + r() * 7 : 8 + r() * 5; if (left - w < 7) w = left; const zc = at + w / 2, k = r();
    if (z.id === 'corniche' && k < 0.42) face(zc, () => { m.box(w, 2.5, 0.3, 0, 0, -0.15, pick(P), { f: 'wallA' }); m.box(w + 0.1, 0.16, 0.5, 0, 2.5, -0.15, 0xf6f1e6); for (let i = 0; i < 3; i++) c.card([-w / 3 + i * w / 3, 2.6, 0.25], [1, 0, 0], [0, 0.95, 0.3], w / 3 * 1.15, 1.9, 0xffffff, i % 2 ? 'leaf' : 'flower', [0, 0.8, 0.6], [0.75, 1.05]); tree(m, c, w * 0.2, -3.5, 7, 2.6, r); });
    else if ((z.id === 'medina' || z.id === 'pikine') && k < 0.2) face(zc, () => { const mu: CellId = r() < 0.5 ? 'mural0' : 'mural1'; m.box(w, 2.9, 0.3, 0, 0, -0.15, 0xf0e2c2, { f: 'wallA' }); m.quad([-w / 2 + 0.5, 0.35, 0.03], [w / 2 - 0.5, 0.35, 0.03], [w / 2 - 0.5, 2.6, 0.03], [-w / 2 + 0.5, 2.6, 0.03], 0xffffff, mu); m.box(w, 0.14, 0.42, 0, 2.9, -0.15, 0xcfc2aa); tree(m, c, -w * 0.15, -2.6, 6.4, 2.5, r); });
    else if (z.id === 'pikine' && k < 0.36) face(zc, () => { m.box(w * 0.92, 2.5, 4, 0, 0, -2, 0xffffff, { all: 'tin', top: 0xb9b2a6 }); m.quad([-1.3, 0, 0.06], [1.3, 0, 0.06], [1.3, 2.1, 0.06], [-1.3, 2.1, 0.06], 0xffffff, pick(SHOP)); m.quad([-w * 0.46, 2.2, 1.6], [w * 0.46, 2.2, 1.6], [w * 0.46, 2.6, 0], [-w * 0.46, 2.6, 0], 0xffffff, 'tin'); m.quad([w * 0.46, 2.18, 1.6], [-w * 0.46, 2.18, 1.6], [-w * 0.46, 2.58, 0], [w * 0.46, 2.58, 0], 0x6d655a, 'tin'); });
    else if (z.id === 'vdn' && k < 0.2) face(zc, () => { m.box(0.3, 5, 0.3, -2.6, 0, 3, 0x6d7072); m.box(0.3, 5, 0.3, 2.6, 0, 3, 0x6d7072); m.box(8.6, 2.9, 0.25, 0, 4.6, 3, 0xe8e2d4, { f: 'billboard', floor: true }); tree(m, c, w * 0.3, 0.5, 6, 2.6, r); }, set);
    else { const n = z.id === 'plateau' ? 3 + Math.floor(r() * 4) : z.id === 'marche' ? 2 + Math.floor(r() * 2) : z.id === 'corniche' ? 2 + Math.floor(r() * 4) : z.id === 'vdn' ? 2 + Math.floor(r() * 5) : 1 + Math.floor(r() * 2.3), bays = Math.max(1, Math.round((w - 0.3) / BAY)), shops = z.id === 'marche' ? bays : z.id === 'plateau' ? (r() < 0.75 ? bays : 1) : z.id === 'corniche' ? (r() < 0.3 ? 2 : 0) : r() < 0.55 ? 1 + Math.floor(r() * 2) : 0; face(zc, () => house(m, c, w - 0.3, { floors: n, shops: Math.min(shops, bays), paint: pick(P), trim: pick(TRIM), r, zone: z.id }), set); }
    at += w;
  }
  // the kerb's own: posts, trees, wires (sim.ts knows where they stand)
  const kx = -sg * (z.half + POST.off); if (kind) for (let i = 0; i < 2; i++) { const zz = POST.at + i * 24; m.anchor = c.anchor = zz; if (z.id === 'medina' || z.id === 'pikine' || z.id === 'yoff') pole(m, kx, zz); else if ((i + v) % 2 && z.id !== 'vdn') { m.anchor = c.anchor = zz; if (z.id === 'corniche') palm(m, c, kx, zz, 6.5, r); else tree(m, c, kx, zz, 7.6, 2.9, r); } else lamp(m, kx, zz, inn, false); }
  if (z.id === 'medina' || z.id === 'pikine' || z.id === 'yoff') wires(m, kx, 7.5);
  // over the street: cloth in the market, washing and flags in the back streets
  if (sg > 0 && (z.id === 'marche' || z.id === 'medina')) for (let i = 0; i < (z.id === 'marche' ? 3 : 1); i++) { const zz = 6 + i * 15 + r() * 6, W2 = z.limR + z.limL; m.anchor = c.anchor = zz; if (z.id === 'marche' && i % 2 === 0) { const cell = pick(['wax0', 'wax1', 'wax2', 'wax3', 'stripe'] as CellId[]); for (let q = 0; q < 6; q++) { const a = -z.limL + q * W2 / 6, b = a + W2 / 6, sag = (x: number) => 5 + 0.9 * (x / z.limR) ** 2; c.quad([-b, sag(b), zz + 1.4], [-a, sag(a), zz + 1.4], [-a, sag(a) + 0.1, zz - 1.4], [-b, sag(b) + 0.1, zz - 1.4], 0xffffff, cell, [1, 1], [0, 1, 0]); } } else for (let q = 0; q < 12; q++) { const a = -z.limL + 0.4 + q * (W2 - 0.8) / 12, y = 5.2 + 1.1 * (a / z.limR) ** 2; const C = [0x1f8a55, 0xf2c230, 0xd6332a][q % 3]; c.quad([-(a + 0.28), y - 0.62, zz], [-(a + 0.3), y - 0.62, zz], [-a, y, zz], [-(a + 0.6), y, zz], C, null, [1, 1], [0, 0.5, -0.8]); } }
  if (z.id === 'plateau' || z.id === 'corniche') { m.anchor = null; if (sg > 0 || !z.beach) for (let i = 0; i < 24; i++) m.box(0.2, 0.17, 1.99, -sg * (z.half + 0.02), 0, i * 2 + 1, i % 2 ? 0x24211f : 0xf4efe2, { skip: 'fb' }); }
  m.anchor = c.anchor = null; return { solid: m.build(), leaf: c.triangles ? c.build() : null };
}

/** A painted pirogue lying along z, 8.4 m, on the sand. */
export function pirogueMold(m: Mold, cell: CellId) {
  const S: [z: number, w: number, lo: number, hi: number][] = [[-4.2, 0.12, 0.75, 1.35], [-3.2, 0.42, 0.28, 1.0], [-1.6, 0.68, 0.06, 0.84], [0, 0.75, 0, 0.8], [1.6, 0.68, 0.06, 0.86], [3.2, 0.42, 0.32, 1.12], [4.3, 0.1, 0.95, 1.6]];
  for (let i = 0; i < S.length - 1; i++) { const a = S[i], b = S[i + 1], u = part(cell, i / 6, 0, (i + 1) / 6, 1); m.quad([a[1], a[2] + 0.12, a[0]], [b[1], b[2] + 0.12, b[0]], [b[1] * 1.18, b[3], b[0]], [a[1] * 1.18, a[3], a[0]], 0xffffff, u, [0.8, 1], [1, 0.25, 0]); m.quad([-b[1], b[2] + 0.12, b[0]], [-a[1], a[2] + 0.12, a[0]], [-a[1] * 1.18, a[3], a[0]], [-b[1] * 1.18, b[3], b[0]], 0xffffff, u, [0.8, 1], [-1, 0.25, 0]); m.quad([a[1], a[3] - 0.18, a[0]], [-a[1], a[3] - 0.18, a[0]], [-b[1], b[3] - 0.18, b[0]], [b[1], b[3] - 0.18, b[0]], 0x9a7148, 'wood', [0.6, 0.6], [0, 1, 0]); }
  for (const z of [-1.8, 0, 1.8]) m.box(1.4, 0.07, 0.26, 0, 0.72, z, 0xe8d2a8, { all: 'wood' });
}
export const ALL_PIECES = 3;
export function allPieces(ids: readonly ZoneId[]): Map<string, Piece> { const o = new Map<string, Piece>(); for (const id of ids) for (const sg of [1, -1] as const) for (let v = 0; v < ALL_PIECES; v++) o.set(`${id}${sg}${v}`, piece(ZONES[id], sg, v)); return o; }
