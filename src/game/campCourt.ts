/**
 * Petit Camp's courts (src/multiplayer/campFormats.ts COURTS): five purpose-built street-football grounds, one per district, each a small
 * world of its own standing far outside the city (as Grand Camp's stadiums do, src/game/campStadium.ts) — no full-size goal, no full-size
 * marking anywhere: a boundary, a halfway line, a small centre circle, a small arc before each small goal.
 *
 *  - pikine    a trodden sand pitch in a popular neighbourhood: cinder-block walls with painted murals, half-buried tyres, tin-roofed houses,
 *              a baobab and a neem, washing lines, a minibus;
 *  - plateau   a steel cage on concrete downtown: solid boards 1.1 m high, chain-link to 3.2 m, the goals set in openings of the end boards,
 *              towers all round, floodlight masts;
 *  - corniche  a painted concrete court above the ocean: terracotta and teal paint, a low kerb, a balustrade, rocks, palms, the lighthouse hill;
 *  - mermoz    a synthetic « five » at night: striped turf, padded boards and netting, LED masts, a clubhouse container, a second court beside;
 *  - almadies  the beach at Ngor: lines scratched in the sand, pirogues pulled up, parasols, the sea and the island.
 *
 * Budget: every static part is merged by material (about ten draw calls a court), canvas textures only (≤ 1024², 512² on low), no asset.
 * Camera corridors are kept low: nothing taller than ~5 m behind either goal (the Street camera looks along the pitch from there) nor on the
 * +z touchline (the broadcast camera's side); the tall things stand on −z and in the corners. Nothing stands within 3 m of an open court's lines.
 * No collider, nothing per frame.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PitchDims } from './footballSim';

export interface Court { group: THREE.Group; /** The town's windows, lit or not. */ night(on: boolean): void; dispose(): void; /** suggested light mood the caller may apply */ mood: { night: boolean; sky?: number; fog?: number } }
export const COURT_IDS = ['pikine', 'plateau', 'corniche', 'mermoz', 'almadies'] as const;
export type CourtId = typeof COURT_IDS[number];
type Q = 'low' | 'medium' | 'high';
type Rect = [number, number, number, number];

export const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const css = (c: number) => '#' + c.toString(16).padStart(6, '0');
const UP = new THREE.Vector3(0, 1, 0);

/** Geometry gathered by material, merged at the end: every part carries position, normal, uv and a colour. */
export class Kit {
  private parts = new Map<string, THREE.BufferGeometry[]>();
  private col = new THREE.Color();
  add(mat: string, g: THREE.BufferGeometry, color = 0xffffff): this {
    const geo = g.index ? g.toNonIndexed() : g; if (geo !== g) g.dispose();
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    const n = geo.getAttribute('position').count;
    if (!geo.getAttribute('uv')) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    this.col.set(color); const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = this.col.r; c[i * 3 + 1] = this.col.g; c[i * 3 + 2] = this.col.b; }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) geo.deleteAttribute(k);
    let l = this.parts.get(mat); if (!l) this.parts.set(mat, l = []); l.push(geo);
    return this;
  }
  /** A box standing on `y`, turned `ry` round the vertical. `tile` (m): its side faces' UVs repeat every `tile` metres (facades). */
  box(mat: string, w: number, h: number, d: number, x: number, y: number, z: number, color = 0xffffff, ry = 0, tile = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (tile) { const uv = g.getAttribute('uv'), ou = Math.floor(Math.abs(x * 3.7 + z)) % 4, ov = Math.floor(Math.abs(z * 2.3 - x)) % 4;   // (each house starts on another bay)
      for (let i = 0; i < 24; i++) { const f = i >> 2; if (f === 2 || f === 3) uv.setXY(i, 0.04, 0.04); else uv.setXY(i, uv.getX(i) * Math.max(1, Math.round((f < 2 ? d : w) / tile)) + ou, uv.getY(i) * Math.max(1, Math.round(h / tile)) + ov); } }
    if (ry) g.rotateY(ry);
    return this.add(mat, g.translate(x, y + h / 2, z), color);
  }
  cyl(mat: string, rt: number, rb: number, h: number, x: number, y: number, z: number, color = 0xffffff, seg = 8) { return this.add(mat, new THREE.CylinderGeometry(rt, rb, h, seg).translate(x, y + h / 2, z), color); }
  /** A tube from a to b. */
  tube(mat: string, a: number[], b: number[], r: number, color = 0xffffff, seg = 6) {
    const A = new THREE.Vector3(a[0], a[1], a[2]), B = new THREE.Vector3(b[0], b[1], b[2]), g = new THREE.CylinderGeometry(r, r, A.distanceTo(B), seg);
    g.applyMatrix4(new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, B.clone().sub(A).normalize()), new THREE.Vector3(1, 1, 1)));
    return this.add(mat, g, color);
  }
  /** A quad a→b→c→d (counter-clockwise seen from its face), UVs over `uv` = [u0, v0, u1, v1]. */
  quad(mat: string, a: number[], b: number[], c: number[], d: number[], color = 0xffffff, uv: Rect = [0, 0, 1, 1]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[1], uv[2], uv[3], uv[0], uv[3]], 2));
    g.computeVertexNormals();
    return this.add(mat, g, color);
  }
  /** A flat rectangle on the ground at height y. */
  flat(mat: string, x0: number, z0: number, x1: number, z1: number, y: number, color = 0xffffff, uv: Rect = [0, 0, 1, 1]) { return this.quad(mat, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], color, uv); }
  blob(mat: string, rx: number, ry: number, rz: number, x: number, y: number, z: number, color: number, detail = 1) { return this.add(mat, new THREE.IcosahedronGeometry(1, detail).scale(rx, ry, rz).translate(x, y, z), color); }
  build(mat: string): THREE.BufferGeometry | null { const l = this.parts.get(mat); if (!l?.length) return null; const m = mergeGeometries(l, false); for (const g of l) g.dispose(); this.parts.delete(mat); return m; }
}

// ---------------------------------------------------------------------------------------------------------------- textures
interface Look { ground: 'sand' | 'concrete' | 'turf' | 'paint' | 'beach'; base: number; line: string; around: number }
const LOOKS: Record<CourtId, Look> = {
  pikine: { ground: 'sand', base: 0xc9a46a, line: '#f3ead6', around: 0xb89460 },
  plateau: { ground: 'concrete', base: 0x8f9296, line: '#f2c230', around: 0x6f7377 },
  corniche: { ground: 'paint', base: 0xb5533a, line: '#f6efe0', around: 0xcbbfa6 },
  mermoz: { ground: 'turf', base: 0x2f8f48, line: '#ffffff', around: 0x4b5058 },
  almadies: { ground: 'beach', base: 0xe6d2a0, line: '#b79a66', around: 0xe2cd98 },
};

