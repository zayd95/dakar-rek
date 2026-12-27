import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { HubId } from '../core/types';
import { rng } from '../core/rng';
import type { Batch } from './batch';
import { pirogue } from './city';
import { benchSeats, type Seat } from '../interact/seats';

/**
 * The football pitches of the city: one in every district, all the same pitch for the match (src/game/footballSim.ts `PITCH`: 40 × 30 m, its long side
 * along x, the surface out to ±22 × ±17 m with its top at y = 0.16, the goal mouths 6 m wide at x = ±20), each in its neighbourhood's own materials.
 * One builder (`buildPitch`) draws them all from a style; what stands around a pitch (`dress`) stays outside the ±22 × ±17 m rectangle, and nothing tall
 * stands behind a goal: the match's camera looks along x from there.
 *
 *  - Corniche: sand inside a yellow kerb on the esplanade's red pavers (the owner's drone reference, 11 Nov), as it always was.
 *  - Pikine: a terrain vague of packed ochre sand, half-buried painted tyres along its edge, hand-painted posts, a painted wall, two grand-place benches.
 *  - Plateau: a city court of concrete, white and yellow paint, railings with gaps, two street lamps, a municipal board.
 *  - Mermoz: a synthetic-turf five-a-side inside a terracotta kerb, steps for the spectators, two benches, a clipped hedge.
 *  - Almadies · Ngor: pale beach sand, blue tape for lines, rope between driftwood posts, two painted pirogues pulled up beside it, palms.
 */
const CAMP_ONLY: boolean = (() => { try { return (import.meta as { env?: Record<string, string> }).env?.VITE_CAMP_STANDALONE === '1'; } catch { return false; } })();
export const PITCH_SIZE = { w: 40, d: 30, run: 2 } as const;

export type PitchLook = 'corniche' | 'pikine' | 'plateau' | 'mermoz' | 'almadies';
export interface PitchStyle {
  look: PitchLook;
  /** The block's ground slab round the pitch, and whether it is the city's paving (textured) or bare ground. */
  ground: number; paved?: boolean;
  /** The playing surface, out to the run-off (±22 × ±17 m): its colour, and `concrete` for the textured concrete of a city court. */
  surface: number; concrete?: boolean;
  /** Worn patches on the surface (sand), or mowing stripes across the field (turf: the two colours alternate), or the field painted in one colour (a court). */
  patches?: number[]; stripes?: [number, number]; field?: number;
  /** The lines: colour, width, base height above the block's ground and thickness; `marks` adds the centre circle and the goal areas in that colour. */
  line: number; lineW: number; lineY: number; lineH: number; marks?: number;
  /** A low kerb round the surface (0.16 m: stepped over, never solid). */
  kerb?: number;
  /** The goal posts' paint, bottom to top (one colour, or bands). */
  post: number[];
}

export const PITCH_STYLES: Record<HubId, PitchStyle> = {
  corniche: { look: 'corniche', ground: 0xa9705a, surface: 0xd8bd8c, patches: [0xcdb07e], line: 0xf3ead6, lineW: 0.18, lineY: 0.055, lineH: 0.012, kerb: 0xf2c21b, post: [0xffffff] },
  pikine: { look: 'pikine', ground: 0xc7a172, surface: 0xc99c62, patches: [0xb98a52, 0xd6ad74, 0xbd9058], line: 0xf1e7d0, lineW: 0.14, lineY: 0.03, lineH: 0.012, post: [0x1a9d54, 0xf4c20d, 0xd9322b, 0xf2f2ec, 0xf2f2ec, 0xf2f2ec] },
  plateau: { look: 'plateau', ground: 0xc9c0ac, paved: true, surface: 0x9a9fa3, concrete: true, field: 0x7f8f93, line: 0xf6f6f0, lineW: 0.16, lineY: 0.03, lineH: 0.012, marks: 0xf2c21b, post: [0x2d3748, 0xf4f4f0, 0xf4f4f0, 0xf4f4f0, 0xf4f4f0] },
  mermoz: { look: 'mermoz', ground: 0xd2c29a, surface: 0x3a8a42, stripes: [0x47a04f, 0x3d9146], line: 0xffffff, lineW: 0.14, lineY: 0.03, lineH: 0.012, marks: 0xffffff, kerb: 0xc8553d, post: [0xffffff] },
  almadies: { look: 'almadies', ground: 0xe3d3a3, surface: 0xefe1b8, patches: [0xf6ebca, 0xe4d3a4, 0xf3e6c0], line: 0x2f7fc1, lineW: 0.12, lineY: 0.03, lineH: 0.012, post: [0xf4f1e6, 0x2f7fc1, 0xf4f1e6, 0x2f7fc1, 0xf4f1e6] },
};

