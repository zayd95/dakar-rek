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

const BOARDS = ['ASC JÀMM', 'NAVÉTANES', 'THIÉBOU JËN CHEZ FATOU', 'QUINCAILLERIE NDIAYE', 'TAXI BAGGAGE', 'ASC DIAMONO', 'BOUTIQUE SERIGNE', 'GARAGE MODOU', 'CRÉDIT TÉLÉPHONE', 'SÀMM SA MBIR'];

/** The grass's texture: stripes across the length, every line of the pitch, at `ppm` pixels a metre. */
function grassTexture(P: PitchDims, ppm: number): THREE.CanvasTexture {
  const W = Math.round(2 * P.ex * ppm), H = Math.round(2 * P.ez * ppm);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  const X = (x: number) => (x + P.ex) * ppm, Z = (z: number) => (z + P.ez) * ppm;
  // the stripes: 12 to the length, two greens
  const n = 12, sw = (2 * P.hx) / n;
  g.fillStyle = '#3f8a3a'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? '#3a8236' : '#46933f'; g.fillRect(X(-P.hx + i * sw), Z(-P.hz), sw * ppm + 1, 2 * P.hz * ppm); }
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
  dispose(): void;
}

/** Builds the ground for a pitch, centred on (cx, cz). */
export function buildStadium(P: PitchDims, cx: number, cz: number, quality: 'low' | 'medium' | 'high'): Stadium {
  const g = new THREE.Group(); g.name = 'camp_stadium'; g.position.set(cx, 0, cz); g.userData.noLod = true;
  const disp: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(o: T) => { disp.push(o); return o; };
  // the sand all round, wide enough that the fog takes over before its edge
  const sand = new THREE.Mesh(keep(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2)), keep(new THREE.MeshLambertMaterial({ color: 0xc9a774 })));
  sand.position.y = 0.1; sand.receiveShadow = true; g.add(sand);
  // the grass and its lines
  const tex = keep(grassTexture(P, quality === 'low' ? 6 : quality === 'medium' ? 9 : 12));
  const grass = new THREE.Mesh(keep(new THREE.PlaneGeometry(2 * P.ex, 2 * P.ez).rotateX(-Math.PI / 2)), keep(new THREE.MeshLambertMaterial({ map: tex })));
  grass.position.y = STADIUM_GRASS; grass.receiveShadow = true; g.add(grass);
  // the structures: terraces, the wall, the dugouts, the masts' feet — one mesh with vertex colours
  const L: Parameters<typeof boxes>[0] = [];
  const wallX = P.ex + 3, wallZ = P.ez + TERRACE.from - 1.2, len = 2 * P.hx * 0.86;
  const terraces: Stadium['terraces'] = [];
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < TERRACE.steps; i++) {
      const z = side * (P.ez + TERRACE.from + i * TERRACE.tread + TERRACE.tread / 2), y = (i + 1) * TERRACE.rise;
      L.push({ x: 0, y: y / 2 + 0.1, z, w: len, h: y, d: TERRACE.tread, c: i % 2 ? 0xb9b2a6 : 0xa8a196 });
      terraces.push({ z, side, y: y + 0.1 });
    }
    // the back wall of the terrace, painted in the colours of the flag in long bands
    L.push({ x: 0, y: (TERRACE.steps * TERRACE.rise + 1.6) / 2 + 0.1, z: side * (P.ez + TERRACE.from + TERRACE.steps * TERRACE.tread + 0.2), w: len, h: TERRACE.steps * TERRACE.rise + 1.6, d: 0.3, c: side > 0 ? 0x1a7a3c : 0xd8cfbf });
    // the dugouts, at the halfway line
    for (const s of [-1, 1]) L.push({ x: s * 6, y: 1.1, z: side > 0 ? P.ez + 2.2 : -(P.ez + 2.2), w: 5, h: 2, d: 1.6, c: 0x2a4f7a });
  }
  // the low wall round the ground (ends behind the goals too)
  for (const side of [-1, 1]) {
    L.push({ x: 0, y: 0.55, z: side * wallZ, w: 2 * wallX, h: 0.9, d: 0.25, c: 0xe8e2d4 });
    L.push({ x: side * wallX, y: 0.55, z: 0, w: 0.25, h: 0.9, d: 2 * wallZ, c: 0xe8e2d4 });
    // behind each goal, a high wall of breeze block (the balls stay in)
    L.push({ x: side * (wallX + 6), y: 2.2, z: 0, w: 0.4, h: 4.2, d: 2 * wallZ + 12, c: 0xcfc6b4 });
  }
  // the floodlights: four masts at the corners
  const mastH = P.hx >= 45 ? 22 : 16;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    L.push({ x: sx * (P.hx * 0.75), y: mastH / 2, z: sz * (wallZ + 6.5), w: 0.45, h: mastH, d: 0.45, c: 0x7d8288 });
    L.push({ x: sx * (P.hx * 0.75), y: mastH + 0.9, z: sz * (wallZ + 6.5), w: 3.2, h: 1.8, d: 0.4, c: 0xdfe3e6 });
  }
  // beyond: low houses, their roofs above the wall
  const r = mulberry(7 + Math.round(P.hx));
  for (let i = 0; i < (quality === 'low' ? 18 : 34); i++) {
    const side = i % 2 ? 1 : -1, along = (r() - 0.5) * (2 * P.ex + 60), out = wallZ + 16 + r() * 22, w = 6 + r() * 9, h = 3 + r() * 5, d = 6 + r() * 6;
    L.push({ x: along, y: h / 2 + 0.1, z: side * out, w, h, d, c: [0xd9a47c, 0xe3c9a6, 0x9db3cf, 0xe58aa0, 0xd9d2c4, 0x8fcf9a][i % 6] });
  }
  const solid = new THREE.Mesh(keep(boxes(L)), keep(new THREE.MeshLambertMaterial({ vertexColors: true })));
  solid.castShadow = quality !== 'low'; solid.receiveShadow = true; g.add(solid);
  // the boards along the wall, facing in
  const bt = keep(boardTexture(BOARDS)), bm = keep(new THREE.MeshBasicMaterial({ map: bt }));
  const bw = 6, bh = 0.8, per = Math.floor((2 * P.hx) / (bw + 0.4));
  const bgeos: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) for (let i = 0; i < per; i++) {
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
  return { group: g, nets, terraces, dispose() { g.removeFromParent(); for (const d of disp) d.dispose(); } };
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
