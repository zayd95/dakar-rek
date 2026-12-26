import type { HubId } from '../core/types';
import * as THREE from 'three';
import type { PitchDims } from './footballSim';
import { facadeMaterial, house, Kit, palm, skyline, tileTexture, tree } from './campCourt';

/**
 * Grand Camp's ground: a Navétanes stadium (« stade de quartier ») built for the format's pitch — 7 a side on 60 × 40 m, 11 a side on 100 × 64 m —
 * outside the city (src/game/grandCamp.ts STADIUM: far from every district, so nothing of the street's life runs into it). Built from a few merged
 * meshes and two canvas textures:
 *
 *  - the grass with its mown stripes and every line of the format (touchlines, halfway, the centre circle, both areas, the penalty spots, the arcs),
 *    sized to the pitch: a 7-a-side ground has a smaller box than a full one;
 *  - two goals of the format's size (posts, crossbar, a net of thin lines);
 *  - concrete terraces along both touchlines (the supporters' steps, src/game/campCrowd.ts places people on them), a low painted wall all round
 *    with boards of invented neighbourhood sponsors, two dugouts, four floodlight masts;
 *  - sand round it all, a few low houses' silhouettes beyond the wall.
 *
 * Its own world: no collider is registered (the match keeps its bodies on the grass), nothing updates per frame.
 */
export const STADIUM_GRASS = 0.16;
/** The terraces: how many steps, their rise and tread (m), how far from the touchline the first one starts. */
export const TERRACE = { steps: 5, rise: 0.42, tread: 0.9, from: 5.5 } as const;

/** Each district's own stadium: its name, its pitch (grass, or the sand of a Navétanes ground), its walls and steps, what stands beyond. */
export interface StadiumStyle {
  name: string; surface: 'grass' | 'sand';
  stripes: [string, string]; ground: number; wall: number; band: [number, number]; steps: [number, number];
  /** Terraces on each touchline (north, south). */
  sides: [boolean, boolean];
  beyond: 'houses' | 'towers' | 'sea' | 'palms';
}
export const STADIUMS: Record<HubId, StadiumStyle> = {
  pikine: { name: 'Stade de Pikine', surface: 'sand', stripes: ['#c9a46a', '#c19c62'], ground: 0xb48a56, wall: 0xd9b98a, band: [0xc8302a, 0xe8d6b4], steps: [0xb5a58d, 0xa59680], sides: [true, true], beyond: 'houses' },
  corniche: { name: 'Stade de la Corniche', surface: 'grass', stripes: ['#5c9a3f', '#6aa648'], ground: 0xd8c690, wall: 0xf2f0ea, band: [0x1f6fb3, 0xf2f0ea], steps: [0xc9c4ba, 0xbab5ab], sides: [true, false], beyond: 'sea' },
  plateau: { name: 'Stade du Plateau', surface: 'grass', stripes: ['#56903d', '#639c46'], ground: 0xbcb4a2, wall: 0xb9bcc0, band: [0x2b2f3a, 0xd6d2c8], steps: [0xa9aaa8, 0x9a9b99], sides: [true, true], beyond: 'towers' },
  mermoz: { name: 'Stade de Mermoz', surface: 'grass', stripes: ['#4f9a48', '#5da652'], ground: 0xd8c49a, wall: 0xe8eef4, band: [0x2f6fb3, 0xe8eef4], steps: [0xc3c8cf, 0xb4b9c0], sides: [true, true], beyond: 'houses' },
  almadies: { name: 'Stade des Almadies', surface: 'grass', stripes: ['#669e42', '#74aa4c'], ground: 0xe3d3a3, wall: 0xf3ead3, band: [0x1a7a3c, 0xf3ead3], steps: [0xd6ccb6, 0xc8bea8], sides: [false, true], beyond: 'palms' },
};

const BOARDS = ['ASC JÀMM', 'NAVÉTANES', 'THIÉBOU JËN CHEZ FATOU', 'QUINCAILLERIE NDIAYE', 'TAXI BAGGAGE', 'ASC DIAMONO', 'BOUTIQUE SERIGNE', 'GARAGE MODOU', 'CRÉDIT TÉLÉPHONE', 'SÀMM SA MBIR'];