/**
 * The ground the match and its camera need free (`HubWorld.keepClear`: no street tree, palm, stall, street furniture or parked car): the playing rectangle
 * and its run-off across the whole block's length (no tree at a goal's back post), and the street behind each goal to its far pavement, where the camera
 * stands 7 to 12 m up looking down the pitch (a crown there hides the play).
 */
export const pitchClear = (cx: number, cz: number) => [
  { x0: cx - 23, x1: cx + 23, z0: cz - 17, z1: cz + 17, why: 'pitch' },
  { x0: cx - 40, x1: cx - 23, z0: cz - 9, z1: cz + 9, why: 'pitch_goal' }, { x0: cx + 23, x1: cx + 40, z0: cz - 9, z1: cz + 9, why: 'pitch_goal' },
];

export interface PitchKit {
  plain: Batch; concrete: Batch; leaves: Batch; lampPosts: Batch; lampBulbs: Batch;
  lite: boolean; seats: Seat[]; hub: HubId;
  solid(x0: number, z0: number, x1: number, z1: number, h: number): void;
  sign(text: string, bg: string, fg: string, x: number, y: number, z: number, rotY: number, w?: number, h?: number): void;
  /** The builder's own shade tree and palm, on a random stream of the pitch's (the hub's stream is not drawn). */
  tree(x: number, z: number, s: number, flower: boolean, rnd: () => number): void;
  palm(x: number, z: number, s: number, rnd: () => number): void;
  /** A lamp's pool of light on the ground (night). */
  pool(x: number, z: number, r: number): void;
}

/** Boxes ([w, h, d, x, y (base), z, yaw]) merged into one piece of a batch: the markings of a pitch are one geometry a colour. */
type Box = [number, number, number, number, number, number, number?];
function merged(b: Batch, boxes: Box[], color: number) {
  if (!boxes.length) return;
  const geos = boxes.map(([w, h, d, x, y, z, yaw]) => { const g = new THREE.BoxGeometry(w, h, d); if (yaw) g.rotateY(yaw); g.translate(x, y + h / 2, z); return g; });
  b.geometry(mergeGeometries(geos, false)!, color, 0, 0, 0);
}

