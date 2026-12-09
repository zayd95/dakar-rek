/**
 * Petit Camp's ground (src/multiplayer/campFormats.ts PITCHES.mini3 / mini5): the small pitch marked inside the neighbourhood's own ground, and
 * its two small goals — a welded tube frame 1.8 m wide and 0.9 m high with a net, as they stand on Senegal's street pitches. Built over the
 * district's pitch (src/world/pitches.ts: a 44 × 34 m surface): one textured plane in the district's own material (trodden sand, the Plateau's
 * concrete, Mermoz's synthetic turf) that covers the big pitch's lines and carries the small pitch's — touchlines, the halfway line, a centre
 * circle, a small arc before each goal — then the two goals. One group; nothing of the city is changed.
 */
import * as THREE from 'three';
import type { PitchDims } from './footballSim';
import type { PitchStyle } from '../world/pitches';

export interface StreetPitch { group: THREE.Group; dispose(): void }
const hexCss = (c: number) => '#' + c.toString(16).padStart(6, '0');
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

/** The surface with the small pitch's lines, at `ppm` pixels a metre over the district's 44 × 34 m ground. */
function groundTexture(P: PitchDims, st: PitchStyle, ppm: number): THREE.CanvasTexture {
  const GW = 44, GH = 34, c = document.createElement('canvas'); c.width = Math.round(GW * ppm); c.height = Math.round(GH * ppm);
  const g = c.getContext('2d')!, r = rng(st.surface), X = (x: number) => (x + GW / 2) * ppm, Z = (z: number) => (z + GH / 2) * ppm;
  g.fillStyle = hexCss(st.surface); g.fillRect(0, 0, c.width, c.height);
  if (st.stripes) for (let n = 0; n < 11; n++) { g.fillStyle = hexCss(st.stripes[n % 2]); g.fillRect(n * (c.width / 11), 0, c.width / 11 + 1, c.height); }
  else if (st.concrete) {
    // poured slabs: joints every 4 m, a few stains
    g.fillStyle = hexCss(st.field ?? st.surface); g.fillRect(X(-P.ex), Z(-P.ez), 2 * P.ex * ppm, 2 * P.ez * ppm);
    g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 1.2;
    for (let x = -20; x <= 20; x += 4) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), c.height); g.stroke(); }
    for (let z = -16; z <= 16; z += 4) { g.beginPath(); g.moveTo(0, Z(z)); g.lineTo(c.width, Z(z)); g.stroke(); }
    for (let n = 0; n < 14; n++) { g.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.04})`; g.beginPath(); g.ellipse(r() * c.width, r() * c.height, (1 + r() * 3) * ppm, (0.6 + r() * 2) * ppm, r() * 3, 0, 7); g.fill(); }
  } else {
    // sand: trodden patches, darker where the play is (the goal mouths, the middle), fine grain
    for (let n = 0; n < 60; n++) { const col = st.patches?.[n % st.patches.length] ?? st.surface; g.fillStyle = hexCss(col); g.globalAlpha = 0.25 + r() * 0.35; g.beginPath(); g.ellipse(r() * c.width, r() * c.height, (1.5 + r() * 4) * ppm, (1 + r() * 2.5) * ppm, r() * 3, 0, 7); g.fill(); }
    g.globalAlpha = 1;
    for (const [x, z, rx, rz] of [[-P.hx + 1.5, 0, 3, 2.2], [P.hx - 1.5, 0, 3, 2.2], [0, 0, 4, 3]] as const) { const gr = g.createRadialGradient(X(x), Z(z), 0, X(x), Z(z), rx * ppm); gr.addColorStop(0, 'rgba(60,40,20,.16)'); gr.addColorStop(1, 'rgba(60,40,20,0)'); g.fillStyle = gr; g.save(); g.translate(X(x), Z(z)); g.scale(1, rz / rx); g.translate(-X(x), -Z(z)); g.fillRect(X(x - rx), Z(z - rx), 2 * rx * ppm, 2 * rx * ppm); g.restore(); }
    for (let n = 0; n < 2600; n++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.05)'; g.fillRect(r() * c.width, r() * c.height, 1.5, 1.5); }
  }
  // the lines: paint on concrete and turf, a line drawn in the sand (softer, uneven) elsewhere
  const paint = !!st.stripes || !!st.concrete, lw = (paint ? 0.09 : 0.11) * ppm;
  g.strokeStyle = hexCss(st.line); g.globalAlpha = paint ? 0.95 : 0.7; g.lineWidth = lw; g.lineCap = 'round';
  if (!paint) g.setLineDash([ppm * 2.2, ppm * 0.12]);
  g.strokeRect(X(-P.hx), Z(-P.hz), 2 * P.hx * ppm, 2 * P.hz * ppm);
  g.beginPath(); g.moveTo(X(0), Z(-P.hz)); g.lineTo(X(0), Z(P.hz)); g.stroke();
  g.beginPath(); g.arc(X(0), Z(0), Math.min(2.5, P.hz * 0.28) * ppm, 0, Math.PI * 2); g.stroke();
  for (const s of [-1, 1]) { g.beginPath(); g.arc(X(s * P.hx), Z(0), (P.post + 1.3) * ppm, s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? Math.PI * 1.5 : Math.PI / 2); g.stroke(); }
  g.setLineDash([]); g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** One small goal's frame (tubes) at the origin, its mouth on x = 0 facing −x·`e`… built facing +x into the pitch for `e` = −1. */
function goalFrame(P: PitchDims, mat: THREE.Material): THREE.BufferGeometry[] {
  const R = P.postR, parts: THREE.BufferGeometry[] = [];
  const tube = (a: [number, number, number], b: [number, number, number]) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B), geo = new THREE.CylinderGeometry(R, R, L, 8);
    const m = new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()), new THREE.Vector3(1, 1, 1));
    geo.applyMatrix4(m); parts.push(geo);
  };
  void mat;
  for (const z of [-P.post, P.post]) {
    tube([0, 0, z], [0, P.bar, z]);                      // post
    tube([0, P.bar, z], [P.net, P.back, z]);             // roof stay
    tube([P.net, 0, z], [P.net, P.back, z]);             // back upright
    tube([0, R, z], [P.net, R, z]);                      // ground bar
  }
  tube([0, P.bar, -P.post], [0, P.bar, P.post]);         // crossbar
  tube([P.net, P.back, -P.post], [P.net, P.back, P.post]);
  tube([P.net, R, -P.post], [P.net, R, P.post]);
  return parts;
}

export function buildStreetPitch(P: PitchDims, cx: number, cz: number, y: number, st: PitchStyle, quality: 'low' | 'medium' | 'high'): StreetPitch {
  const group = new THREE.Group(); group.name = 'camp_street'; group.position.set(cx, 0, cz); group.userData.noLod = true;
  const disp: { dispose(): void }[] = [], keep = <T extends { dispose(): void }>(o: T) => { disp.push(o); return o; };
  const tex = keep(groundTexture(P, st, quality === 'low' ? 10 : quality === 'medium' ? 14 : 20));
  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(44, 34).rotateX(-Math.PI / 2)), keep(new THREE.MeshLambertMaterial({ map: tex })));
  ground.position.y = y; ground.receiveShadow = true; group.add(ground);
  // the goals: painted steel tube, a little worn; the net a fine white mesh
  const steel = keep(new THREE.MeshStandardMaterial({ color: 0xe9e6dc, roughness: 0.55, metalness: 0.35 }));
  const nc = document.createElement('canvas'); nc.width = nc.height = 16; const ng = nc.getContext('2d')!; ng.fillStyle = '#fff'; ng.fillRect(0, 0, 16, 2); ng.fillRect(0, 0, 2, 16);
  const ntex = keep(new THREE.CanvasTexture(nc)); ntex.wrapS = ntex.wrapT = THREE.RepeatWrapping; ntex.magFilter = THREE.NearestFilter;
  const netMat = keep(new THREE.MeshLambertMaterial({ color: 0xf4f4f0, map: ntex, alphaTest: 0.5, side: THREE.DoubleSide }));
  const S = 0.09;                                                                          // the net's mesh (m)
  for (const e of [1, -1]) {
    const g = new THREE.Group(); g.position.set(e * P.hx, y, 0); if (e < 0) g.rotation.y = Math.PI;
    for (const geo of goalFrame(P, steel)) { const m = new THREE.Mesh(keep(geo), steel); m.castShadow = true; g.add(m); }
    // the net: back, roof, two sides
    const pos: number[] = [], uv: number[] = [];
    const quad = (a: number[], b: number[], c: number[], d: number[]) => {
      const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / S, h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]) / S;
      pos.push(...a, ...b, ...c, ...a, ...c, ...d); uv.push(0, 0, w, 0, w, h, 0, 0, w, h, 0, h);
    };
    const zl = -P.post, zr = P.post, n = P.net, bk = P.back, br = P.bar;
    quad([n, 0, zl], [n, 0, zr], [n, bk, zr], [n, bk, zl]);
    quad([0, br, zl], [0, br, zr], [n, bk, zr], [n, bk, zl]);
    for (const z of [zl, zr]) { pos.push(0, 0, z, n, 0, z, n, bk, z, 0, 0, z, n, bk, z, 0, br, z); uv.push(0, 0, n / S, 0, n / S, bk / S, 0, 0, n / S, bk / S, 0, br / S); }
    const ngeo = keep(new THREE.BufferGeometry()); ngeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); ngeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); ngeo.computeVertexNormals();
    g.add(new THREE.Mesh(ngeo, netMat));
    group.add(g);
  }
  return { group, dispose() { group.removeFromParent(); for (const d of disp) d.dispose(); } };
}
