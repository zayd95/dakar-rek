import type { HubId } from '../core/types';
import * as THREE from 'three';
import type { PitchDims } from './footballSim';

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
  corniche: { name: 'Stade de la Corniche', surface: 'grass', stripes: ['#3f8a3a', '#46933f'], ground: 0xd8c690, wall: 0xf2f0ea, band: [0x1f6fb3, 0xf2f0ea], steps: [0xc9c4ba, 0xbab5ab], sides: [true, false], beyond: 'sea' },
  plateau: { name: 'Stade du Plateau', surface: 'grass', stripes: ['#3a8236', '#428c3d'], ground: 0xbcb4a2, wall: 0xb9bcc0, band: [0x2b2f3a, 0xd6d2c8], steps: [0xa9aaa8, 0x9a9b99], sides: [true, true], beyond: 'towers' },
  mermoz: { name: 'Stade de Mermoz', surface: 'grass', stripes: ['#2f9a46', '#37a44e'], ground: 0xd8c49a, wall: 0xe8eef4, band: [0x2f6fb3, 0xe8eef4], steps: [0xc3c8cf, 0xb4b9c0], sides: [true, true], beyond: 'houses' },
  almadies: { name: 'Stade des Almadies', surface: 'grass', stripes: ['#45913c', '#4d9a44'], ground: 0xe3d3a3, wall: 0xf3ead3, band: [0x1a7a3c, 0xf3ead3], steps: [0xd6ccb6, 0xc8bea8], sides: [false, true], beyond: 'palms' },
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
  // the floodlights: four masts at the corners
  const mastH = P.hx >= 45 ? 22 : 16;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    L.push({ x: sx * (P.hx * 0.75), y: mastH / 2, z: sz * (wallZ + 6.5), w: 0.45, h: mastH, d: 0.45, c: 0x7d8288 });
    L.push({ x: sx * (P.hx * 0.75), y: mastH + 0.9, z: sz * (wallZ + 6.5), w: 3.2, h: 1.8, d: 0.4, c: 0xdfe3e6 });
  }
  // beyond: the district's own skyline — low houses, the Plateau's towers, the Corniche's and the Almadies' ocean, palms
  const r = mulberry(7 + Math.round(P.hx) + st.name.length);
  const nB = quality === 'low' ? 18 : 34;
  for (let i = 0; i < nB; i++) {
    const side = i % 2 ? 1 : -1;
    if ((st.beyond === 'sea' || st.beyond === 'palms') && side > 0) continue;                        // (the sea side: open)
    const along = (r() - 0.5) * (2 * P.ex + 60), out = wallZ + 16 + r() * 22, tall = st.beyond === 'towers' ? 14 + r() * 26 : 3 + r() * 5;
    const w = st.beyond === 'towers' ? 9 + r() * 10 : 6 + r() * 9, d = 6 + r() * 6;
    L.push({ x: along, y: tall / 2 + 0.1, z: side * out, w, h: tall, d, c: [0xd9a47c, 0xe3c9a6, 0x9db3cf, 0xe58aa0, 0xd9d2c4, 0x8fcf9a, 0xc7d5df][i % 7] });
  }
  if (st.beyond === 'palms') for (let i = 0; i < 14; i++) {
    const x = (r() - 0.5) * (2 * P.ex + 30), z = wallZ + 8 + r() * 10, h = 7 + r() * 4;
    L.push({ x, y: h / 2, z, w: 0.35, h, d: 0.35, c: 0x8a6a48 }); L.push({ x, y: h + 0.2, z, w: 4, h: 0.5, d: 4, c: 0x3f8a3a });
  }
  if (st.beyond === 'sea' || st.beyond === 'palms') {
    const sea = new THREE.Mesh(keep(new THREE.PlaneGeometry(900, 320).rotateX(-Math.PI / 2)), keep(new THREE.MeshLambertMaterial({ color: 0x2f7fb0 })));
    sea.position.set(0, 0.13, wallZ + 190); g.add(sea);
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
  // a soft fill from the open bowl (the sky over the stands, the light off the pitch): a body seen against the sun is not a silhouette. Part of
  // the stadium's group, so it lights only while a stadium is shown (the city's own light is untouched)
  const fill = new THREE.HemisphereLight(0xfff1dc, st.surface === 'sand' ? 0xb48a56 : 0x5f8a4e, 0.55); fill.name = 'camp_stadium_fill'; g.add(fill);
  return { group: g, nets, terraces, entrance: E, dispose() { g.removeFromParent(); for (const d of disp) d.dispose(); } };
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