/** The pitch at (cx, cz) on the block's ground (`B`: the top of the block's slab), in a style. */
export function buildPitch(k: PitchKit, cx: number, cz: number, B: number, st: PitchStyle) {
  const { plain } = k, { w, d, run } = PITCH_SIZE;
  (st.concrete ? k.concrete : plain).box(w + run * 2, 0.02, d + run * 2, cx, B, cz, st.surface);
  if (st.patches) for (let n = 0; n < 6; n++) plain.flat(5 + (n % 3) * 2.5, 3 + (n % 2) * 2, cx - 15 + n * 6.1, B + 0.04, cz - 8 + ((n * 7) % 5) * 4, st.patches[n % st.patches.length], n * 0.5);   // trodden patches
  if (st.stripes) for (let n = 0; n < 8; n++) plain.box(w / 8, 0.008, d, cx - w / 2 + (n + 0.5) * (w / 8), B + 0.02, cz, st.stripes[n % 2]);                                             // mowing stripes
  if (st.field !== undefined) plain.box(w, 0.008, d, cx, B + 0.02, cz, st.field);
  if (st.kerb !== undefined) {
    for (const sz of [-1, 1]) plain.box(w + 4.8, 0.16, 0.4, cx, B, cz + sz * (d / 2 + run + 0.2), st.kerb);
    for (const sx of [-1, 1]) plain.box(0.4, 0.16, d + 4.8, cx + sx * (w / 2 + run + 0.2), B, cz, st.kerb);
  }
  // the touchlines, the goal lines and the halfway line
  const y = B + st.lineY, lw = st.lineW, lh = st.lineH;
  merged(plain, [[w, lh, lw, cx, y, cz - d / 2], [w, lh, lw, cx, y, cz + d / 2], [lw, lh, d, cx - w / 2, y, cz], [lw, lh, d, cx + w / 2, y, cz], [lw, lh, d, cx, y, cz]], st.line);
  if (st.marks !== undefined) {
    // the centre circle (4.5 m) and a goal area before each goal (12 × 5 m): paint only, the match knows neither
    const marks: Box[] = [], R = 4.5, N = 28;
    for (let n = 0; n < N; n++) { const a = ((n + 0.5) / N) * Math.PI * 2; marks.push([(2 * Math.PI * R) / N + 0.03, lh, lw, cx + Math.sin(a) * R, y, cz + Math.cos(a) * R, a]); }
    for (const sx of [-1, 1]) {
      const gx = cx + sx * (w / 2 - 5);
      marks.push([lw, lh, 12, gx, y, cz], [5, lh, lw, cx + sx * (w / 2 - 2.5), y, cz - 6], [5, lh, lw, cx + sx * (w / 2 - 2.5), y, cz + 6]);
    }
    merged(plain, marks, st.marks);
  }
  // the goals: two posts and a bar (the nets are the match's: src/game/football.ts)
  // (the football game on its own plays Petit Camp on these grounds, with its own small goals — src/game/campStreet.ts: no big frames there)
  if (CAMP_ONLY) { DRESS[st.look]?.(k, cx, cz, B); return; }
  const bands = st.post.length, bh = 2.4 / bands;
  for (const sx of [-1, 1]) {
    for (const pz of [-3, 3]) for (let n = 0; n < bands; n++) plain.box(0.2, bh, 0.2, cx + sx * (w / 2), B + n * bh, cz + pz, st.post[n]);
    plain.box(0.2, 0.2, 6, cx + sx * (w / 2), B + 2.4, cz, st.post[bands - 1]);
  }
  DRESS[st.look]?.(k, cx, cz, B);
}

/** A bench facing the pitch from a long side (`sz`: +1 south of it, −1 north), with its places. */
function bench(k: PitchKit, B: number, key: string, x: number, z: number, sz: number, len: number, seatCol: number, legCol: number, slab = false) {
  const yaw = sz > 0 ? Math.PI : 0;
  if (slab) k.plain.box(len, 0.45, 0.5, x, B, z, seatCol);
  else { k.plain.box(len, 0.1, 0.5, x, B + 0.38, z, seatCol); for (const o of [-1, 1]) k.plain.box(0.12, 0.38, 0.4, x + o * (len / 2 - 0.3), B, z, legCol); }
  k.seats.push(...benchSeats(`${k.hub}:pitch:bench:${key}`, x, z, yaw, B + 0.48, 'street', len, len > 2.6 ? 3 : 2));
  k.solid(x - len / 2, z - 0.25, x + len / 2, z + 0.25, 0.5);
}