/** The court's surface: its ground, its few lines; an open court's edge fades into the land round it (alpha). Covers ±(hx + apron) × ±(hz + apron). */
function surfaceTexture(id: CourtId, P: PitchDims, apron: number, px: number): THREE.CanvasTexture {
  const L = LOOKS[id], ax = P.hx + apron, az = P.hz + apron, ppm = px / (2 * ax), c = document.createElement('canvas'); c.width = px; c.height = Math.round(2 * az * ppm);
  const g = c.getContext('2d')!, r = rng(id.length * 977 + P.hx), X = (x: number) => (x + ax) * ppm, Z = (z: number) => (z + az) * ppm, W = c.width, H = c.height;
  g.fillStyle = css(L.base); g.fillRect(0, 0, W, H);
  const speck = (n: number, a: number) => { for (let i = 0; i < n; i++) { g.fillStyle = r() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`; g.fillRect(r() * W, r() * H, 1.6, 1.6); } };
  const wear = (x: number, z: number, rx: number, col: string) => { const gr = g.createRadialGradient(X(x), Z(z), 0, X(x), Z(z), rx * ppm); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(X(x - rx), Z(z - rx), 2 * rx * ppm, 2 * rx * ppm); };
  if (L.ground === 'sand' || L.ground === 'beach') {
    const tones = L.ground === 'sand' ? ['#c19a60', '#d2ae76', '#b98f58', '#cfa870'] : ['#ecd9aa', '#dcc793', '#f0dfb4', '#e0cc9a'];
    for (let n = 0; n < 90; n++) { g.fillStyle = tones[n % 4]; g.globalAlpha = 0.18 + r() * 0.3; g.beginPath(); g.ellipse(r() * W, r() * H, (1.2 + r() * 4) * ppm, (0.8 + r() * 2.4) * ppm, r() * 3, 0, 7); g.fill(); }
    g.globalAlpha = 1;
    if (L.ground === 'beach') { g.strokeStyle = 'rgba(150,120,70,.07)'; g.lineWidth = 1.2; for (let n = 0; n < 420; n++) { const x = (r() - 0.5) * 2 * ax, z = (r() - 0.5) * 2 * az, l = 1 + r() * 3.5; g.beginPath(); for (let u = 0; u <= l; u += 0.5) g.lineTo(X(x + u), Z(z + Math.sin((x + u) * 1.3 + n) * 0.1)); g.stroke(); } }
    // trodden where the play is: the goal mouths, the middle
    const dark = L.ground === 'sand' ? 'rgba(70,45,20,.22)' : 'rgba(120,90,50,.16)';
    wear(-P.hx + 1.2, 0, 3.4, dark); wear(P.hx - 1.2, 0, 3.4, dark); wear(0, 0, 4.5, dark);
    for (let n = 0; n < 260; n++) { g.fillStyle = 'rgba(60,40,20,.10)'; const x = (r() - 0.5) * 2 * P.hx, z = (r() - 0.5) * 2 * P.hz; g.beginPath(); g.ellipse(X(x), Z(z), 0.16 * ppm, 0.08 * ppm, r() * 3, 0, 7); g.fill(); }   // footprints
    speck(5000, 0.05);
  } else if (L.ground === 'concrete') {
    g.strokeStyle = 'rgba(0,0,0,.16)'; g.lineWidth = 1.3;
    for (let x = -Math.ceil(ax / 4) * 4; x <= ax; x += 4) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), H); g.stroke(); }
    for (let z = -Math.ceil(az / 4) * 4; z <= az; z += 4) { g.beginPath(); g.moveTo(0, Z(z)); g.lineTo(W, Z(z)); g.stroke(); }
    for (let n = 0; n < 26; n++) { g.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.05})`; g.beginPath(); g.ellipse(r() * W, r() * H, (0.8 + r() * 3) * ppm, (0.5 + r() * 2) * ppm, r() * 3, 0, 7); g.fill(); }
    // the playing rectangle: a worn coat of dark blue-grey paint, the goal zones in ochre
    g.fillStyle = 'rgba(38,52,72,.55)'; g.fillRect(X(-P.hx), Z(-P.hz), 2 * P.hx * ppm, 2 * P.hz * ppm);
    g.fillStyle = 'rgba(214,150,40,.5)'; for (const s of [-1, 1]) { g.beginPath(); g.arc(X(s * P.hx), Z(0), (P.post + 2.2) * ppm, 0, 7); g.fill(); }
    g.fillStyle = css(L.base); g.fillRect(0, 0, X(-P.hx), H); g.fillRect(X(P.hx), 0, W, H);
    for (let n = 0; n < 70; n++) { g.fillStyle = 'rgba(150,152,156,.16)'; g.beginPath(); g.ellipse(X((r() - 0.5) * 2 * P.hx), Z((r() - 0.5) * 2 * P.hz), (0.15 + r() * 0.7) * ppm, (0.1 + r() * 0.3) * ppm, r() * 3, 0, 7); g.fill(); }   // paint worn through
    speck(4200, 0.045);
  } else if (L.ground === 'paint') {
    // an apron in sand-ivory, the court terracotta, teal zones: the goal arcs, the centre circle, a band along each touchline
    g.fillStyle = '#d9ccb0'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#1f7f86'; g.fillRect(X(-P.hx - 1.3), Z(-P.hz - 1.3), (2 * P.hx + 2.6) * ppm, (2 * P.hz + 2.6) * ppm);
    g.fillStyle = css(L.base); g.fillRect(X(-P.hx), Z(-P.hz), 2 * P.hx * ppm, 2 * P.hz * ppm);
    g.fillStyle = '#c96a44'; for (let i = 0; i < 4; i++) g.fillRect(X(-P.hx + (i * 2 + 0.5) * P.hx / 4), Z(-P.hz), P.hx / 4 * ppm, 2 * P.hz * ppm);
    g.fillStyle = '#1f7f86'; g.beginPath(); g.arc(X(0), Z(0), Math.min(2.5, P.hz * 0.28) * ppm, 0, 7); g.fill();
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(X(s * P.hx), Z(0)); g.arc(X(s * P.hx), Z(0), (P.post + 2.2) * ppm, s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? Math.PI * 1.5 : Math.PI / 2); g.fill(); }
    g.fillStyle = '#e9b23a'; for (const s of [-1, 1]) for (const t of [-1, 1]) { g.beginPath(); g.moveTo(X(s * P.hx), Z(t * P.hz)); g.lineTo(X(s * (P.hx - 2.2)), Z(t * P.hz)); g.lineTo(X(s * P.hx), Z(t * (P.hz - 2.2))); g.fill(); }
    g.strokeStyle = 'rgba(0,0,0,.10)'; g.lineWidth = 1; for (let x = -Math.ceil(ax / 5) * 5; x <= ax; x += 5) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), H); g.stroke(); }
    speck(3600, 0.04);
  } else {
    // turf: mown bands across the length, a darker run-off
    g.fillStyle = '#267a3c'; g.fillRect(0, 0, W, H);
    const n = 8, sw = 2 * P.hx / n; for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? '#2f8f48' : '#379a50'; g.fillRect(X(-P.hx + i * sw), Z(-P.hz), sw * ppm + 1, 2 * P.hz * ppm); }
    for (let i = 0; i < 9000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,220,.05)' : 'rgba(0,30,0,.07)'; g.fillRect(r() * W, r() * H, 1.2, 2.4); }
  }
  // the lines
  const drawn = L.ground === 'sand' || L.ground === 'beach', lw = Math.max(2, (drawn ? 0.13 : 0.09) * ppm);
  const lines = () => {
    g.strokeRect(X(-P.hx), Z(-P.hz), 2 * P.hx * ppm, 2 * P.hz * ppm);
    g.beginPath(); g.moveTo(X(0), Z(-P.hz)); g.lineTo(X(0), Z(P.hz)); g.stroke();
    g.beginPath(); g.arc(X(0), Z(0), Math.min(2.5, P.hz * 0.28) * ppm, 0, Math.PI * 2); g.stroke();
    for (const s of [-1, 1]) { g.beginPath(); g.arc(X(s * P.hx), Z(0), (P.post + 2.2) * ppm, s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? Math.PI * 1.5 : Math.PI / 2); g.stroke(); }
  };
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (L.ground === 'beach') { g.strokeStyle = 'rgba(255,246,220,.55)'; g.lineWidth = lw * 2.8; lines(); g.strokeStyle = 'rgba(104,78,42,.9)'; g.lineWidth = lw * 1.25; lines(); }   // a furrow: a dark groove, pale sand thrown up either side
  else { g.strokeStyle = L.line; g.globalAlpha = drawn ? 0.78 : 0.95; g.lineWidth = lw; if (drawn) g.setLineDash([ppm * 1.9, ppm * 0.1]); lines(); g.setLineDash([]); g.globalAlpha = 1; }
  g.fillStyle = L.ground === 'beach' ? 'rgba(120,92,52,.8)' : L.line; g.beginPath(); g.arc(X(0), Z(0), 0.14 * ppm, 0, 7); g.fill();
  // an open court's edge melts into the land
  if (apron > 1) {
    g.globalCompositeOperation = 'destination-out'; const e = Math.min(apron * 0.6, 2.2) * ppm;
    for (const [x0, y0, x1, y1, w, h] of [[0, 0, e, 0, e, H], [W, 0, W - e, 0, e, H], [0, 0, 0, e, W, e], [0, H, 0, H - e, W, e]] as const) {
      const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(Math.min(x0, x1), Math.min(y0, y1), w, h);
    }
    g.globalCompositeOperation = 'source-over';
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** The painted art, one atlas of 4 × 2 panels: wax-cloth patterns and murals (Pikine), tags (Plateau), a pirogue's paint, pads. All invented. */
const PANEL = (i: number): Rect => { const u = (i % 4) / 4, v = 1 - (Math.floor(i / 4) + 1) / 2, e = 0.004; return [u + e, v + e, u + 0.25 - e, v + 0.5 - e]; };
function artTexture(px: number): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = px; c.height = px / 2; const g = c.getContext('2d')!, S = px / 4, r = rng(4242);
  const panel = (i: number, f: () => void) => { g.save(); g.translate((i % 4) * S, Math.floor(i / 4) * S); g.beginPath(); g.rect(0, 0, S, S); g.clip(); g.scale(S / 256, S / 256); f(); g.restore(); };
  const word = (s: string, x: number, y: number, size: number, fill: string, edge: string, tilt = -0.08) => {
    g.save(); g.translate(x, y); g.rotate(tilt); g.transform(1, 0, -0.22, 1, 0, 0); g.font = `900 ${size}px Impact, 'Arial Black', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.strokeStyle = '#15120e'; g.lineWidth = size * 0.22; g.strokeText(s, 4, 5); g.strokeStyle = edge; g.lineWidth = size * 0.12; g.strokeText(s, 0, 0); g.fillStyle = fill; g.fillText(s, 0, 0); g.restore();
  };
  // 0: wax cloth — concentric discs on indigo
  panel(0, () => { g.fillStyle = '#1c3f7a'; g.fillRect(0, 0, 256, 256); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const cx = 32 + x * 64 + (y % 2) * 32, cy = 32 + y * 64; ['#e9b23a', '#c8302a', '#f3ead6', '#1c3f7a', '#e9b23a'].forEach((col, k) => { g.fillStyle = col; g.beginPath(); g.arc(cx, cy, 30 - k * 6, 0, 7); g.fill(); }); } });
  // 1: wax cloth — zigzags, terracotta and green
  panel(1, () => { g.fillStyle = '#f3ead6'; g.fillRect(0, 0, 256, 256); const cols = ['#b5533a', '#1f7a44', '#e9b23a', '#15120e']; for (let k = 0; k < 9; k++) { g.strokeStyle = cols[k % 4]; g.lineWidth = 14; g.beginPath(); for (let x = -16; x <= 272; x += 32) g.lineTo(x, k * 32 - 8 + ((x / 32) % 2 ? 22 : 0)); g.stroke(); } });
  // 2: a mural — the sun going down behind a baobab, a ball
  panel(2, () => { const sky = g.createLinearGradient(0, 0, 0, 256); sky.addColorStop(0, '#e9843a'); sky.addColorStop(0.7, '#f2c56a'); g.fillStyle = sky; g.fillRect(0, 0, 256, 256); g.fillStyle = '#f6e2a0'; g.beginPath(); g.arc(170, 150, 58, 0, 7); g.fill(); g.fillStyle = '#3a2416'; g.fillRect(0, 200, 256, 56); g.beginPath(); g.moveTo(66, 210); g.lineTo(76, 110); g.lineTo(40, 60); g.lineTo(84, 92); g.lineTo(92, 40); g.lineTo(104, 92); g.lineTo(150, 56); g.lineTo(116, 112); g.lineTo(124, 210); g.fill(); g.fillStyle = '#f3ead6'; g.beginPath(); g.arc(196, 196, 20, 0, 7); g.fill(); g.strokeStyle = '#15120e'; g.lineWidth = 3; g.stroke(); g.fillStyle = '#15120e'; g.beginPath(); g.arc(196, 196, 7, 0, 7); g.fill(); });
  // 3: a mural — a player striking, in cut shapes
  panel(3, () => { g.fillStyle = '#1f7f86'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#e9b23a'; g.beginPath(); g.moveTo(0, 256); g.lineTo(256, 120); g.lineTo(256, 256); g.fill(); g.strokeStyle = '#15120e'; g.lineCap = 'round'; g.lineWidth = 20; g.beginPath(); g.moveTo(120, 96); g.lineTo(108, 160); g.lineTo(70, 216); g.moveTo(108, 160); g.lineTo(168, 178); g.lineTo(206, 150); g.moveTo(118, 106); g.lineTo(70, 124); g.moveTo(120, 106); g.lineTo(170, 84); g.stroke(); g.fillStyle = '#15120e'; g.beginPath(); g.arc(128, 66, 20, 0, 7); g.fill(); g.fillStyle = '#f3ead6'; g.beginPath(); g.arc(228, 130, 15, 0, 7); g.fill(); g.strokeStyle = '#f3ead6'; g.lineWidth = 4; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(236 + k * 6, 100 - k * 10); g.lineTo(250, 90 - k * 12); g.stroke(); } });
  // 4, 5: tags on a dark board
  panel(4, () => { g.fillStyle = '#23262b'; g.fillRect(0, 0, 256, 256); for (let k = 0; k < 14; k++) { g.fillStyle = ['#c8302a', '#1f7f86', '#e9b23a'][k % 3]; g.globalAlpha = 0.5; g.beginPath(); g.arc(r() * 256, r() * 256, 8 + r() * 30, 0, 7); g.fill(); } g.globalAlpha = 1; word('DOFF', 128, 130, 104, '#e9b23a', '#f3ead6'); g.fillStyle = '#e9b23a'; for (const x of [60, 96, 170]) g.fillRect(x, 176, 5, 30 + r() * 40); });
  panel(5, () => { g.fillStyle = '#2b2f3a'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#1f7f86'; g.lineWidth = 16; for (let k = -2; k < 6; k++) { g.beginPath(); g.moveTo(k * 60, 256); g.lineTo(k * 60 + 130, 0); g.stroke(); } word('JÀMM', 128, 96, 78, '#f3ead6', '#c8302a', 0.06); word('REK', 138, 184, 84, '#c8302a', '#e9b23a', -0.1); });
  // 6: a pirogue's side — bands, teeth, an eye at the prow
  panel(6, () => { g.fillStyle = '#f3ead6'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#1c3f7a'; g.fillRect(0, 0, 256, 70); g.fillStyle = '#c8302a'; g.fillRect(0, 70, 256, 26); g.fillStyle = '#e9b23a'; for (let x = 0; x < 256; x += 32) { g.beginPath(); g.moveTo(x, 96); g.lineTo(x + 16, 150); g.lineTo(x + 32, 96); g.fill(); } g.fillStyle = '#1f7a44'; g.fillRect(0, 196, 256, 60); g.fillStyle = '#f3ead6'; for (let x = 16; x < 256; x += 64) { g.beginPath(); g.arc(x, 34, 14, 0, 7); g.fill(); } g.fillStyle = '#15120e'; for (let x = 16; x < 256; x += 64) { g.beginPath(); g.arc(x, 34, 6, 0, 7); g.fill(); } });
  // 7: pads — charcoal, a sand chevron, a word
  panel(7, () => { g.fillStyle = '#20242b'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#2c313a'; for (let x = 0; x < 256; x += 64) g.fillRect(x + 60, 0, 4, 256); g.fillStyle = '#d8b47f'; g.fillRect(0, 222, 256, 14); g.fillStyle = '#1f9a52'; g.fillRect(0, 236, 256, 20); word('CAMP', 128, 112, 74, '#f2ece1', '#20242b', 0); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
export function tileTexture(kind: 'link' | 'net' | 'grain' | 'tin'): THREE.CanvasTexture {
  const S = kind === 'grain' ? 128 : 64, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!, r = rng(S + kind.length);
  if (kind === 'link') { g.clearRect(0, 0, S, S); g.strokeStyle = '#d5d8da'; g.lineWidth = 4.5; for (const o of [-S, 0, S]) { g.beginPath(); g.moveTo(o, 0); g.lineTo(o + S, S); g.stroke(); g.beginPath(); g.moveTo(o + S, 0); g.lineTo(o, S); g.stroke(); } }
  else if (kind === 'net') { g.clearRect(0, 0, S, S); g.fillStyle = '#fff'; g.fillRect(0, 0, S, 7); g.fillRect(0, 0, 7, S); }
  else if (kind === 'tin') { for (let x = 0; x < S; x += 8) { const gr = g.createLinearGradient(x, 0, x + 8, 0); gr.addColorStop(0, '#e8e8e8'); gr.addColorStop(0.5, '#ffffff'); gr.addColorStop(1, '#bdbdbd'); g.fillStyle = gr; g.fillRect(x, 0, 8, S); } for (let n = 0; n < 10; n++) { g.fillStyle = 'rgba(120,70,30,.16)'; g.fillRect(r() * S, r() * S, 6 + r() * 14, 3 + r() * 8); } }
  else { g.fillStyle = '#fff'; g.fillRect(0, 0, S, S); for (let n = 0; n < 900; n++) { g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,.035)' : 'rgba(0,0,0,.012)'; g.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r() * 2); } for (let n = 0; n < 12; n++) { g.fillStyle = 'rgba(0,0,0,.02)'; g.beginPath(); g.ellipse(r() * S, r() * S, 6 + r() * 16, 4 + r() * 9, r() * 3, 0, 7); g.fill(); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  if (kind === 'net') t.magFilter = THREE.NearestFilter;
  return t;
}

/**
 * A town's walls: sixteen bays (4 × 4) of windows as Dakar has them — shutters, a balcony with its washing, an air conditioner, claustra blocks, a curtain in the
 * wind, a closed blind — drawn on white (the wall's paint is the vertex colour). `lit`: the same bays at night, only what shines. One box face's UVs run
 * over whole bays (`Kit.box` tile), the texture repeats every four: neighbours differ, no two houses line up.
 */
export function facadeTexture(lit: boolean, px = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = px * 4; const g = c.getContext('2d')!, r = rng(4242), u = px / 64;
  g.fillStyle = lit ? '#000' : '#fff'; g.fillRect(0, 0, px * 4, px * 4);
  const SHUT = ['#2f6f8f', '#7a4a2c', '#2f7a55', '#a8432f', '#e9e2d2', '#35506e'], WARM = ['#ffcf7a', '#ffdf9e', '#ffb95c', '#bfe0ff', '#ffe9c0'];
  for (let i = 0; i < 16; i++) {
    const X = (i % 4) * px, Y = Math.floor(i / 4) * px, R = (x: number, y: number, w: number, h: number, f: string) => { g.fillStyle = f; g.fillRect(X + x * u, Y + y * u, w * u, h * u); };
    const kind = [0, 1, 2, 0, 3, 0, 1, 4, 0, 2, 5, 1, 2, 0, 4, 3][i], sh = SHUT[Math.floor(r() * 6)], on = [1, 0, 1, 0, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0][i], warm = WARM[Math.floor(r() * 5)];
    if (lit) { if (on) { const w = kind === 1 ? 26 : 22, x = 32 - w / 2; R(x, 15, w, kind === 1 ? 34 : 24, warm); g.globalAlpha = 0.55; R(x, 15, w, 7, '#000'); g.globalAlpha = 1; R(31, 15, 2, kind === 1 ? 34 : 24, '#000'); if (kind === 1) R(12, 38, 40, 2, '#000'); } continue; }
    // stains under the sills, the slab's line
    R(0, 61, 64, 3, 'rgba(60,45,30,.16)'); const gr = g.createLinearGradient(0, Y + 44 * u, 0, Y + 62 * u); gr.addColorStop(0, 'rgba(70,50,30,.13)'); gr.addColorStop(1, 'rgba(70,50,30,0)'); g.fillStyle = gr; g.fillRect(X + 16 * u, Y + 44 * u, (10 + r() * 22) * u, 18 * u);
    const glass = (x: number, y: number, w: number, h: number) => { R(x - 2, y - 2, w + 4, h + 4, 'rgba(90,70,50,.35)'); R(x, y, w, h, '#2c3742'); R(x, y, w, h * 0.32, '#4f6474'); R(x + w / 2 - 0.8, y, 1.6, h, '#d9d3c4'); };
    if (kind === 0) { glass(21, 15, 22, 24); R(11, 14, 9, 26, sh); R(44, 14, 9, 26, sh); for (let n = 0; n < 6; n++) { R(12, 17 + n * 4, 7, 1, 'rgba(0,0,0,.25)'); R(45, 17 + n * 4, 7, 1, 'rgba(0,0,0,.25)'); } R(18, 40, 28, 2.5, 'rgba(0,0,0,.22)'); }
    else if (kind === 1) { glass(19, 15, 26, 34); R(8, 49, 48, 4, 'rgba(0,0,0,.28)'); R(9, 37, 46, 1.6, '#3d4a52'); for (let n = 0; n < 12; n++) R(10 + n * 4, 37, 1.1, 12, '#3d4a52'); R(12, 38, 9, 9, ['#c8302a', '#e9b23a', '#2f6fb3', '#f3ead6'][i % 4]); }
    else if (kind === 2) { glass(20, 15, 24, 24); R(20, 15, 10, 24, ['#e6c27a', '#c98f9a', '#8fb7a8'][i % 3]); R(18, 40, 28, 2.5, 'rgba(0,0,0,.22)'); }
    else if (kind === 3) { glass(12, 16, 20, 22); R(38, 28, 17, 11, '#e4e2da'); R(40, 30, 9, 7, '#9aa0a2'); R(38, 39, 17, 1.5, 'rgba(0,0,0,.35)'); R(45, 40, 1.4, 16, 'rgba(70,60,50,.35)'); }
    else if (kind === 4) { for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) { R(17 + a * 6, 13 + b * 6, 4.6, 4.6, '#5b5348'); R(17 + a * 6, 13 + b * 6, 4.6, 1.4, '#3a342c'); } }
    else { R(20, 15, 24, 24, '#c9c2b2'); for (let n = 0; n < 8; n++) R(20, 16 + n * 3, 24, 1, 'rgba(0,0,0,.2)'); R(18, 40, 28, 2.5, 'rgba(0,0,0,.22)'); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.repeat.set(0.25, 0.25);
  return t;
}
/** The walls' material, and its night: `night(on)` lights the windows. */
export function facadeMaterial(low: boolean): { mat: THREE.MeshLambertMaterial; dispose(): void; night(on: boolean): void } {
  const day = facadeTexture(false, low ? 64 : 128), lit = facadeTexture(true, low ? 32 : 64);
  const mat = new THREE.MeshLambertMaterial({ map: day, vertexColors: true, emissive: 0xffffff, emissiveMap: lit, emissiveIntensity: 0 });
  return { mat, night(on) { mat.emissiveIntensity = on ? 1.5 : 0; }, dispose() { day.dispose(); lit.dispose(); mat.dispose(); } };
}

// ---------------------------------------------------------------------------------------------------------------- shared pieces
/** The two small goals: a welded tube frame, a net (back, roof, sides). The mouth on x = ±hx, the frame behind it. */
function goals(k: Kit, P: PitchDims, y: number) {
  const R = P.postR, S = 0.09;
  for (const e of [1, -1]) {
    const X = (x: number) => e * (P.hx + x), T = (a: number[], b: number[]) => k.tube('steel', [X(a[0]), y + a[1], a[2]], [X(b[0]), y + b[1], b[2]], R, 0xffffff, 8);
    for (const z of [-P.post, P.post]) { T([0, 0, z], [0, P.bar, z]); T([0, P.bar, z], [P.net, P.back, z]); T([P.net, 0, z], [P.net, P.back, z]); T([0, R, z], [P.net, R, z]); }
    T([0, P.bar, -P.post], [0, P.bar, P.post]); T([P.net, P.back, -P.post], [P.net, P.back, P.post]); T([P.net, R, -P.post], [P.net, R, P.post]);
    const zl = -P.post, zr = P.post, n = P.net, bk = P.back, br = P.bar, q = (a: number[], b: number[], c: number[], d: number[], w: number, h: number) => k.quad('net', [X(a[0]), y + a[1], a[2]], [X(b[0]), y + b[1], b[2]], [X(c[0]), y + c[1], c[2]], [X(d[0]), y + d[1], d[2]], 0xffffff, [0, 0, w / S, h / S]);
    q([n, 0, zl], [n, 0, zr], [n, bk, zr], [n, bk, zl], 2 * P.post, bk);
    q([0, br, zl], [0, br, zr], [n, bk, zr], [n, bk, zl], 2 * P.post, Math.hypot(n, br - bk));
    for (const z of [zl, zr]) q([0, 0, z], [n, 0, z], [n, bk, z], [0, br, z], n, br);
  }
}
export function palm(k: Kit, x: number, z: number, h: number, r: () => number, y = 0) {
  const lean = (r() - 0.5) * 1.6, dir = r() * 6.28, lx = Math.sin(dir) * lean, lz = Math.cos(dir) * lean;
  let px = x, pz = z, py = y; const n = 4;
  for (let i = 0; i < n; i++) { const t = (i + 1) / n, nx = x + lx * t * t, nz = z + lz * t * t, ny = y + h * t; k.tube('flat', [px, py, pz], [nx, ny, nz], 0.2 - 0.07 * t, 0x8a735a, 6); px = nx; pz = nz; py = ny; }
  const fr = 9;
  for (let i = 0; i < fr; i++) {
    const a = (i / fr) * 6.28 + r() * 0.4, L = 2.6 + r() * 0.9, dx = Math.sin(a), dz = Math.cos(a), wx = dz * 0.42, wz = -dx * 0.42, col = i % 2 ? 0x3f7d3a : 0x4f9044;
    const m = [px + dx * L * 0.55, py + 0.55, pz + dz * L * 0.55], e = [px + dx * L, py - 0.7 - r() * 0.5, pz + dz * L];
    k.quad('flat', [px - wx * 0.4, py, pz - wz * 0.4], [px + wx * 0.4, py, pz + wz * 0.4], [m[0] + wx, m[1], m[2] + wz], [m[0] - wx, m[1], m[2] - wz], col);
    k.quad('flat', [m[0] - wx, m[1], m[2] - wz], [m[0] + wx, m[1], m[2] + wz], [e[0] + wx * 0.15, e[1], e[2] + wz * 0.15], [e[0] - wx * 0.15, e[1], e[2] - wz * 0.15], col);
  }
  k.blob('flat', 0.32, 0.3, 0.32, px, py - 0.1, pz, 0x6a5a3a, 0);
}
export function tree(k: Kit, x: number, z: number, kind: 'neem' | 'baobab', r: () => number) {
  if (kind === 'neem') {
    k.cyl('flat', 0.22, 0.34, 3.2, x, 0, z, 0x6b5138, 7);
    for (let i = 0; i < 5; i++) k.blob('flat', 2 + r() * 1.2, 1.3 + r() * 0.6, 2 + r() * 1.2, x + (r() - 0.5) * 2.6, 4 + r() * 1.6, z + (r() - 0.5) * 2.6, i % 2 ? 0x3f7a3c : 0x4b8a44);
  } else {
    k.cyl('flat', 0.95, 1.5, 5.2, x, 0, z, 0x8d7b68, 10);
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + r(), L = 2.4 + r() * 1.4, e = [x + Math.sin(a) * L, 6.2 + r() * 1.6, z + Math.cos(a) * L]; k.tube('flat', [x + Math.sin(a) * 0.5, 4.8, z + Math.cos(a) * 0.5], e, 0.2, 0x8d7b68, 5); k.blob('flat', 1 + r() * 0.5, 0.6, 1 + r() * 0.5, e[0], e[1] + 0.3, e[2], 0x5d8a46, 0); }
  }
}
/** A house: a body (windows tile on it), a tin roof a little askew, a door. */
export function house(k: Kit, x: number, z: number, w: number, d: number, h: number, col: number, roof: number, ry: number, door: -1 | 1 | 0 = 0) {
  k.box('facade', w, h, d, x, 0, z, col, ry, 3);
  const g = new THREE.BoxGeometry(w + 0.7, 0.12, d + 0.7); const uv = g.getAttribute('uv'); for (let i = 0; i < 24; i++) uv.setXY(i, uv.getX(i) * w / 1.6, uv.getY(i));
  g.rotateZ(0.07).rotateY(ry).translate(x, h + 0.22, z); k.add('tin', g, roof);
  if (door) k.box('flat', 0.95, 2, 0.08, x + Math.sin(ry) * 0, 0, z + door * (d / 2 + 0.03), 0x2f5d7a, ry);
}
/** A floodlight mast: the pole, a head of lamps turned to (tx, tz). */
export function mast(k: Kit, x: number, z: number, h: number, tx: number, tz: number, led = false) {
  k.cyl('flat', 0.09, 0.14, h, x, 0, z, 0x6d7278, 6);
  const a = Math.atan2(tx - x, tz - z);
  k.box('flat', led ? 1.5 : 1.2, led ? 0.5 : 0.7, 0.16, x, h - 0.1, z, 0x3a3e44, a);
  k.box('glow', led ? 1.36 : 1.0, led ? 0.36 : 0.5, 0.06, x + Math.sin(a) * 0.1, h - 0.03, z + Math.cos(a) * 0.1, 0xffffff, a);
}
/** Far silhouettes all round (hazed by `haze`), none in `skip`. */
export function skyline(k: Kit, r: () => number, n: number, r0: number, r1: number, h0: number, h1: number, cols: number[], skip: (x: number, z: number) => boolean) {
  for (let i = 0; i < n; i++) {
    const a = (i + r() * 0.8) / n * 6.283, R = r0 + r() * (r1 - r0), x = Math.sin(a) * R * 1.25, z = Math.cos(a) * R;
    if (skip(x, z)) continue;
    const h = h0 + r() * r() * (h1 - h0), w = 7 + r() * 9;
    k.box('facade', w, h, 7 + r() * 8, x, 0, z, cols[i % cols.length], r() * 0.5, h1 > 12 ? 3.2 : 3);
  }
}

// ---------------------------------------------------------------------------------------------------------------- the courts
export function buildCourt(id: string, P: PitchDims, cx: number, cz: number, quality: Q): Court {
  const cid: CourtId = (COURT_IDS as readonly string[]).includes(id) ? id as CourtId : 'pikine', L = LOOKS[cid];
  const group = new THREE.Group(); group.name = 'camp_court'; group.position.set(cx, 0, cz); group.userData.noLod = true; group.userData.court = cid;
  const disp: { dispose(): void }[] = [], keep = <T extends { dispose(): void }>(o: T) => { disp.push(o); return o; };
  const k = new Kit(), r = rng(cid.length * 7919 + cid.charCodeAt(1) * 131), hx = P.hx, hz = P.hz, cage = !!P.walls, WH = P.walls ?? 0;
  const apron = cage ? 0.3 : 3.6, ax = hx + apron, az = hz + apron, low = quality === 'low', det = low ? 0.55 : 1;
  const count = (n: number) => Math.max(1, Math.round(n * det));
  /** Tall things keep out of the cameras' corridors: behind the goals, and the +z touchline. */
  const tallOk = (x: number, z: number) => !(Math.abs(z) < hz + 9 && Math.abs(x) > hx - 2) && !(z > 0 && z < hz + 50 && Math.abs(x) < hx + 12);
  const mood: Court['mood'] = { night: false };

  goals(k, P, 0);
  // the land all round (a tiled grain, tinted), the court's own surface over it
  const land = (x0: number, z0: number, x1: number, z1: number) => k.flat('grain', x0, z0, x1, z1, -0.04, L.around, [x0 / 12, -z0 / 12, x1 / 12, -z1 / 12]);
  if (cid !== 'corniche') land(-260, -260, 260, 260);

  if (cid === 'pikine') {
    mood.sky = 0xbfd9ec; mood.fog = 0xe3d2b0;
    // cinder-block walls behind both touchlines and both ends, murals on the faces that look at the pitch
    const wz = hz + 6.2, wx = hx + 7.5, WALL = 1.75, grey = 0xa8a195;
    const wall = (x0: number, x1: number, z: number, face: 1 | -1, panels: number[]) => {
      k.box('flat', x1 - x0, WALL, 0.2, (x0 + x1) / 2, 0, z, grey); k.box('flat', x1 - x0 + 0.1, 0.08, 0.3, (x0 + x1) / 2, WALL, z, 0x8f887c);
      const n = panels.length, w = (x1 - x0) / n, zf = z + face * 0.115;
      panels.forEach((p, i) => { if (p < 0) return; const a = x0 + i * w + 0.15, b = x0 + (i + 1) * w - 0.15; if (face > 0) k.quad('art', [a, 0.12, zf], [b, 0.12, zf], [b, WALL - 0.1, zf], [a, WALL - 0.1, zf], 0xffffff, PANEL(p)); else k.quad('art', [b, 0.12, zf], [a, 0.12, zf], [a, WALL - 0.1, zf], [b, WALL - 0.1, zf], 0xffffff, PANEL(p)); });
    };
    wall(-hx - 4, -2.2, -wz, 1, [0, 2, -1, 1]); wall(2.2, hx + 4, -wz, 1, [3, 1, -1, 0]);
    wall(-hx - 4, -6, wz, -1, [1, -1, 3]); wall(6, hx + 4, wz, -1, [2, 0, -1]);
    for (const e of [-1, 1]) for (const s of [-1, 1]) { const z0 = s * (hz + 6.2), z1 = s * 3.4; k.box('flat', 0.2, WALL, Math.abs(z0 - z1), e * wx, 0, (z0 + z1) / 2, grey); const xf = e * (wx - 0.115), a = Math.min(z0, z1) + 0.3, b = Math.max(z0, z1) - 0.3, p = PANEL(e * s > 0 ? 1 : 0); if (e > 0) k.quad('art', [xf, 0.12, a], [xf, 0.12, b], [xf, WALL - 0.1, b], [xf, WALL - 0.1, a], 0xffffff, p); else k.quad('art', [xf, 0.12, b], [xf, 0.12, a], [xf, WALL - 0.1, a], [xf, WALL - 0.1, b], 0xffffff, p); }
    // tyres half-buried, painted, marking the ground's edge (beyond the run-off)
    const tyre = (x: number, z: number, ry: number, col: number) => k.add('flat', new THREE.TorusGeometry(0.32, 0.11, 6, 12).rotateY(ry).translate(x, 0.08, z), col);
    for (let x = -hx - 2; x <= hx + 2.01; x += 2.6) for (const s of [-1, 1]) tyre(x, s * (hz + 3.5), 0, [0x2a2a2c, 0xf3ead6, 0xc8302a, 0x2a2a2c, 0xe9b23a][Math.abs(Math.round(x * 3 + s)) % 5]);
    for (let z = -hz; z <= hz + 0.01; z += 2.6) for (const e of [-1, 1]) if (Math.abs(z) > 2.4) tyre(e * (hx + 3.5), z, Math.PI / 2, [0x2a2a2c, 0x1f7f86, 0x2a2a2c, 0xf3ead6][Math.abs(Math.round(z * 3 + e)) % 4]);
    // houses, tight together, tin roofs; the taller ones behind −z
    const cols = [0xd9b98a, 0xe6d3ad, 0xc98f62, 0xb9c7c4, 0xe2c08a, 0xd7a57a, 0xcfd3c0, 0xe8dcc0], roofs = [0xb9b4aa, 0x9c8f80, 0xa8623c, 0xc8c2b6];
    for (let x = -hx - 16, i = 0; x < hx + 16; i++) { const w = 6 + r() * 4.5, d = 6 + r() * 3; house(k, x + w / 2, -(wz + 1.2 + d / 2 + r() * 1.2), w, d, 3.1 + (i % 3 === 1 ? 3 : r() * 1.2), cols[i % 8], roofs[i % 4], (r() - 0.5) * 0.06, 1); x += w + 0.5 + r() * 1.5; }
    for (let x = -hx - 16, i = 3; x < hx + 16; i++) { const w = 6 + r() * 4, d = 5.5 + r() * 3; house(k, x + w / 2, wz + 4.5 + d / 2 + r(), w, d, 2.8 + r() * 0.6, cols[i % 8], roofs[i % 4], (r() - 0.5) * 0.06, -1); x += w + 0.6 + r() * 2; }
    for (const e of [-1, 1]) for (const s of [-1, 1]) for (let j = 0; j < 2; j++) house(k, e * (wx + 5.5 + j * 9 + r() * 2), s * (hz + 1.5 - j * 2 + r() * 3) + s * 4, 6 + r() * 3, 6 + r() * 2, 3 + r() * 1.1, cols[(j + (e + 1) + (s + 1) * 2) % 8], roofs[(j + e + 2) % 4], Math.PI / 2 + (r() - 0.5) * 0.08);
    for (let i = 0; i < count(90); i++) { const x = (r() - 0.5) * 2 * (hx + 85), z = -(wz + 11 + r() * 70) * (r() < 0.6 ? 1 : -1.15); if (z > 0 && Math.abs(x) < hx + 14 && z < hz + 52) continue; house(k, x, z, 6 + r() * 5, 6 + r() * 4, 3 + r() * (z < 0 ? 4.5 : 1.5), cols[i % 8], roofs[i % 4], (r() - 0.5) * 0.3); }
    tree(k, -hx - 5.2, -(hz + 4.2), 'baobab', r); tree(k, hx + 3, -(wz + 2.6), 'neem', r); tree(k, -4, -(wz + 9), 'neem', r); tree(k, hx + 12, hz + 16, 'neem', r);
    // a washing line, plastic chairs, a bench of planks on blocks, a water barrel, a minibus parked behind the wall's gap
    { const a = [1.6, 2.3, -(hz + 5.2)], b = [hx - 1, 2.3, -(hz + 5.2)]; k.cyl('flat', 0.04, 0.05, 2.4, a[0], 0, a[2], 0x6b5138, 5); k.cyl('flat', 0.04, 0.05, 2.4, b[0], 0, b[2], 0x6b5138, 5); k.tube('flat', [a[0], 2.3, a[2]], [b[0], 2.3, b[2]], 0.012, 0xf3ead6, 4);
      const cl = [0xc8302a, 0xf3ead6, 0x1c3f7a, 0xe9b23a, 0x1f7a44, 0xf3ead6, 0xd86a8a]; for (let x = a[0] + 0.5, i = 0; x < b[0] - 0.8; i++) { const w = 0.5 + r() * 0.5, h = 0.6 + r() * 0.6; k.quad('flat', [x, 2.3 - h, a[2]], [x + w, 2.3 - h, a[2]], [x + w, 2.3, a[2]], [x, 2.3, a[2]], cl[i % 7]); x += w + 0.25 + r() * 0.4; } }
    const chair = (x: number, z: number, ry: number, col: number) => { k.box('flat', 0.44, 0.05, 0.44, x, 0.42, z, col, ry); k.box('flat', 0.44, 0.45, 0.05, x - Math.sin(ry) * 0.2, 0.45, z - Math.cos(ry) * 0.2, col, ry); k.box('flat', 0.4, 0.42, 0.4, x, 0, z, col, ry); };
    for (let i = 0; i < 5; i++) chair(-5 + i * 0.9, hz + 4.6, Math.PI + (r() - 0.5) * 0.5, [0xf3ead6, 0x1c3f7a, 0xc8302a, 0xf3ead6, 0x1f7a44][i]);
    k.box('flat', 3.2, 0.06, 0.4, 5, 0.42, -(hz + 4.6), 0x9a7a52); k.box('flat', 0.4, 0.42, 0.4, 3.7, 0, -(hz + 4.6), 0xa8a195); k.box('flat', 0.4, 0.42, 0.4, 6.3, 0, -(hz + 4.6), 0xa8a195);
    k.cyl('flat', 0.32, 0.32, 0.9, -hx - 3.2, 0, hz + 5.3, 0x1f5f9a, 10);
    { const bx = -hx - 0.5, bz = wz + 2.3; k.box('flat', 5.4, 1.5, 2.1, bx, 0.45, bz, 0xe9b23a); k.box('flat', 5.42, 0.5, 2.12, bx, 1.3, bz, 0x1c3f7a); k.box('flat', 5.2, 0.5, 2.0, bx, 1.95, bz, 0xf3ead6); k.box('flat', 5.44, 0.16, 2.14, bx, 0.75, bz, 0xc8302a); for (const sx of [-1.7, 1.7]) for (const sz of [-1, 1]) k.add('flat', new THREE.CylinderGeometry(0.42, 0.42, 0.25, 10).rotateX(Math.PI / 2).translate(bx + sx, 0.42, bz + sz), 0x1d1d1f); for (let i = 0; i < 4; i++) k.box('flat', 0.8, 0.42, 2.14, bx - 1.9 + i * 1.2, 1.36, bz, 0x2c3a44); }
    skyline(k, r, count(70), 95, 170, 3, 9, [0xcdb695, 0xd8c8a8, 0xc2a888, 0xbfc2b8], (x, z) => z > 0 && Math.abs(x) < hx + 20);
  } else if (cid === 'plateau' || cid === 'mermoz') {
    const five = cid === 'mermoz', bx = hx + 0.3, bz = hz + 0.3, BH = 1.1, T = 0.12, open = P.post + 0.14;
    // the boards: solid to 1.1 m all round, the goals' mouths open in the end boards (to just above the bar); art on their inner faces
    const boardCol = five ? 0x20242b : 0x3a3f47, capCol = five ? 0xd8b47f : 0xe9b23a;
    for (const s of [-1, 1]) { k.box('flat', 2 * bx + T, BH, T, 0, 0, s * (bz + T / 2), boardCol); k.box('flat', 2 * bx + T, 0.06, T + 0.06, 0, BH, s * (bz + T / 2), capCol); }
    for (const e of [-1, 1]) { for (const s of [-1, 1]) k.box('flat', T, BH, bz - open, e * (bx + T / 2), 0, s * (open + (bz - open) / 2), boardCol); k.box('flat', T, BH - P.bar - 0.06, 2 * open, e * (bx + T / 2), P.bar + 0.06, 0, capCol); k.box('flat', T + 0.06, 0.06, 2 * bz, e * (bx + T / 2), BH, 0, capCol);
      // the goal's recess behind the opening: a small steel box so the net sits in a pocket, not in the street
      k.box('flat', 0.06, BH, 2 * open + 0.3, e * (hx + P.net + 0.25), 0, 0, boardCol); for (const s of [-1, 1]) k.box('flat', P.net, BH, 0.06, e * (bx + T + P.net / 2 - 0.1), 0, s * (open + 0.12), boardCol); }
    const art = five ? [7, 7, 7, 7] : [4, 5, 0, 5, 4, 1];
    for (const s of [-1, 1]) { const n = Math.round(2 * bx / (five ? 4.2 : 3.4)), w = 2 * bx / n, zf = s * (bz - 0.005); for (let i = 0; i < n; i++) { if (!five && i % 3 === 2) continue; const a = -bx + i * w + 0.06, b = a + w - 0.12, p = PANEL(art[i % art.length]); if (s < 0) k.quad('art', [a, 0.05, zf], [b, 0.05, zf], [b, BH - 0.03, zf], [a, BH - 0.03, zf], 0xffffff, p); else k.quad('art', [b, 0.05, zf], [a, 0.05, zf], [a, BH - 0.03, zf], [b, BH - 0.03, zf], 0xffffff, p); } }
    for (const e of [-1, 1]) for (const s of [-1, 1]) { const xf = e * (bx - 0.005), a = s > 0 ? open + 0.1 : -bz + 0.1, b = s > 0 ? bz - 0.1 : -open - 0.1, p = PANEL(five ? 7 : e * s > 0 ? 5 : 4); if (e > 0) k.quad('art', [xf, 0.05, b], [xf, 0.05, a], [xf, BH - 0.03, a], [xf, BH - 0.03, b], 0xffffff, p); else k.quad('art', [xf, 0.05, a], [xf, 0.05, b], [xf, BH - 0.03, b], [xf, BH - 0.03, a], 0xffffff, p); }
    // the fence above: chain-link (Plateau) or netting (Mermoz) to the walls' height, steel posts, a top rail
    const fm = five ? 'mesh' : 'link', cell = five ? 0.16 : 0.22, steel = five ? 0x2c313a : 0x767b82;
    for (const s of [-1, 1]) k.quad(fm, [-bx, BH, s * bz], [bx, BH, s * bz], [bx, WH, s * bz], [-bx, WH, s * bz], 0xffffff, [0, 0, 2 * bx / cell, (WH - BH) / cell]);
    for (const e of [-1, 1]) k.quad(fm, [e * bx, BH, -bz], [e * bx, BH, bz], [e * bx, WH, bz], [e * bx, WH, -bz], 0xffffff, [0, 0, 2 * bz / cell, (WH - BH) / cell]);
    const nxp = Math.round(2 * bx / 3.4), nzp = Math.round(2 * bz / 3.4);
    for (let i = 0; i <= nxp; i++) for (const s of [-1, 1]) k.cyl('flat', 0.04, 0.04, WH, -bx + i * 2 * bx / nxp, 0, s * (bz + 0.06), steel, 5);
    for (let i = 1; i < nzp; i++) for (const e of [-1, 1]) k.cyl('flat', 0.04, 0.04, WH, e * (bx + 0.06), 0, -bz + i * 2 * bz / nzp, steel, 5);
    for (const s of [-1, 1]) k.tube('flat', [-bx, WH, s * bz], [bx, WH, s * bz], 0.035, steel, 5); for (const e of [-1, 1]) k.tube('flat', [e * bx, WH, -bz], [e * bx, WH, bz], 0.035, steel, 5);
    if (five) {
      mood.night = true; mood.sky = 0x0d1522; mood.fog = 0x0d1522;
      // the roof's net, hinted: cables across, a strip of netting leaning in all round
      for (let i = 1; i < nxp; i++) k.tube('flat', [-bx + i * 2 * bx / nxp, WH, -bz], [-bx + i * 2 * bx / nxp, WH + 0.25, 0], 0.012, 0x9aa0a8, 3), k.tube('flat', [-bx + i * 2 * bx / nxp, WH + 0.25, 0], [-bx + i * 2 * bx / nxp, WH, bz], 0.012, 0x9aa0a8, 3);
      for (const s of [-1, 1]) k.quad('mesh', [-bx, WH, s * bz], [bx, WH, s * bz], [bx, WH + 0.35, s * (bz - 1.5)], [-bx, WH + 0.35, s * (bz - 1.5)], 0xffffff, [0, 0, 2 * bx / cell, 1.5 / cell]);
      // LED masts along both sides, a paved yard, a second court beside (−z), the clubhouse container, hedges, a car park
      for (const s of [-1, 1]) for (const fx of s > 0 ? [-1, 1] : [-0.62, 0, 0.62]) mast(k, fx * hx * 1.1, s * (bz + 0.9), 7.2, fx * hx * 0.6, 0, true);
      k.flat('flat', -hx - 9, -hz - 30, hx + 9, hz + 10, -0.02, 0x565b63);
      const oz = -(2 * hz + 6.5); k.flat('flat', -bx, oz - bz, bx, oz + bz, 0.0, 0x2a8442); for (let i = 0; i < 4; i++) k.flat('flat', -hx + (i * 2 + 1) * hx / 4, oz - hz, -hx + (i * 2 + 2) * hx / 4, oz + hz, 0.006, 0x339450);
      for (const s of [-1, 1]) k.flat('flat', -hx, oz + s * hz - 0.05, hx, oz + s * hz + 0.05, 0.012, 0xf4f4f0); k.flat('flat', -0.05, oz - hz, 0.05, oz + hz, 0.012, 0xf4f4f0); for (const e of [-1, 1]) k.flat('flat', e * hx - 0.05, oz - hz, e * hx + 0.05, oz + hz, 0.012, 0xf4f4f0);
      for (const s of [-1, 1]) { k.box('flat', 2 * bx, BH, T, 0, 0, oz + s * bz, 0x20242b); k.quad('mesh', [-bx, BH, oz + s * bz], [bx, BH, oz + s * bz], [bx, WH, oz + s * bz], [-bx, WH, oz + s * bz], 0xffffff, [0, 0, 2 * bx / cell, (WH - BH) / cell]); }
      for (const e of [-1, 1]) { k.box('flat', T, BH, 2 * bz, e * bx, 0, oz, 0x20242b); k.quad('mesh', [e * bx, BH, oz - bz], [e * bx, BH, oz + bz], [e * bx, WH, oz + bz], [e * bx, WH, oz - bz], 0xffffff, [0, 0, 2 * bz / cell, (WH - BH) / cell]); }
      for (const fx of [-0.62, 0.62]) mast(k, fx * hx * 1.1, oz - bz - 0.9, 7.2, fx * hx * 0.6, oz, true);
      // the clubhouse: two containers, one on the other, a terrace, a lit window band
      { const x = -hx - 5.5, z = -hz - 3; k.box('flat', 2.6, 2.6, 6.2, x, 0, z, 0x1f7f86); k.box('flat', 2.6, 2.6, 6.2, x, 2.62, z + 1.2, 0xd8b47f); k.box('glow', 0.05, 1.1, 3.6, x + 1.32, 1.0, z, 0xffe9b8); k.box('glow', 0.05, 0.9, 2.2, x + 1.32, 3.5, z + 1.2, 0xffe9b8); k.box('flat', 2.2, 0.1, 6.2, x + 2.4, 2.5, z, 0x2c313a); for (const dz of [-2.9, 2.9]) k.cyl('flat', 0.05, 0.05, 2.5, x + 3.4, 0, z + dz, 0x2c313a, 5); }
      for (const [x0, z0, x1, z1] of [[-hx - 8.6, hz + 2.2, hx + 8.6, hz + 3.1], [hx + 3, -hz - 28, hx + 3.9, hz + 2.2]]) k.box('flat', x1 - x0, 0.9, z1 - z0, (x0 + x1) / 2, 0, (z0 + z1) / 2, 0x2f6a3a);
      for (let i = 0; i < 7; i++) { const x = hx + 6.2 + (i % 2) * 0.2, z = -hz - 24 + i * 5.4; k.flat('flat', x - 0.06, z - 2.6, x + 5, z - 2.5, 0.0, 0xd9d9d4); if (i % 3 !== 1) { const col = [0xb9bcc0, 0x2b2f3a, 0xc8302a, 0xf2ece1][i % 4]; k.box('flat', 4.1, 0.75, 1.8, x + 2.6, 0.3, z, col); k.box('flat', 2.2, 0.6, 1.66, x + 2.5, 1.05, z, 0x1d2228); } }
      for (let i = 0; i < 6; i++) { const x = -hx - 7 + i * (2 * hx + 14) / 5; k.cyl('flat', 0.05, 0.07, 4.6, x, 0, hz + 4.4, 0x3a3e44, 5); k.box('glow', 0.5, 0.1, 0.24, x, 4.6, hz + 4.2, 0xffe3a8); }
      // apartment blocks beyond, their windows lit here and there
      for (let i = 0; i < count(20); i++) { const a = i / 20 * 6.283 + r() * 0.2, R = 58 + r() * 50, x = Math.sin(a) * R * 1.2, z = Math.cos(a) * R; if (!tallOk(x, z)) continue; const h = 9 + r() * 14, w = 12 + r() * 10, d = 9 + r() * 4; k.box('facade', w, h, d, x, 0, z, [0x8d97a6, 0x9a9388, 0x7f8794, 0xa79f92][i % 4], r() * 0.4, 3.1); for (let j = 0; j < 7; j++) { const lx = (Math.floor(r() * (w / 3.1)) - w / 6.2 + 0.5) * 3.1, ly = (Math.floor(r() * (h / 3.1)) + 0.38) * 3.1; if (Math.abs(lx) < w / 2 - 1 && ly < h - 1) k.box('glow', 1.5, 1.4, 0.06, x + lx, ly, z + (z > 0 ? -1 : 1) * (d / 2 + 0.06), 0xffd98a); } }
    } else {
      mood.sky = 0xb9cfe2; mood.fog = 0xc9ccd0;
      // a paved square round the cage, kerbs, a street on +z, masts at the corners, benches, bollards
      k.flat('flat', -hx - 7, -hz - 7, hx + 7, hz + 7, -0.02, 0x9d9a92); for (let x = -hx - 7; x < hx + 7; x += 3.5) k.flat('flat', x, -hz - 7, x + 0.05, hz + 7, -0.012, 0x86837c);
      k.flat('flat', -160, hz + 9, 160, hz + 18, -0.02, 0x3b3d42); for (let x = -150; x < 150; x += 7) k.flat('flat', x, hz + 13.4, x + 3, hz + 13.6, -0.01, 0xe9e2c8);
      k.flat('flat', -hx - 22, -160, -hx - 13, 160, -0.02, 0x3b3d42); k.flat('flat', hx + 13, -160, hx + 22, 160, -0.02, 0x3b3d42);
      for (const e of [-1, 1]) for (const s of [-1, 1]) mast(k, e * (bx + 1.2), s * (bz + 1.2), 9, e * hx * 0.3, 0);
      for (const s of [-1, 1]) for (const x of [-hx * 0.5, hx * 0.5]) { k.box('flat', 2.4, 0.08, 0.5, x, 0.44, s * (hz + 4.6), 0x7a5a3a); k.box('flat', 0.12, 0.44, 0.5, x - 1, 0, s * (hz + 4.6), 0x4a4e55); k.box('flat', 0.12, 0.44, 0.5, x + 1, 0, s * (hz + 4.6), 0x4a4e55); }
      for (let x = -hx - 6; x <= hx + 6.01; x += 3) k.cyl('flat', 0.09, 0.11, 0.8, x, 0, hz + 7.6, 0x2b2f3a, 6);
      for (let i = 0; i < 6; i++) { const x = -40 + i * 15 + r() * 4, col = [0xf2c12e, 0x2b2f3a, 0xf2ece1, 0xc8302a, 0xf2c12e, 0x8d97a6][i]; k.box('flat', 4.2, 0.8, 1.8, x, 0.3, hz + 11.2, col); k.box('flat', 2.3, 0.62, 1.66, x - 0.1, 1.1, hz + 11.2, 0x1d2228); }
      // the towers: glass and concrete on −z and the corners, older arcaded buildings (ochre, shutters) nearer; low blocks only in the corridors
      const tw = [0x9aa7b4, 0xc9c2b2, 0x7f8c99, 0xd8cdb8, 0xb3b8bd, 0x8b96a3];
      for (let x = -hx - 9, i = 0; x < hx + 10; i++) { const w = 9 + r() * 6, h = i % 2 ? 18 + r() * 26 : 9 + r() * 5; k.box('facade', w, h, 10, x + w / 2, 0, -(hz + 13 + (i % 2) * 2), i % 2 ? tw[i % 6] : [0xd9b77a, 0xe6d3ad, 0xcfa56a][i % 3], 0, i % 2 ? 3.4 : 3); if (!(i % 2)) { k.box('flat', w, 0.3, 2.2, x + w / 2, 3.4, -(hz + 7.4), 0xb89a66); for (let a = x + 0.6; a < x + w; a += 2.6) k.box('flat', 0.4, 3.4, 0.4, a, 0, -(hz + 6.6), 0xe6d3ad); } x += w + 0.8; }
      for (const e of [-1, 1]) for (let j = 0; j < 4; j++) { const z = -hz - 2 + j * 15 - 22, h = 16 + r() * 30; if (tallOk(e * (hx + 28), z)) k.box('facade', 11, h, 12, e * (hx + 29 + r() * 3), 0, z, tw[(j + e + 2) % 6], 0, 3.4); }
      for (const e of [-1, 1]) k.box('facade', 10, 4.4, 12, e * (hx + 29), 0, 2, 0xd9b77a, 0, 3);
      for (let x = -70, i = 0; x < 70; i++) { const w = 12 + r() * 8; k.box('facade', w, Math.abs(x + w / 2) < hx + 14 ? 30 + r() * 30 : 14 + r() * 22, 12, x + w / 2, 0, hz + (Math.abs(x + w / 2) < hx + 14 ? 62 : 26) + r() * 4, tw[i % 6], 0, 3.4); x += w + 1.5; }
      skyline(k, r, count(40), 70, 150, 16, 70, tw, (x, z) => !tallOk(x, z) || Math.abs(x) < hx + 34 && Math.abs(z) < 60);
      for (const [x, z] of [[-hx - 9.5, -hz - 4], [hx + 9.5, -hz - 4], [-hx - 9.5, hz + 5.6], [hx + 9.5, hz + 5.6]]) palm(k, x, z, 6.5, r);
      // colour: awnings under the arcades, two painted gable walls, planters with neems
      for (let x = -hx - 8, i = 0; x < hx + 8; x += 4.2, i++) { const c = [0xc8302a, 0x1f7f86, 0xe9b23a, 0xf3ead6][i % 4]; const g = new THREE.BoxGeometry(3.4, 0.08, 1.5).rotateX(-0.35).translate(x + 1.7, 2.75, -(hz + 8.2)); k.add('flat', g, c); }
      for (const [x, pn] of [[-hx * 0.55, 3], [hx * 0.5, 2]] as const) { const z = -(hz + 5.9), w = 6; k.box('flat', w + 0.5, 4.6, 0.25, x, 0, z - 0.2, 0xe6d3ad); k.quad('art', [x - w / 2, 0.3, z], [x + w / 2, 0.3, z], [x + w / 2, 4.3, z], [x - w / 2, 4.3, z], 0xffffff, PANEL(pn)); }
      for (const e of [-1, 1]) { k.box('flat', 1.8, 0.6, 1.8, e * (hx + 4.5), 0, -(hz + 4.4), 0x7a7d82); tree(k, e * (hx + 4.5), -(hz + 4.4), 'neem', r); }
    }
  } else if (cid === 'corniche') {
    mood.sky = 0xf3cfa0; mood.fog = 0xf0d2a8;
    // a concrete terrace above the ocean: a kerb round the paint, a balustrade on the sea side (−z), rocks falling to the water
    const tx = hx + 9, tz0 = -(hz + 7.5), tz1 = hz + 9;
    k.flat('flat', -tx, tz0, tx, tz1, -0.03, 0xd9ccb0);
    for (const s of [-1, 1]) k.box('flat', 2 * ax + 0.3, 0.14, 0.3, 0, -0.02, s * (az + 0.15), 0xf6efe0); for (const e of [-1, 1]) k.box('flat', 0.3, 0.14, 2 * az, e * (ax + 0.15), -0.02, 0, 0xf6efe0);
    k.box('flat', 2 * tx, 0.12, 0.34, 0, 0.92, tz0, 0xf6efe0); k.box('flat', 2 * tx, 0.16, 0.4, 0, 0, tz0, 0xf6efe0); for (let x = -tx; x <= tx + 0.01; x += 0.5) k.box('flat', 0.14, 0.78, 0.14, x, 0.15, tz0, (Math.round(x * 2) % 8 === 0) ? 0x1f7f86 : 0xf6efe0);
    k.box('flat', 2 * tx + 0.6, 7, 0.6, 0, -7.02, tz0 - 0.3, 0xb8a888); for (const e of [-1, 1]) k.box('flat', 0.6, 7, tz1 - tz0, e * (tx + 0.3), -7.02, (tz0 + tz1) / 2, 0xb8a888);
    for (let i = 0; i < count(34); i++) { const x = (r() - 0.5) * 2 * (tx + 26), z = tz0 - 1 - r() * 9, s = 1.2 + r() * 2.6; k.add('flat', new THREE.DodecahedronGeometry(1, 0).scale(s * 1.3, s, s).rotateY(r() * 6).translate(x, -5.6 + r() * 1.6 - (tz0 - z) * 0.25, z), [0x4a4038, 0x5a4e42, 0x3e3630][i % 3]); }
    // the cliff's land either side and behind (+z): the corniche road, a low wall, white villas with flat roofs, palms
    land(-260, tz0 + 2, 260, 260);
    // two steps of painted concrete along the +z side to sit on
    for (let i = 0; i < 2; i++) k.box('flat', 2 * hx, 0.4 * (i + 1), 0.9, 0, -0.02, az + 1.6 + i * 0.9, i ? 0xd9b98a : 0xf6efe0);
    k.flat('flat', -200, tz1 + 4, 200, tz1 + 12, -0.02, 0x45464a); for (let x = -190; x < 190; x += 8) k.flat('flat', x, tz1 + 7.9, x + 3.4, tz1 + 8.1, -0.01, 0xf0e6c8);
    k.box('flat', 400, 0.7, 0.3, 0, 0, tz1 + 3.2, 0xf6efe0);
    for (let x = -90, i = 0; x < 90; i++) { const w = 9 + r() * 7, far = Math.abs(x + w / 2) < hx + 14; k.box('facade', w, far ? 4 + r() : 5 + r() * 5, 9, x + w / 2, 0, tz1 + (far ? 56 : 19) + r() * 3, [0xf6efe0, 0xefe2c8, 0xf2d9b8, 0xe8ece8][i % 4], 0, 3); x += w + 2 + r() * 5; }
    for (const [x, z, h] of [[-hx - 6, tz0 + 1.6, 8], [hx + 6.5, tz0 + 1.8, 9], [-hx - 6.8, hz + 5.5, 7], [hx + 7.2, hz + 6.2, 8.2], [-hx - 13, tz1 + 1.5, 9], [hx + 14, tz1 + 1.8, 8], [-hx - 20, -4, 8.5], [hx + 22, -2, 9]]) palm(k, x, z, h, r);
    for (const x of [-hx - 4.5, hx + 4.5]) { k.box('flat', 2.6, 0.1, 0.55, x, 0.45, tz1 - 1.4, 0xf6efe0); k.box('flat', 2.6, 0.5, 0.1, x, 0.5, tz1 - 1.1, 0x1f7f86); k.box('flat', 0.2, 0.45, 0.5, x - 1.1, 0, tz1 - 1.4, 0xb8a888); k.box('flat', 0.2, 0.45, 0.5, x + 1.1, 0, tz1 - 1.4, 0xb8a888); }
    for (const e of [-1, 1]) for (const s of [-1, 1]) { k.cyl('flat', 0.06, 0.09, 5.2, e * (ax + 1.6), 0, s * (az + 1.4), 0xf6efe0, 6); k.blob('glow', 0.24, 0.24, 0.24, e * (ax + 1.6), 5.3, s * (az + 1.4), 0xfff0c8, 1); }
    // the ocean to the horizon, a paler band where it breaks on the rocks; the lighthouse hill far along the coast; a headland the other way
    k.flat('water', -900, -900, 900, tz0 - 3, -6.4, 0xffffff); k.flat('flat', -260, tz0 - 9, 260, tz0 - 5.5, -6.36, 0xcfe6e2);
    k.flat('flat', -260, tz0 - 5.5, 260, tz0 + 2.2, -6.3, 0x6b6050);
    { const x = -150, z = -150; k.add('flat', new THREE.SphereGeometry(1, 10, 6, 0, 6.283, 0, 1.571).scale(70, 30, 46).translate(x, -6.4, z), 0x8f9a80); k.cyl('flat', 1.6, 2.2, 13, x, 22, z, 0xf6efe0, 8); k.cyl('flat', 2.3, 2.3, 0.6, x, 35, z, 0x3a3e44, 8); k.cyl('glow', 1.3, 1.3, 2, x, 35.6, z, 0xfff0c8, 8); k.add('flat', new THREE.ConeGeometry(1.9, 2, 8).translate(x, 38.6, z), 0xc8302a); }
    k.add('flat', new THREE.SphereGeometry(1, 10, 5, 0, 6.283, 0, 1.571).scale(110, 16, 40).translate(210, -6.4, -120), 0xa39c88);
    for (let i = 0; i < 4; i++) { const x = -120 + i * 70 + r() * 30, z = -90 - r() * 120; k.box('flat', 3.2, 0.5, 0.8, x, -6.4, z, [0xc8302a, 0x1c3f7a, 0xe9b23a, 0xf6efe0][i], r()); }
    skyline(k, r, count(30), 80, 150, 4, 16, [0xf2ead8, 0xe6d8bc, 0xd8cdb8], (x, z) => z < tz1 + 20 || !tallOk(x, z));
  } else {
    mood.sky = 0xa9d8ee; mood.fog = 0xd9ecf0;
    // the beach: the sea on −z (wet sand, foam, shallows, deep water), dunes and huts on +z, pirogues, parasols, the island
    const sea = -(hz + 10);
    k.flat('flat', -400, sea - 2.6, 400, sea + 3.4, -0.03, 0xcdb88a); k.flat('flat', -400, sea - 3.6, 400, sea - 0.6, -0.022, 0xb8a47a);
    k.flat('flat', -400, sea - 4.4, 400, sea - 2.4, -0.014, 0xf4f6ee);
    k.flat('flat', -400, sea - 16, 400, sea - 3.8, -0.01, 0x6cc7c2); k.flat('water', -900, -900, 900, sea - 15, -0.006, 0xffffff);
    for (let i = 0; i < 9; i++) { const x = -200 + i * 46 + r() * 20; k.flat('flat', x, sea - 9 - r() * 4, x + 16 + r() * 14, sea - 8.6 - r() * 4, -0.004, 0xeaf6f2); }
    const pirogue = (x: number, z: number, ry: number, len: number, tilt: number) => {
      const N = 10, m = new THREE.Matrix4().makeRotationZ(tilt).premultiply(new THREE.Matrix4().makeRotationY(ry)).setPosition(x, 0.05, z), P3 = (a: number[]) => { const v = new THREE.Vector3(a[0], a[1], a[2]).applyMatrix4(m); return [v.x, v.y, v.z]; };
      const st = (t: number) => { const u = t * 2 - 1, a = Math.abs(u), w = 0.62 * Math.pow(1 - Math.pow(a, 2.6), 0.8) + 0.02; return { x: u * len / 2, w, k: 0.04 + 0.75 * Math.pow(a, 3.2), g: 0.62 + 0.85 * Math.pow(a, 3) }; };
      const pan = PANEL(6);
      for (let i = 0; i < N; i++) { const a = st(i / N), b = st((i + 1) / N), u0 = pan[0] + (pan[2] - pan[0]) * ((i * 2 / N) % 1), u1 = u0 + (pan[2] - pan[0]) * 2 / N; for (const s of [-1, 1]) {
        const q = [P3([a.x, a.k, 0]), P3([b.x, b.k, 0]), P3([b.x, b.g, s * b.w]), P3([a.x, a.g, s * a.w])]; if (s > 0) k.quad('art2', q[0], q[1], q[2], q[3], 0xffffff, [u0, pan[1], u1, pan[3]]); else k.quad('art2', q[1], q[0], q[3], q[2], 0xffffff, [u1, pan[1], u0, pan[3]]); } }
      for (const t of [0.3, 0.5, 0.7]) { const a = st(t); const g = new THREE.BoxGeometry(0.22, 0.04, 2 * a.w).translate(a.x, a.g - 0.12, 0).applyMatrix4(m); k.add('flat', g, 0x9a7a52); }
      for (const u of [-1, 1]) { const g = new THREE.BoxGeometry(0.5, 0.5, 0.07).translate(u * (len / 2 + 0.05), 1.55, 0).applyMatrix4(m); k.add('flat', g, u > 0 ? 0xc8302a : 0x1c3f7a); }
      for (const dx of [-len * 0.3, len * 0.28]) { const g = new THREE.CylinderGeometry(0.09, 0.09, 1.9, 6).rotateX(Math.PI / 2).translate(dx, 0.0, 0).applyMatrix4(new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0.06, z)); k.add('flat', g, 0x7a6248); }
    };
    pirogue(-hx - 7.5, -(hz + 5.5), 0.5, 9, 0.16); pirogue(hx + 6.5, -(hz + 6), -0.35, 10, -0.14); pirogue(hx + 9, hz + 6.5, 1.25, 8.5, 0.18); pirogue(-hx * 0.2, -(hz + 7), 0.08, 9.5, 0.1); pirogue(-hx - 12, hz + 2, 1.5, 8, -0.15);
    if (!low) { pirogue(hx + 22, -(hz + 7.5), 0.2, 9, 0.12); pirogue(-hx - 24, -(hz + 6.5), -0.25, 10, -0.1); }
    const parasol = (x: number, z: number, c0: number, c1: number) => { k.cyl('flat', 0.03, 0.03, 2.3, x, 0, z, 0xf3ead6, 5); const g = new THREE.ConeGeometry(1.5, 0.55, 8, 1, true).toNonIndexed().translate(x, 2.45, z); k.add('flat', g, c0); const col = g.getAttribute('color') as THREE.BufferAttribute, cc = new THREE.Color(c1); for (let i = 0; i < col.count; i++) if (Math.floor(i / 6) % 2) col.setXYZ(i, cc.r, cc.g, cc.b); };
    const ps: [number, number, number, number][] = [[-hx * 0.7, hz + 5, 0xc8302a, 0xf3ead6], [-hx * 0.2, hz + 6.4, 0x1f7f86, 0xf3ead6], [hx * 0.35, hz + 5.2, 0xe9b23a, 0xf3ead6], [hx * 0.8, hz + 6.8, 0x1c3f7a, 0xe9b23a], [-hx - 6, hz + 8, 0xf3ead6, 0xc8302a], [hx + 4.5, -(hz + 4.5), 0xe9b23a, 0x1f7a44], [-hx - 4, -(hz + 4.2), 0xc8302a, 0xe9b23a]];
    for (const [x, z, a, b] of ps) { parasol(x, z, a, b); k.box('flat', 1.8, 0.04, 0.9, x + 0.5, 0.01, z + 0.9, [0x1f7f86, 0xc8302a, 0xf3ead6][Math.abs(Math.round(x)) % 3], 0.3); }
    // huts of the beach's eating places behind (+z): timber, thatch, low; palms; dunes with grass
    for (let i = 0; i < 7; i++) { const x = -hx - 16 + i * (2 * hx + 32) / 6 + r() * 2, z = hz + 13 + r() * 4, w = 4.5 + r() * 2; k.box('flat', w, 2.3, 4, x, 0, z, [0xb98f58, 0xf3ead6, 0xa87a4a, 0x1f7f86][i % 4]); k.add('flat', new THREE.ConeGeometry(w * 0.82, 1.7, 4).rotateY(Math.PI / 4).scale(1, 1, 0.85).translate(x, 3.15, z), 0xa58a54); k.box('flat', w + 1, 0.08, 1.8, x, 2.1, z - 2.6, 0xa58a54); for (const dx of [-w / 2, w / 2]) k.cyl('flat', 0.05, 0.05, 2.1, x + dx, 0, z - 3.4, 0x7a6248, 5); }
    for (let i = 0; i < count(14); i++) { const x = (r() - 0.5) * 2 * (hx + 60), z = hz + 22 + r() * 30; k.blob('flat', 9 + r() * 10, 1.2 + r() * 1.6, 6 + r() * 6, x, -0.2, z, 0xdcc793, 1); if (i % 2) k.blob('flat', 2 + r() * 2, 0.5, 1.6, x + r() * 4, 1 + r(), z - 1, 0x8fa060, 0); }
    for (const [x, z, h] of [[-hx - 9, hz + 10, 8], [-hx - 14, hz + 12, 7], [hx + 13, hz + 13, 8.5], [hx + 10, hz + 9, 7.5], [hx + 17, hz + 3, 8], [-hx - 18, hz + 6, 8.6], [hx + 26, hz + 14, 9], [-hx - 28, hz + 15, 8], [-hx - 11, -(hz + 3.5), 8.5]]) palm(k, x, z, h, r);
    // the island across the water: a long low back, a few white houses, palms as specks; the headland
    { const z = sea - 190, x = 20; k.add('flat', new THREE.SphereGeometry(1, 14, 5, 0, 6.283, 0, 1.571).scale(120, 9, 26).translate(x, -0.1, z), 0x9aa884); k.add('flat', new THREE.SphereGeometry(1, 10, 5, 0, 6.283, 0, 1.571).scale(46, 13, 18).translate(x - 50, -0.1, z - 4), 0x8c9b78); k.flat('flat', x - 120, z + 24, x + 120, z + 27.5, 0.0, 0xeadcb4);
      for (let i = 0; i < 12; i++) k.box('flat', 3 + r() * 4, 2 + r() * 2, 3, x - 90 + i * 16 + r() * 6, 4 + r() * 3, z + 12 + r() * 4, 0xf6efe0); }
    for (let i = 0; i < 5; i++) { const x = -160 + i * 80 + r() * 30, z = sea - 40 - r() * 90; k.box('flat', 3.4, 0.5, 0.8, x, -0.05, z, [0xc8302a, 0x1c3f7a, 0xe9b23a, 0xf6efe0, 0x1f7a44][i], r()); }
    k.add('flat', new THREE.SphereGeometry(1, 10, 5, 0, 6.283, 0, 1.571).scale(120, 14, 40).translate(-260, -0.1, sea - 60), 0xa7a58c);
    skyline(k, r, count(26), 90, 150, 4, 12, [0xf2ead8, 0xe6d8bc, 0xd8cdb8], (x, z) => z < hz + 50 || !tallOk(x, z));
  }

  // ---- the meshes, one per material
  const px = low ? 512 : 1024, shadows = quality !== 'low';
  const surfTex = keep(surfaceTexture(cid, P, apron, px));
  const surf = new THREE.Mesh(keep(new THREE.PlaneGeometry(2 * ax, 2 * az).rotateX(-Math.PI / 2)), keep(new THREE.MeshLambertMaterial({ map: surfTex, transparent: !cage, depthWrite: cage })));
  surf.name = 'court_surface'; surf.receiveShadow = true; surf.renderOrder = -2; group.add(surf);
  const mesh = (key: string, mat: THREE.Material, cast = false, order = 0) => { const g = k.build(key); if (!g) { mat.dispose(); return null; } const m = new THREE.Mesh(keep(g), keep(mat)); m.name = 'court_' + key; m.castShadow = cast && shadows; m.receiveShadow = true; m.renderOrder = order; group.add(m); return m; };
  const tex = (t: THREE.CanvasTexture) => keep(t);
  mesh('grain', new THREE.MeshLambertMaterial({ map: tex(tileTexture('grain')), vertexColors: true }));
  mesh('flat', new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), true);
  const walls = keep(facadeMaterial(low)); mesh('facade', walls.mat, true);
  mesh('tin', new THREE.MeshLambertMaterial({ map: tex(tileTexture('tin')), vertexColors: true }), true);
  const art = tex(artTexture(px));
  mesh('art', new THREE.MeshLambertMaterial({ map: art }));
  mesh('art2', new THREE.MeshLambertMaterial({ map: art, side: THREE.DoubleSide }), true);
  mesh('steel', new THREE.MeshStandardMaterial({ color: 0xe9e6dc, roughness: 0.55, metalness: 0.35 }), true);
  mesh('net', new THREE.MeshLambertMaterial({ color: 0xf4f4f0, map: tex(tileTexture('net')), alphaTest: 0.5, side: THREE.DoubleSide }));
  mesh('link', new THREE.MeshLambertMaterial({ color: 0xc9cdd0, map: tex(tileTexture('link')), transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.9 }), false, 2);
  mesh('mesh', new THREE.MeshLambertMaterial({ color: 0xdfe4e8, map: tex(tileTexture('net')), transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.55 }), false, 2);
  mesh('glow', new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  mesh('water', new THREE.MeshStandardMaterial({ color: cid === 'corniche' ? 0x2f7f92 : 0x2a8fa6, roughness: 0.22, metalness: 0.35 }));
  // (its light is the match's: src/minigames/showLight.ts)
  return { group, mood, night: on => { walls.night(on); }, dispose() { group.removeFromParent(); for (const d of disp) d.dispose(); } };
}

/**
 * Boards put round an open court so the ball comes back (Petit Camp's « rebonds » on a court that is not a cage): painted planks a metre high and
 * a light net above them to the walls' height, the corners rounded (PitchDims.round), the goals' mouths left open. One group, two draw calls.
 */
export function buildBoards(P: PitchDims, colour: number, trim: number): { group: THREE.Group; dispose(): void } {
  const group = new THREE.Group(); group.name = 'camp_boards';
  const hx = P.hx + 0.11, hz = P.hz + 0.11, rc = Math.max(0, P.round ?? 0), BH = 1, top = P.walls ?? 3.2, open = P.post + 0.16, lint = P.bar + 0.08;
  // the line the boards follow: a rounded rectangle, counter-clockwise from the +x end's lower corner
  const pts: [number, number][] = [], N = 5;
  for (const [sx, sz, a0] of [[1, -1, -Math.PI / 2], [1, 1, 0], [-1, 1, Math.PI / 2], [-1, -1, Math.PI]] as const) {
    if (rc <= 0) { pts.push([sx * hx, sz * hz]); continue; }
    for (let i = 0; i <= N; i++) { const a = a0 + (i / N) * Math.PI / 2; pts.push([sx * (hx - rc) + Math.cos(a) * rc, sz * (hz - rc) + Math.sin(a) * rc]); }
  }
  const solid: THREE.BufferGeometry[] = [], rail: THREE.BufferGeometry[] = [], npos: number[] = [], nuv: number[] = [];
  const wall = (ax: number, az: number, bx: number, bz: number, y0: number, y1: number, list: THREE.BufferGeometry[], t: number) => {
    const L = Math.hypot(bx - ax, bz - az); if (L < 0.02 || y1 - y0 < 0.02) return;
    const g = new THREE.BoxGeometry(L, y1 - y0, t); g.rotateY(-Math.atan2(bz - az, bx - ax)); g.translate((ax + bx) / 2, (y0 + y1) / 2, (az + bz) / 2); list.push(g);
  };
  const net = (ax: number, az: number, bx: number, bz: number, y0: number) => {
    const L = Math.hypot(bx - ax, bz - az), S = 0.14; if (L < 0.02 || top - y0 < 0.05) return;
    npos.push(ax, y0, az, bx, y0, bz, bx, top, bz, ax, y0, az, bx, top, bz, ax, top, az); nuv.push(0, 0, L / S, 0, L / S, (top - y0) / S, 0, 0, L / S, (top - y0) / S, 0, (top - y0) / S);
  };
  for (let i = 0; i < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length], end = Math.abs(ax) > hx - 0.01 && Math.abs(bx) > hx - 0.01;
    if (end) {
      // an end: the board either side of the goal's mouth, a lintel over it if the bar is below the boards' top; the net runs over the mouth
      const lo = Math.min(az, bz), hi = Math.max(az, bz);
      if (lo < -open) wall(ax, lo, ax, Math.min(hi, -open), 0, BH, solid, 0.1);
      if (hi > open) wall(ax, Math.max(lo, open), ax, hi, 0, BH, solid, 0.1);
      if (lint < BH) wall(ax, Math.max(lo, -open), ax, Math.min(hi, open), lint, BH, solid, 0.1);
      net(ax, lo, ax, Math.min(hi, -open), BH); net(ax, Math.max(lo, open), ax, hi, BH); net(ax, Math.max(lo, -open), ax, Math.min(hi, open), Math.max(BH, lint));
    } else { wall(ax, az, bx, bz, 0, BH, solid, 0.1); net(ax, az, bx, bz, BH); }
    wall(ax, az, bx, bz, BH, BH + 0.06, rail, 0.14); wall(ax, az, bx, bz, top - 0.05, top, rail, 0.05);
    // a post at each joint
    const p = new THREE.CylinderGeometry(0.035, 0.035, top, 6); p.translate(ax, top / 2, az); rail.push(p);
  }
  const disp: { dispose(): void }[] = [];
  const bm = new THREE.MeshLambertMaterial({ color: colour }), rm = new THREE.MeshLambertMaterial({ color: trim }); disp.push(bm, rm);
  // (the planks' colour on the boards, the trim on the rail and posts: one merged mesh, coloured by vertex)
  const paint = (g: THREE.BufferGeometry, c: number) => { const col = new THREE.Color(c), n = g.getAttribute('position').count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const all = mergeGeometries([...solid.map(g => paint(g.toNonIndexed(), colour)), ...rail.map(g => paint(g.toNonIndexed(), trim))], false)!;
  for (const g of [...solid, ...rail]) g.dispose();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true }); disp.push(all, mat);
  const mesh = new THREE.Mesh(all, mat); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh);
  const c = document.createElement('canvas'); c.width = c.height = 16; const g2 = c.getContext('2d')!; g2.fillStyle = '#fff'; g2.fillRect(0, 0, 16, 2); g2.fillRect(0, 0, 2, 16);
  const tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.NearestFilter;
  const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(npos, 3)); ng.setAttribute('uv', new THREE.Float32BufferAttribute(nuv, 2)); ng.computeVertexNormals();
  const nm = new THREE.MeshBasicMaterial({ color: 0xf1efe6, map: tex, alphaTest: 0.5, side: THREE.DoubleSide, transparent: true, opacity: 0.55 }); disp.push(tex, ng, nm);
  group.add(new THREE.Mesh(ng, nm));
  return { group, dispose() { group.removeFromParent(); for (const d of disp) d.dispose(); } };
}