/** The grass's texture: stripes across the length, every line of the pitch, at `ppm` pixels a metre. */
function grassTexture(P: PitchDims, ppm: number, st: StadiumStyle): THREE.CanvasTexture {
  const W = Math.round(2 * P.ex * ppm), H = Math.round(2 * P.ez * ppm);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  const X = (x: number) => (x + P.ex) * ppm, Z = (z: number) => (z + P.ez) * ppm;
  // the stripes: 12 to the length, two greens
  const n = 12, sw = (2 * P.hx) / n;
  g.fillStyle = st.stripes[0]; g.fillRect(0, 0, W, H);
  for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? st.stripes[0] : st.stripes[1]; g.fillRect(X(-P.hx + i * sw), Z(-P.hz), sw * ppm + 1, 2 * P.hz * ppm); }
  // the ground lives: tufts and dry patches everywhere, the earth showing where the play is (the goalmouths, the centre, the touchline's walkers)
  const rn = mulberry(911), sandy = st.surface === 'sand', DRY = sandy ? ['#b58a50', '#dcbc86', '#a87d45'] : ['#8aa04a', '#3f7a33', '#a9a558'];
  for (let i = 0, k = Math.round(W * H / 900); i < k; i++) { g.globalAlpha = 0.05 + rn() * 0.1; g.fillStyle = DRY[i % 3]; const q = (0.1 + rn() * 0.35) * ppm; g.fillRect(rn() * W, rn() * H, q, q * (0.4 + rn() * 0.5)); }
  for (let i = 0; i < 46; i++) { g.globalAlpha = 0.05 + rn() * 0.06; g.fillStyle = DRY[(i * 2) % 3]; g.beginPath(); g.ellipse(rn() * W, rn() * H, (2 + rn() * 6) * ppm, (1 + rn() * 3) * ppm, rn() * 3, 0, 7); g.fill(); }
  const worn = (x: number, z: number, rx: number, rz: number, a: number) => { for (let i = 0; i < 26; i++) { g.globalAlpha = a * (0.3 + rn() * 0.7); g.fillStyle = sandy ? '#a97b43' : i % 3 ? '#b99a62' : '#9c8a4e'; g.beginPath(); g.ellipse(X(x + (rn() - 0.5) * rx), Z(z + (rn() - 0.5) * rz), (0.4 + rn() * rx * 0.22) * ppm, (0.4 + rn() * rz * 0.18) * ppm, rn() * 3, 0, 7); g.fill(); } };
  worn(0, 0, 7, 5, 0.12); for (const e of [-1, 1]) { worn(e * (P.hx - 2.4), 0, 5, P.post * 2.6, 0.2); worn(e * (P.hx - 9), 0, 4, 6, 0.08); worn(0, e * (P.hz + 0.6), P.hx * 1.4, 1.6, 0.1); }
  g.globalAlpha = 1;
  // the run-off beyond the lines, a little worn
  g.fillStyle = 'rgba(120,100,60,0.18)';
  g.fillRect(0, 0, W, Z(-P.hz) - 1); g.fillRect(0, Z(P.hz) + 1, W, H - Z(P.hz)); g.fillRect(0, 0, X(-P.hx) - 1, H); g.fillRect(X(P.hx) + 1, 0, W - X(P.hx), H);
  g.strokeStyle = 'rgba(245,245,238,0.92)'; g.lineWidth = Math.max(2, 0.12 * ppm); g.lineCap = 'round';
  const line = (x0: number, z0: number, x1: number, z1: number) => { g.beginPath(); g.moveTo(X(x0), Z(z0)); g.lineTo(X(x1), Z(z1)); g.stroke(); };
  const rect = (x0: number, z0: number, x1: number, z1: number) => { line(x0, z0, x1, z0); line(x1, z0, x1, z1); line(x1, z1, x0, z1); line(x0, z1, x0, z0); };
  rect(-P.hx, -P.hz, P.hx, P.hz); line(0, -P.hz, 0, P.hz);
  const full = P.hx >= 45, circle = full ? 9.15 : 6, box = full ? { d: 16.5, w: 20.16 } : { d: 9, w: 12 }, six = full ? { d: 5.5, w: 9.16 } : { d: 3, w: 6.5 }, spot = full ? 11 : 7.5;
  g.beginPath(); g.arc(X(0), Z(0), circle * ppm, 0, Math.PI * 2); g.stroke();
  const dot = (x: number, z: number) => { g.fillStyle = 'rgba(245,245,238,0.95)'; g.beginPath(); g.arc(X(x), Z(z), 0.18 * ppm, 0, Math.PI * 2); g.fill(); };
  dot(0, 0);
  for (const e of [-1, 1]) {
    const gx = e * P.hx;
    rect(gx, -box.w, gx - e * box.d, box.w); rect(gx, -six.w, gx - e * six.d, six.w);
    dot(gx - e * spot, 0);
    // the arc outside the box: the part of the spot's circle beyond the box line
    const r = circle, dx = box.d - spot, a = Math.acos(Math.min(1, dx / r));
    g.beginPath(); if (e > 0) g.arc(X(gx - e * spot), Z(0), r * ppm, Math.PI - a, Math.PI + a); else g.arc(X(gx - e * spot), Z(0), r * ppm, -a, a); g.stroke();
    // the corner arcs
    for (const s of [-1, 1]) { g.beginPath(); g.arc(X(gx), Z(s * P.hz), 1 * ppm, 0, Math.PI * 2); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** A board's texture: the sponsor's name on its colours. */
function boardTexture(names: readonly string[]): THREE.CanvasTexture {
  const w = 512, h = 64, cv = document.createElement('canvas'); cv.width = w; cv.height = h * names.length;
  const g = cv.getContext('2d')!, cols = [['#1a7a3c', '#ffe14d'], ['#f2f2ec', '#1c1c1f'], ['#c8302a', '#ffffff'], ['#1f3f8a', '#f4c20d'], ['#f4c20d', '#1c1c1f']];
  names.forEach((n, i) => {
    const [bg, fg] = cols[i % cols.length];
    g.fillStyle = bg; g.fillRect(0, i * h, w, h);
    g.fillStyle = fg; g.font = '700 38px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, w / 2, i * h + h / 2 + 2);
  });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Boxes merged into one geometry (each: centre, size, an optional colour per box through vertex colours). */
function boxes(list: { x: number; y: number; z: number; w: number; h: number; d: number; c: number }[]): THREE.BufferGeometry {
  const geos = list.map(b => {
    const g = new THREE.BoxGeometry(b.w, b.h, b.d); g.translate(b.x, b.y, b.z);
    const col = new THREE.Color(b.c), n = g.getAttribute('position').count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  });
  const out = mergeAll(geos); geos.forEach(g => g.dispose());
  return out;
}
function mergeAll(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let nv = 0, ni = 0; for (const g of geos) { nv += g.getAttribute('position').count; ni += g.index ? g.index.count : 0; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let v = 0, k = 0;
  for (const g of geos) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), c = g.getAttribute('color');
    pos.set(p.array as Float32Array, v * 3); nor.set(n.array as Float32Array, v * 3); if (c) col.set(c.array as Float32Array, v * 3);
    if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i++) idx[k++] = a[i] + v; }
    v += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

export interface Stadium {
  /** The town's windows, lit or not. */
  night(on: boolean): void;
  group: THREE.Group;
  /** The nets' mesh (pushed out by a goal: src/game/grandCamp.ts netHit) and where the terraces' steps are (for the people on them). */
  nets: THREE.Mesh;
  terraces: { z: number; side: 1 | -1; y: number }[];
  /** Where the teams come out (src/game/campEntrance.ts). */
  entrance: StadiumEntrance;
  dispose(): void;
}

/**
 * Where the teams come onto the pitch (the group's frame: x along the pitch, z across; `side`: which touchline). A full ground has a passage
 * through its stand at the halfway line — the changing rooms' corridor behind it; a 7-a-side ground of the neighbourhood has no such thing:
 * the players come in from the street through the ground's gate, in the corner. `z`: the wall's line (the mouth); `depth`: how far the covered
 * corridor (or the path outside the gate) runs back from it; `half`: half its width.
 */
export interface StadiumEntrance { kind: 'tunnel' | 'gate'; x: number; side: 1 | -1; z: number; half: number; depth: number }
export function entranceFor(P: PitchDims, st: StadiumStyle): StadiumEntrance {
  const wallX = P.ex + 3, wallZ = P.ez + TERRACE.from - 1.2;
  if (P.hx >= 45) return { kind: 'tunnel', x: 0, side: st.sides[0] ? -1 : 1, z: wallZ, half: 2.1, depth: TERRACE.from - 1.2 + TERRACE.steps * TERRACE.tread + 8.4 };
  const end = P.hx * 0.86;
  return { kind: 'gate', x: -(end + (wallX - end) / 2), side: -1, z: wallZ, half: 1.7, depth: 15 };
}

/** Builds the ground for a pitch, centred on (cx, cz). */
export function buildStadium(P: PitchDims, cx: number, cz: number, quality: 'low' | 'medium' | 'high', st: StadiumStyle = STADIUMS.pikine): Stadium {
  const g = new THREE.Group(); g.name = 'camp_stadium'; g.position.set(cx, 0, cz); g.userData.noLod = true;
  const disp: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(o: T) => { disp.push(o); return o; };
  // the sand all round, wide enough that the fog takes over before its edge
  const sand = new THREE.Mesh(keep(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2)), keep(new THREE.MeshLambertMaterial({ color: st.ground })));
  sand.position.y = 0.1; sand.receiveShadow = true; g.add(sand);
  // the grass and its lines
  const tex = keep(grassTexture(P, quality === 'low' ? 6 : quality === 'medium' ? 9 : 12, st));
  const grass = new THREE.Mesh(keep(new THREE.PlaneGeometry(2 * P.ex, 2 * P.ez).rotateX(-Math.PI / 2)), keep(new THREE.MeshLambertMaterial({ map: tex })));
  grass.position.y = STADIUM_GRASS; grass.receiveShadow = true; g.add(grass);
  // the structures: terraces, the wall, the dugouts, the masts' feet — one mesh with vertex colours
  const L: Parameters<typeof boxes>[0] = [];
  const wallX = P.ex + 3, wallZ = P.ez + TERRACE.from - 1.2, len = 2 * P.hx * 0.86;
  const terraces: Stadium['terraces'] = [];
  const E = entranceFor(P, st);
  // (a run of wall or step along x, left open where the teams come through)
  const run = (side: number, o: { y: number; z: number; w: number; h: number; d: number; c: number }) => {
    if (side !== E.side) { L.push({ x: 0, ...o }); return; }
    const a = -o.w / 2, b = o.w / 2, g0 = E.x - E.half, g1 = E.x + E.half;
    if (g0 > a) L.push({ x: (a + g0) / 2, ...o, w: g0 - a });
    if (g1 < b) L.push({ x: (g1 + b) / 2, ...o, w: b - g1 });
  };
  for (const side of [-1, 1] as const) {
    if (!st.sides[side < 0 ? 0 : 1]) continue;
    const cut = E.kind === 'tunnel' ? side : 0;
    for (let i = 0; i < TERRACE.steps; i++) {
      const z = side * (P.ez + TERRACE.from + i * TERRACE.tread + TERRACE.tread / 2), y = (i + 1) * TERRACE.rise;
      run(cut, { y: y / 2 + 0.1, z, w: len, h: y, d: TERRACE.tread, c: i % 2 ? st.steps[0] : st.steps[1] });
      terraces.push({ z, side, y: y + 0.1 });
    }
    // the back wall of the terrace, painted in the colours of the flag in long bands
    run(cut, { y: (TERRACE.steps * TERRACE.rise + 1.6) / 2 + 0.1, z: side * (P.ez + TERRACE.from + TERRACE.steps * TERRACE.tread + 0.2), w: len, h: TERRACE.steps * TERRACE.rise + 1.6, d: 0.3, c: side > 0 ? st.band[0] : st.band[1] });
  }
  // where the teams come out
  { const s = E.side, dark = 0x5b5650;
    if (E.kind === 'tunnel') {
      // the passage through the stand and the corridor behind it: two walls, a roof, the far end closed; a painted fascia over its mouth
      const zc = s * (E.z + E.depth / 2);
      for (const k of [-1, 1]) L.push({ x: E.x + k * (E.half + 0.12), y: 1.45, z: zc, w: 0.25, h: 2.7, d: E.depth, c: dark });
      L.push({ x: E.x, y: 2.9, z: zc, w: 2 * E.half + 0.5, h: 0.22, d: E.depth, c: st.band[0] });
      L.push({ x: E.x, y: 1.45, z: s * (E.z + E.depth), w: 2 * E.half + 0.5, h: 2.7, d: 0.25, c: dark });
      L.push({ x: E.x, y: 3.3, z: s * (E.z - 0.1), w: 2 * E.half + 1.3, h: 0.8, d: 0.4, c: st.band[0] });
      L.push({ x: E.x, y: 3.02, z: s * (E.z - 0.32), w: 2 * E.half + 1.3, h: 0.14, d: 0.06, c: st.band[1] });
    } else {
      // the ground's gate: two painted pillars and a beam over them, its two leaves swung open outward, the beaten path to the street beyond
      for (const k of [-1, 1]) {
        L.push({ x: E.x + k * (E.half + 0.25), y: 1.7, z: s * E.z, w: 0.5, h: 3.2, d: 0.5, c: st.band[0] });
        L.push({ x: E.x + k * E.half, y: 1.2, z: s * (E.z + 0.95), w: 0.08, h: 2.1, d: 1.7, c: 0x3b4a5a });
      }
      L.push({ x: E.x, y: 3.5, z: s * E.z, w: 2 * E.half + 1.5, h: 0.5, d: 0.42, c: st.band[1] });
      L.push({ x: E.x, y: 3.95, z: s * E.z, w: 1.7, h: 0.45, d: 0.3, c: st.band[0] });
      const g = st.ground, path = ((((g >> 16) & 255) * 0.86) << 16) | ((((g >> 8) & 255) * 0.86) << 8) | ((g & 255) * 0.86);
      L.push({ x: E.x, y: 0.112, z: s * (E.z + E.depth / 2 + 0.5), w: 2 * E.half + 0.4, h: 0.03, d: E.depth + 1, c: path });
    }
    // the sabar's drums, set down by the way in (the drummers are with the people there: src/game/campCrowd.ts)
    for (let i = 0; i < 3; i++) { const x = E.x + E.half + 1.2 + i * 0.62, z = s * (E.z - 0.75 - (i % 2) * 0.3), h = 0.55 + (i % 2) * 0.14; L.push({ x, y: 0.1 + h / 2, z, w: 0.4, h, d: 0.4, c: 0x7a4a2a }); L.push({ x, y: 0.1 + h + 0.02, z, w: 0.44, h: 0.04, d: 0.44, c: 0xe6d6b8 }); }
  }
  // the dugouts, at the halfway line on the north side
  for (const s of [-1, 1]) L.push({ x: s * 6, y: 1.1, z: -(P.ez + 2.2), w: 5, h: 2, d: 1.6, c: st.band[0] });
  // the low wall round the ground (ends behind the goals too)
  for (const side of [-1, 1]) {
    run(side, { y: 0.55, z: side * wallZ, w: 2 * wallX, h: 0.9, d: 0.25, c: st.wall });
    L.push({ x: side * wallX, y: 0.55, z: 0, w: 0.25, h: 0.9, d: 2 * wallZ, c: st.wall });
    // behind each goal, a high wall of breeze block (the balls stay in)
    L.push({ x: side * (wallX + 6), y: 2.2, z: 0, w: 0.4, h: 4.2, d: 2 * wallZ + 12, c: st.wall });
  }
  // the floodlights: four masts at the corners, each a frame of lamps turned to the centre
  const r = mulberry(7 + Math.round(P.hx) + st.name.length), K = new Kit(), low = quality === 'low';
  const mastH = P.hx >= 45 ? 22 : 16;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (P.hx * 0.75), z = sz * (wallZ + 6.5), a = Math.atan2(-x, -z), px = Math.cos(a), pz = -Math.sin(a);
    for (const o of [-0.35, 0.35]) K.cyl('flat', 0.08, 0.16, mastH, x + px * o, 0.1, z + pz * o, 0x8b9096, 5);
    for (let y = 2; y < mastH; y += 2.4) K.box('flat', 0.7, 0.06, 0.06, x, y, z, 0x8b9096, a);
    K.box('flat', 4.2, 2.4, 0.16, x, mastH - 0.2, z, 0x4a4f56, a);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const o = (i - 1.5) * 1.02; K.box('glow', 0.84, 0.92, 0.1, x + px * o + Math.sin(a) * 0.14, mastH + 0.02 + j * 1.12, z + pz * o + Math.cos(a) * 0.14, 0xffffff, a); }
  }
  // over the middle of each stand, a sunshade of tin on posts, its edge painted in the ground's colours
  for (const side of [-1, 1] as const) {
    if (!st.sides[side < 0 ? 0 : 1]) continue;
    const zb = side * (P.ez + TERRACE.from + TERRACE.steps * TERRACE.tread + 0.1), zf = side * (P.ez + TERRACE.from + 1.1), W = len * 0.42, x0 = E.kind === 'tunnel' && E.side === side ? E.x + E.half + 1 : -W / 2, yb = 6.4, yf = 5.7;
    for (let x = x0; x <= x0 + W + 0.01; x += W / 5) K.cyl('flat', 0.07, 0.07, yb, x, 0.1, zb, 0x6d7278, 5);
    K.quad('tin', [x0, yf, zf], [x0 + W, yf, zf], [x0 + W, yb, zb], [x0, yb, zb], 0xd9d4c8, [0, 0, W / 1.6, 1]);
    for (let i = 0, n = Math.round(W / 1.4); i < n; i++) K.box('flat', W / n, 0.42, 0.06, x0 + (i + 0.5) * W / n, yf - 0.4, zf, [st.band[0], 0xf4c542, st.band[1]][i % 3]);
    // the supporters' banners on the back wall, painted by hand: the ASC's colours in lozenges and stripes
    for (let i = 0, n = P.hx >= 45 ? 8 : 5; i < n; i++) {
      const x = -len / 2 + (i + 0.5) * len / n, w = len / n * 0.62; if (E.side === side && E.kind === 'tunnel' && Math.abs(x - E.x) < E.half + w / 2 + 0.6) continue;
      const zz = side * (P.ez + TERRACE.from + TERRACE.steps * TERRACE.tread + 0.03), y = TERRACE.steps * TERRACE.rise + 0.55, C = [[0x1a9d54, 0xf4c542, 0xd9322b], [0xf3ead6, 0xc8302a, 0xf3ead6], [0x1f5fa8, 0xf4c542, 0x1f5fa8], [0x1c1c1f, 0xe9b23a, 0x1c1c1f]][(i + (side > 0 ? 2 : 0)) % 4];
      for (let j = 0; j < 3; j++) K.box('flat', w / 3, 0.95, 0.03, x + (j - 1) * w / 3, y, zz, C[j]);
    }
  }
  // beyond: the district itself, the same town as round the street pitches (src/game/campCourt.ts)
  const seaSide = st.beyond === 'sea' || st.beyond === 'palms';
  const TOWN = [0xd9b98a, 0xe6d3ad, 0xc98f62, 0xb9c7c4, 0xe2c08a, 0xd7a57a, 0xcfd3c0, 0xe8dcc0], ROOF = [0xb9b4aa, 0x9c8f80, 0xa8623c, 0xc8c2b6];
  const far = (z: number) => wallZ + 13 + z, spread = 2 * P.ex + 90;
  for (const side of [-1, 1]) {
    if (seaSide && side > 0) continue;
    for (let row = 0; row < (low ? 2 : 4); row++) for (let x = -spread / 2, i = row; x < spread / 2; i++) {
      const w = 7 + r() * 6, d = 7 + r() * 4, tall = st.beyond === 'towers' ? 9 + r() * r() * 26 + row * 3 : 3.2 + (i % 3 === 1 ? 3 : 0) + r() * 1.5 + row * 0.8, z = side * far(4 + row * 13 + r() * 3);
      if (st.beyond === 'towers') K.box('facade', w, tall, d, x + w / 2, 0, z, [0xe8dfca, 0xcfd6da, 0xd9b98a, 0xf0ead8, 0xbfc8cc][i % 5], (r() - 0.5) * 0.04, 3);
      else house(K, x + w / 2, z, w, d, tall, TOWN[i % 8], ROOF[i % 4], (r() - 0.5) * 0.1, side < 0 ? 1 : -1);
      x += w + 0.8 + r() * (row ? 5 : 2.5);
    }
    // the mosque's minaret over the roofs, its lantern lit; a baobab, neems
    const mx = side * (P.ex * 0.45), mz = side * far(24);
    K.box('flat', 3, 17, 3, mx, 0, mz, 0xf0e8d6); K.box('flat', 3.6, 0.5, 3.6, mx, 17, mz, 0x2f7a55); K.box('flat', 2.1, 5, 2.1, mx, 17.5, mz, 0xf4eddd); K.box('glow', 2.15, 0.5, 2.15, mx, 21.3, mz, 0xffdf9e);
    K.blob('flat', 1.5, 1.7, 1.5, mx, 23.3, mz, 0x2f7a55); K.cyl('flat', 0.05, 0.08, 1.6, mx, 24.8, mz, 0xe9b23a, 5);
    tree(K, -side * (P.ex * 0.7), side * (wallZ + 11), 'baobab', r);
    for (let i = 0; i < (low ? 2 : 5); i++) tree(K, (r() - 0.5) * spread * 0.8, side * (wallZ + 10 + r() * 3), 'neem', r);
  }
  for (const e of [-1, 1]) for (let i = 0; i < (low ? 4 : 9); i++) house(K, e * (wallX + 16 + (i % 3) * 13 + r() * 3), (Math.floor(i / 3) - 1) * 17 + r() * 4 - (seaSide ? 9 : 0), 8 + r() * 4, 8 + r() * 4, 3.4 + r() * 3.4, TOWN[(i * 3 + 1) % 8], ROOF[i % 4], Math.PI / 2 + (r() - 0.5) * 0.1);
  if (seaSide) for (let i = 0; i < (low ? 8 : 16); i++) palm(K, (r() - 0.5) * (2 * P.ex + 40), wallZ + 6 + r() * 9, 7 + r() * 4, r);
  if (st.beyond === 'towers') skyline(K, r, low ? 14 : 26, 120, 190, 14, 60, [0xcfd6da, 0xe8dfca, 0xbfc8cc], () => false);
  if (seaSide) {
    const sea = new THREE.Mesh(keep(new THREE.PlaneGeometry(900, 420).rotateX(-Math.PI / 2)), keep(new THREE.MeshStandardMaterial({ color: 0x1f7f9c, roughness: 0.28, metalness: 0.25 })));
    sea.position.set(0, 0.13, wallZ + 18 + 210); g.add(sea);
  }
  const walls = keep(facadeMaterial(low)), tinT = keep(tileTexture('tin'));
  for (const [key, mat, cast] of [['flat', new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), true], ['facade', walls.mat, false], ['tin', new THREE.MeshLambertMaterial({ vertexColors: true, map: tinT, side: THREE.DoubleSide }), true], ['glow', new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), false]] as const) {
    const geo = K.build(key); if (!geo) { mat.dispose(); continue; }
    const m = new THREE.Mesh(keep(geo), keep(mat)); m.name = `camp_stadium_${key}`; m.castShadow = cast && !low; m.receiveShadow = true; g.add(m);
  }
  const solid = new THREE.Mesh(keep(boxes(L)), keep(new THREE.MeshLambertMaterial({ vertexColors: true })));
  solid.castShadow = quality !== 'low'; solid.receiveShadow = true; g.add(solid);
  // the boards along the wall, facing in
  const bt = keep(boardTexture(BOARDS)), bm = keep(new THREE.MeshBasicMaterial({ map: bt }));
  const bw = 6, bh = 0.8, per = Math.floor((2 * P.hx) / (bw + 0.4));
  const bgeos: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) for (let i = 0; i < per; i++) {
    // (no board across the teams' way in)
    if (side === E.side && Math.abs(-P.hx + (i + 0.5) * (2 * P.hx / per) - E.x) < bw / 2 + E.half + 0.2) continue;
    const q = new THREE.PlaneGeometry(bw, bh), k = (i * 3 + (side > 0 ? 1 : 0)) % BOARDS.length, uv = q.getAttribute('uv') as THREE.BufferAttribute;
    for (let j = 0; j < uv.count; j++) uv.setY(j, (BOARDS.length - 1 - k + uv.getY(j)) / BOARDS.length);
    q.rotateY(side > 0 ? Math.PI : 0); q.translate(-P.hx + (i + 0.5) * (2 * P.hx / per), bh / 2 + 0.12, side * (P.ez + 1.4));
    bgeos.push(q);
  }
  const boardsGeo = keep(mergeUv(bgeos)); bgeos.forEach(q => q.dispose());
  g.add(new THREE.Mesh(boardsGeo, bm));
  // the goals: posts and bar (white), a net of thin lines
  const gl: Parameters<typeof boxes>[0] = [];
  for (const e of [-1, 1]) {
    const x = e * (P.hx + 0.05), y0 = STADIUM_GRASS;
    for (const s of [-1, 1]) gl.push({ x, y: y0 + P.bar / 2, z: s * P.post, w: 0.12, h: P.bar, d: 0.12, c: 0xf4f4f0 });
    gl.push({ x, y: y0 + P.bar, z: 0, w: 0.12, h: 0.12, d: 2 * P.post + 0.12, c: 0xf4f4f0 });
    // the frame at the back (the net hangs from it)
    for (const s of [-1, 1]) gl.push({ x: e * (P.hx + P.net), y: y0 + P.back / 2, z: s * P.post, w: 0.05, h: P.back, d: 0.05, c: 0xcfcfcf });
  }
  const posts = new THREE.Mesh(keep(boxes(gl)), keep(new THREE.MeshLambertMaterial({ vertexColors: true }))); posts.castShadow = true; g.add(posts);
  const nets = netMesh(P); nets.name = 'camp_stadium_nets'; keep(nets.geometry); keep(nets.material as THREE.Material); g.add(nets);
  return { group: g, nets, terraces, entrance: E, night: on => { walls.night(on); }, dispose() { g.removeFromParent(); for (const d of disp) d.dispose(); } };
}