const DRESS: Partial<Record<PitchLook, (k: PitchKit, cx: number, cz: number, B: number) => void>> = {
  /** Pikine's terrain vague: tyres sunk to their middle along the edge, a wall the neighbourhood painted (north), two benches and a neem (south). */
  pikine(k, cx, cz, B) {
    const { plain } = k, rnd = rng(5302), TYRE = [0xd9322b, 0xf4c20d, 0x1a9d54, 0xf2f2ec, 0x2f6fb3];
    let t = 0;
    for (const sz of [-1, 1]) for (let x = -21; x <= 21.01; x += 2.1) plain.cyl(0.36, 0.36, 0.2, cx + x, B - 0.04, cz + sz * 17.35 - 0.1, TYRE[t++ % 5], k.lite ? 8 : 12, [Math.PI / 2, 0, 0]);
    for (const sx of [-1, 1]) for (let z = -14.7; z <= 14.71; z += 2.1) if (Math.abs(z) > 4) plain.cyl(0.36, 0.36, 0.2, cx + sx * 22.35 + 0.1, B - 0.04, cz + z, TYRE[t++ % 5], k.lite ? 8 : 12, [0, 0, Math.PI / 2]);
    // the wall on the north side, in three lengths with two ways through; its south face is painted
    const wz = cz - 22.45, face = wz + 0.16, H = 2.1;
    for (const [x0, x1] of [[-21.5, -9], [-7, 7], [9, 21.5]]) {
      plain.box(x1 - x0, H, 0.3, cx + (x0 + x1) / 2, B, wz, 0xd8c7a2); plain.box(x1 - x0 + 0.1, 0.08, 0.4, cx + (x0 + x1) / 2, B + H, wz, 0xa8977a);
      k.solid(cx + x0, wz - 0.15, cx + x1, wz + 0.15, H);
    }
    const panel = (x: number, w: number, y0: number, h: number, col: number) => plain.box(w, h, 0.03, cx + x, B + y0, face, col);
    // west length: the flag's three bands and the Lions' ball
    for (const [n, col] of [0x1a9d54, 0xf4c20d, 0xd9322b].entries()) panel(-18.6 + n * 2.2, 2.2, 0.35, 1.5, col);
    plain.cyl(0.26, 0.26, 0.04, cx - 16.4, B + 1.1, face + 0.02, 0x1a9d54, 5, [Math.PI / 2, 0, 0]);
    plain.cyl(0.55, 0.55, 0.04, cx - 11.6, B + 1.1, face + 0.02, 0xf4f1e6, 12, [Math.PI / 2, 0, 0]);
    plain.cyl(0.2, 0.2, 0.05, cx - 11.6, B + 1.1, face + 0.03, 0x1d1d1f, 5, [Math.PI / 2, 0, 0]);
    // middle length: the neighbourhood's club, on a blue ground between two painted suns
    panel(0, 13.4, 0.3, 1.6, 0x1f5fa8); panel(0, 13.4, 0.3, 0.14, 0xf4c20d); panel(0, 13.4, 1.76, 0.14, 0xf4c20d);
    k.sign('ASC JÀMM · NAVÉTANES', '#1f5fa8', '#fde68a', cx, B + 1.12, face + 0.04, 0, 7.4, 0.9);
    for (const sx of [-1, 1]) plain.cyl(0.45, 0.45, 0.04, cx + sx * 5.3, B + 1.1, face + 0.03, 0xf4c20d, 10, [Math.PI / 2, 0, 0]);
    // east length: an invented advert and a faded wax pattern
    panel(12.6, 6.4, 0.3, 1.6, 0xe8742c);
    k.sign('SUNU TERRAIN', '#e8742c', '#fff4dc', cx + 12.6, B + 1.12, face + 0.04, 0, 4.6, 0.8);
    for (let n = 0; n < 6; n++) panel(16.7 + (n % 3) * 1.5, 1.1, 0.4 + Math.floor(n / 3) * 0.8, 0.6, [0x6b3fa0, 0xf4c20d, 0x2f8f4e][(n + Math.floor(n / 3)) % 3]);
    // the south side: two benches of the grand-place, a neem for the shade, spare tyres and a heap of sand
    bench(k, B, 'w', cx - 8, cz + 20.4, 1, 3, 0x6b5a4a, 0x555555); bench(k, B, 'e', cx + 7, cz + 20.4, 1, 3, 0x6b5a4a, 0x555555);
    k.tree(cx + 19.5, cz + 20.8, 1.05, false, rnd); k.tree(cx - 20, cz + 21, 0.9, false, rnd);
    for (let n = 0; n < 3; n++) plain.cyl(0.42, 0.42, 0.22, cx - 15 + (rnd() - 0.5) * 0.2, B + n * 0.22, cz + 21.2, 0x1c1c1c, 10);
    plain.blob(1.2, cx + 14, B - 0.15, cz + 21.3, 0xcfae7c, 0.45, 1);
  },

  /** The Plateau's city court: railings on a low wall along both long sides (three ways in each), a sitting wall behind each goal, lamps, slab benches. */
  plateau(k, cx, cz, B) {
    const { plain } = k, rnd = rng(1123), RAIL = 0x3d4a52, BASE = 0xbdb6a6;
    for (const sz of [-1, 1]) for (const [x0, x1] of [[-21.5, -13.5], [-10.5, 10.5], [13.5, 21.5]]) {
      const z = cz + sz * 22.5, len = x1 - x0, mx = cx + (x0 + x1) / 2;
      plain.box(len, 0.35, 0.25, mx, B, z, BASE);
      for (const ry of [0.75, 1.1]) plain.box(len, 0.05, 0.05, mx, B + ry, z, RAIL);
      for (let x = x0; x <= x1 + 0.01; x += len / Math.round(len / 2)) plain.box(0.07, 0.8, 0.07, cx + x, B + 0.35, z, RAIL);
      k.solid(cx + x0, z - 0.13, cx + x1, z + 0.13, 1.15);
    }
    for (const sx of [-1, 1]) { plain.box(0.4, 0.45, 14, cx + sx * 22.75, B, cz, 0xcfc9bb); plain.box(0.5, 0.05, 14.1, cx + sx * 22.75, B + 0.45, cz, 0xa9a394); k.solid(cx + sx * 22.75 - 0.2, cz - 7, cx + sx * 22.75 + 0.2, cz + 7, 0.5); }
    // two lamps over the south touchline, their arms toward the play
    for (const dx of [-11, 11]) {
      const x = cx + dx, z = cz + 21.3;
      k.lampPosts.cyl(0.08, 0.12, 6.4, x, 0, z, 0x3d4047, 6); k.lampPosts.box(0.1, 0.1, 1.6, x, 6.3, z - 0.8, 0x3d4047); k.lampPosts.box(0.4, 0.18, 0.7, x, 6.2, z - 1.5, 0x3d4047);
      k.lampBulbs.box(0.3, 0.06, 0.55, x, 6.14, z - 1.5, 0xffe2a0); k.pool(x, z - 1.5, 5.5);
      k.solid(x - 0.15, z - 0.15, x + 0.15, z + 0.15, 6);
    }
    bench(k, B, 'w', cx - 5, cz - 20.6, -1, 2.4, 0xd6d2c8, 0, true); bench(k, B, 'e', cx + 5, cz - 20.6, -1, 2.4, 0xd6d2c8, 0, true);
    bench(k, B, 's', cx, cz + 20.6, 1, 2.4, 0xd6d2c8, 0, true);
    k.tree(cx - 19.5, cz - 20.3, 0.9, false, rnd); k.tree(cx + 19.5, cz - 20.3, 0.95, false, rnd);
    // the town hall's board on the middle railing, toward the gare's street
    for (const o of [-2.4, 2.4]) plain.box(0.1, 2.3, 0.1, cx + o, B, cz - 22.75, RAIL);
    k.sign('TERRAIN MUNICIPAL · PLATEAU', '#14365c', '#f3ecdc', cx, B + 1.85, cz - 22.82, Math.PI, 5.2, 0.8);
  },

  /** Mermoz's five-a-side: three steps for the spectators (south), two painted benches and a clipped hedge (north), a flamboyant at each north corner. */
  mermoz(k, cx, cz, B) {
    const { plain, leaves } = k, rnd = rng(7112);
    for (let n = 0; n < 3; n++) { plain.box(18, 0.4 * (n + 1), 1.05, cx, B, cz + 19.75 + n * 1.05, n % 2 ? 0xcfc9bd : 0xdcd7cc); plain.box(18, 0.05, 0.4, cx, B + 0.4 * (n + 1), cz + 19.75 + n * 1.05 - 0.2, [0x2f6fb3, 0xc8553d, 0x2f6fb3][n]); }
    k.solid(cx - 9, cz + 19.22, cx + 9, cz + 22.4, 1.2);
    k.seats.push(...benchSeats(`mermoz:pitch:steps:w`, cx - 4.5, cz + 19.6, Math.PI, B + 0.45, 'street', 7, 4), ...benchSeats(`mermoz:pitch:steps:e`, cx + 4.5, cz + 19.6, Math.PI, B + 0.45, 'street', 7, 4));
    bench(k, B, 'w', cx - 7, cz - 20.2, -1, 3, 0x2f6fb3, 0x4a4f55); bench(k, B, 'e', cx + 7, cz - 20.2, -1, 3, 0x2f6fb3, 0x4a4f55);
    for (const [x0, x1] of [[-20, -3.5], [3.5, 20]]) {
      for (let x = x0; x <= x1; x += k.lite ? 2.4 : 1.5) leaves.blob(0.62, cx + x, B + 0.5, cz - 22.3, x % 3 < 1.5 ? 0x3f7a35 : 0x477f3a, 0.85, 0);
      k.solid(cx + x0 - 0.5, cz - 22.7, cx + x1 + 0.5, cz - 21.9, 1);
    }
    k.tree(cx - 20.3, cz - 20, 1, true, rnd); k.tree(cx + 20.3, cz - 20, 0.95, true, rnd);
    // a drinking fountain and a bin by the steps
    plain.cyl(0.22, 0.26, 0.9, cx + 11.5, B, cz + 20.6, 0x5f7f8f, 8); plain.cyl(0.3, 0.3, 0.06, cx + 11.5, B + 0.9, cz + 20.6, 0x8fa9b5, 8);
    plain.cyl(0.26, 0.22, 0.75, cx - 11.5, B, cz + 20.6, 0x2f6f4a, 8);
  },

  /**
   * Ngor's beach pitch: rope between driftwood posts round the sand (a way in at the middle of each side and at the corners), two pirogues pulled up
   * on the north side, palms on the south. (Every piece lies on one of the block's four lots, none in the lanes between them: tests/almadiesDistrict.test.ts
   * compares the street outside the lots.)
   */
  almadies(k, cx, cz, B) {
    const { plain } = k, rnd = rng(3703), WOOD = 0x8a6d4a, ROPE = 0xd8c79c;
    const post = (x: number, z: number) => plain.cyl(0.07, 0.09, 0.95, cx + x, B, cz + z, WOOD, 5);
    const xs = [1.5, 4.5, 7.5, 10.5, 13.5, 16.5, 19.5], zs = [1.6, 4.8, 8, 11.2, 14.4];
    for (const s of [-1, 1]) for (const e of [-1, 1]) {
      for (const [n, x] of xs.entries()) { post(e * x, s * 17.6); if (n) plain.box(3, 0.04, 0.04, cx + e * (x - 1.5), B + 0.78, cz + s * 17.6, ROPE); }
      for (const [n, z] of zs.entries()) { post(s * 22.6, e * z); if (n) plain.box(0.04, 0.04, 3.2, cx + s * 22.6, B + 0.78, cz + e * (z - 1.6), ROPE); }
    }
    // the pirogues (src/world/city.ts), their bows to the west, on two logs each
    for (const [dx, len, v, yaw] of [[-12, 8.6, 0, Math.PI / 2], [10.5, 7.8, 1, Math.PI / 2 + 0.1]] as const) {
      pirogue(plain, cx + dx, cz - 20.4, len, yaw, v, B + 0.12, { segments: k.lite ? 6 : 10 });
      for (const o of [-2.2, 2.2]) plain.cyl(0.11, 0.11, 2.2, cx + dx + o, B + 0.11, cz - 20.4 - 1.1, WOOD, 6, [Math.PI / 2, 0, 0]);
      k.solid(cx + dx - len / 2, cz - 21.3, cx + dx + len / 2, cz - 19.5, 0.9);
    }
    plain.blob(0.7, cx - 5.6, B + 0.05, cz - 20.8, 0x2f6f8f, 0.4, 1); plain.blob(0.5, cx - 4.7, B + 0.05, cz - 20.2, 0x3a8f7a, 0.4, 1);   // nets in a heap
    for (const [dx, col] of [[3.6, 0xd9482b], [4.3, 0xf4c20d]] as const) plain.sphere(0.24, cx + dx, B + 0.2, cz - 20.6, col);            // two buoys
    for (const [dx, dz, s] of [[-19.5, 21.2, 1.0], [-6.5, 21.5, 0.9], [8.5, 21.1, 1.05], [20.5, 21.4, 0.95], [-21, -21.3, 0.9], [21.2, -21.2, 1.0]] as const) k.palm(cx + dx, cz + dz, s, rnd);
  },
};