/** The two nets: back, sides and roof as one mesh of thin lines' texture (vertex positions in the group's space; a goal pushes them). */
function netMesh(P: PitchDims): THREE.Mesh {
  const cv = document.createElement('canvas'); cv.width = 32; cv.height = 32; const c = cv.getContext('2d')!;
  c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 2; c.strokeRect(1, 1, 30, 30);
  const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const geos: THREE.BufferGeometry[] = [], y0 = STADIUM_GRASS, seg = 6;
  for (const e of [-1, 1]) {
    const gx = e * P.hx, bx = e * (P.hx + P.net);
    // back
    const back = new THREE.PlaneGeometry(2 * P.post, P.back, seg * 2, seg); back.rotateY(Math.PI / 2); back.translate(bx, y0 + P.back / 2, 0); geos.push(back);
    // roof (from the bar to the back's top)
    const roof = new THREE.PlaneGeometry(Math.hypot(P.net, P.bar - P.back), 2 * P.post, seg, seg * 2); roof.rotateX(-Math.PI / 2); roof.rotateZ(Math.atan2(P.bar - P.back, P.net) * -e); roof.translate((gx + bx) / 2, y0 + (P.bar + P.back) / 2, 0); geos.push(roof);
    // sides
    for (const s of [-1, 1]) { const side = new THREE.PlaneGeometry(P.net, P.bar, seg, seg); side.translate((gx + bx) / 2, y0 + P.bar / 2, s * P.post); geos.push(side); }
  }
  for (const q of geos) { const uv = q.getAttribute('uv') as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 10, uv.getY(i) * 6); }
  const geo = mergeUv(geos); geos.forEach(q => q.dispose());
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.85 }));
  return m;
}
function mergeUv(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let nv = 0, ni = 0; for (const g of geos) { nv += g.getAttribute('position').count; ni += g.index ? g.index.count : 0; }
  const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni);
  let v = 0, k = 0;
  for (const g of geos) {
    pos.set(g.getAttribute('position').array as Float32Array, v * 3); uv.set(g.getAttribute('uv').array as Float32Array, v * 2);
    if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i++) idx[k++] = a[i] + v; }
    v += g.getAttribute('position').count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeVertexNormals();
  return out;
}
function mulberry(a: number) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
