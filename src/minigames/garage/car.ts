import * as THREE from 'three';
import { mat, paint, put } from '../stage';

/** The car rapide, from as close as a mechanic sees it: its painted flank with the wheel's arch and the windows cut out of it, its sill, its mouldings; and its wheels. */
export const FLANK = { x0: -1.25, x1: 3.7, y0: 0.4, y1: 2.62, arch: 0.55 };
const PX = 420;
const flankPaint = () => { const W = (FLANK.x1 - FLANK.x0) * PX, H = (FLANK.y1 - FLANK.y0) * PX; return paint(W, H, (g, w, h) => {
  const X = (m: number) => (m - FLANK.x0) * PX, Y = (m: number) => h - (m - FLANK.y0) * PX, R = Math.random;
  g.fillStyle = '#1d56a5'; g.fillRect(0, 0, w, h); g.fillStyle = '#f5bd1f'; g.fillRect(0, 0, w, Y(1.46)); g.fillStyle = '#fbf3df'; g.fillRect(0, Y(1.46), w, Y(1.16) - Y(1.46));
  // the white band: rosettes and lozenges, a line of teeth above and below
  const rose = (x: number, y: number, r: number, c: string[]) => { for (let a = 0; a < 8; a++) { g.save(); g.translate(x, y); g.rotate(a * 0.785); g.fillStyle = c[a % 2]; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(r * 0.42, -r * 0.55, 0, -r); g.quadraticCurveTo(-r * 0.42, -r * 0.55, 0, 0); g.fill(); g.restore(); } g.fillStyle = c[2]; g.beginPath(); g.arc(x, y, r * 0.24, 0, 7); g.fill(); };
  const y1 = Y(1.31), T = 0.115 * PX;
  for (let i = 0; i < 18; i++) { const x = X(-1.1) + i * 0.275 * PX; if (i % 3 === 1) { g.fillStyle = '#c93226'; g.beginPath(); g.moveTo(x, y1 - T); g.lineTo(x + T * 1.05, y1); g.lineTo(x, y1 + T); g.lineTo(x - T * 1.05, y1); g.fill(); g.fillStyle = '#f5bd1f'; g.beginPath(); g.moveTo(x, y1 - T * 0.5); g.lineTo(x + T * 0.52, y1); g.lineTo(x, y1 + T * 0.5); g.lineTo(x - T * 0.52, y1); g.fill(); } else rose(x, y1, T, i % 2 ? ['#c93226', '#1d56a5', '#f5bd1f'] : ['#15803d', '#c93226', '#f5bd1f']); }
  for (let x = 0; x < w; x += 26) { g.fillStyle = '#c93226'; g.beginPath(); g.moveTo(x, Y(1.46)); g.lineTo(x + 13, Y(1.46) - 20); g.lineTo(x + 26, Y(1.46)); g.fill(); g.fillStyle = '#f5bd1f'; g.beginPath(); g.moveTo(x, Y(1.16)); g.lineTo(x + 13, Y(1.16) + 20); g.lineTo(x + 26, Y(1.16)); g.fill(); }
  // the blue: a ring of colours round the arch, a name, an eye, a baobab
  const ax = X(0), ay = Y(0.42); for (const [r, c, lw] of [[0.6, '#fbf3df', 16], [0.645, '#c93226', 16], [0.69, '#f5bd1f', 16]] as const) { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.arc(ax, ay, r * PX, 0, 7); g.stroke(); }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; const word = (t: string, x: number, y: number, s: number, f: string, e: string) => { g.font = `400 ${s}px 'CT Anton', Impact, sans-serif`; g.lineWidth = s * 0.2; g.strokeStyle = '#14213d'; g.strokeText(t, x + 5, y + 6); g.lineWidth = s * 0.13; g.strokeStyle = e; g.strokeText(t, x, y); g.fillStyle = f; g.fillText(t, x, y); };
  word('JÀMM REK', X(1.62), Y(0.84), 176, '#fbf3df', '#c93226'); word('SANT', X(-0.94), Y(1.03), 66, '#f5bd1f', '#c93226');
  g.fillStyle = '#fbf3df'; g.beginPath(); g.ellipse(X(2.86), Y(0.86), 92, 50, 0, 0, 7); g.fill(); g.lineWidth = 11; g.strokeStyle = '#14213d'; g.stroke(); g.fillStyle = '#15803d'; g.beginPath(); g.arc(X(2.86), Y(0.86), 38, 0, 7); g.fill(); g.fillStyle = '#14213d'; g.beginPath(); g.arc(X(2.86), Y(0.86), 18, 0, 7); g.fill(); g.lineWidth = 9; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(X(2.86) + i * 36, Y(0.86) - 56 + Math.abs(i) * 9); g.lineTo(X(2.86) + i * 46, Y(0.86) - 82 + Math.abs(i) * 11); g.stroke(); }
  for (const x of [0.86, 2.36, 3.4]) rose(X(x), Y(0.86), 46, ['#f5bd1f', '#c93226', '#fbf3df']);
  word('TERANGA EXPRESS', X(1.2), Y(2.36), 104, '#1d56a5', '#fbf3df');
  // years of road: dust from below, scratches, a dent repainted
  const d = g.createLinearGradient(0, Y(0.95), 0, h); d.addColorStop(0, 'rgba(190,150,96,0)'); d.addColorStop(1, 'rgba(176,134,82,.72)'); g.fillStyle = d; g.fillRect(0, Y(0.95), w, h);
  for (let i = 0; i < 240; i++) { g.strokeStyle = R() < 0.5 ? 'rgba(255,255,255,.16)' : 'rgba(40,24,10,.2)'; g.lineWidth = 1 + R() * 1.4; const x = R() * w, y = R() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.3) * 60, y + (R() - 0.5) * 14); g.stroke(); }
  for (let i = 0; i < 26; i++) { g.fillStyle = 'rgba(122,62,28,.75)'; g.beginPath(); g.ellipse(R() * w, Y(0.42 + R() * 0.12), 4 + R() * 14, 3 + R() * 6, 0, 0, 7); g.fill(); }
}); };
export function buildCar(): { group: THREE.Group; hub: THREE.Group } {
  const G = new THREE.Group(), F = FLANK, s = new THREE.Shape(); s.moveTo(F.x0, F.y0); const cy = 0.42, a0 = Math.asin((F.y0 - cy) / F.arch);
  s.lineTo(-Math.cos(a0) * F.arch, F.y0); s.absarc(0, cy, F.arch, Math.PI - a0, a0, true); s.lineTo(F.x1, F.y0); s.lineTo(F.x1, F.y1); s.lineTo(F.x0 + 0.3, F.y1); s.quadraticCurveTo(F.x0 + 0.05, F.y1 - 0.2, F.x0, 1.5); s.lineTo(F.x0, F.y0);
  for (const [x, w] of [[-0.62, 0.62], [0.28, 0.86], [1.34, 0.86], [2.4, 0.86]]) { const h = new THREE.Path(), r = 0.07, x0 = x - 0.0, x1 = x + w, b = 1.6, t = 2.16; h.moveTo(x0 + r, b); h.lineTo(x1 - r, b); h.quadraticCurveTo(x1, b, x1, b + r); h.lineTo(x1, t - r); h.quadraticCurveTo(x1, t, x1 - r, t); h.lineTo(x0 + r, t); h.quadraticCurveTo(x0, t, x0, t - r); h.lineTo(x0, b + r); h.quadraticCurveTo(x0, b, x0 + r, b); s.holes.push(h); }
  const g = new THREE.ShapeGeometry(s, 40), p = g.attributes.position, uv = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - F.x0) / (F.x1 - F.x0), (p.getY(i) - F.y0) / (F.y1 - F.y0));
  put(G, g, mat({ map: flankPaint(), roughness: 0.42, metalness: 0.05 }), 0, 0, 0.14);
  const dark = mat({ color: 0x1b1a1c, roughness: 0.95 }), steel = mat({ color: 0x8b9096, roughness: 0.4, metalness: 0.6 }), rub = mat({ color: 0x26262a, roughness: 0.7 });
  put(G, new THREE.CylinderGeometry(F.arch, F.arch, 0.72, 40, 1, true, Math.PI / 2 - 0.02, Math.PI + 0.04).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2a2826, side: THREE.BackSide, roughness: 1 }), 0, cy, -0.22); put(G, new THREE.CircleGeometry(F.arch + 0.02, 32), dark, 0, cy, -0.57, false);
  const lip = put(G, new THREE.TorusGeometry(F.arch, 0.018, 8, 48, Math.PI), rub, 0, cy, 0.145); lip.scale.z = 1.4;
  put(G, new THREE.BoxGeometry(F.x1 - 0.56, 0.1, 0.12), steel, (F.x1 + 0.56) / 2, 0.36, 0.1); put(G, new THREE.BoxGeometry(0.66, 0.1, 0.12), steel, -0.9, 0.36, 0.1); put(G, new THREE.BoxGeometry(F.x1 - F.x0, 0.022, 0.03), steel, (F.x1 + F.x0) / 2, 1.15, 0.15); put(G, new THREE.BoxGeometry(F.x1 - F.x0, 0.022, 0.03), steel, (F.x1 + F.x0) / 2, 1.47, 0.15);
  put(G, new THREE.BoxGeometry(5, 0.1, 1.6), dark, 1.2, 0.44, -0.75); put(G, new THREE.BoxGeometry(F.x1 - F.x0, 0.06, 1.8), mat({ color: 0xf5bd1f }), (F.x1 + F.x0) / 2, 2.64, -0.72);
  put(G, new THREE.BoxGeometry(4.8, 1.0, 0.05), mat({ color: 0x4d6f86 }), 1.2, 1.9, -1.5);                    // the far side's lining, through the windows
  put(G, new THREE.CylinderGeometry(0.07, 0.07, 0.34, 14).rotateX(Math.PI / 2), mat({ color: 0xd7402c, emissive: 0x401008 }), -1.12, 0.82, 0.02);   // the bumper's end and a lamp
  put(G, new THREE.BoxGeometry(0.3, 0.13, 0.34), steel, -1.34, 0.5, -0.02);
  for (let i = 0; i < 9; i++) put(G, new THREE.SphereGeometry(0.011, 8, 6), steel, F.x0 + 0.1 + i * 0.58, 1.52, 0.145, false);
  // the hub and its five studs: they stay when the wheel goes
  const hub = new THREE.Group(); hub.position.set(0, cy, 0); G.add(hub); put(hub, new THREE.CylinderGeometry(0.17, 0.17, 0.05, 28).rotateX(Math.PI / 2), mat({ color: 0x6a4a38, roughness: 0.8, metalness: 0.4 }), 0, 0, -0.045); put(hub, new THREE.CylinderGeometry(0.21, 0.21, 0.1, 28).rotateX(Math.PI / 2), mat({ color: 0x3c3936, metalness: 0.4 }), 0, 0, -0.13); put(hub, new THREE.CylinderGeometry(0.055, 0.06, 0.12, 20).rotateX(Math.PI / 2), steel, 0, 0, 0.01);
  for (let i = 0; i < 5; i++) { const a = nutAngle(i); put(hub, new THREE.CylinderGeometry(0.011, 0.011, 0.14, 10).rotateX(Math.PI / 2), steel, Math.cos(a) * LUG, Math.sin(a) * LUG, 0.03); }
  return { group: G, hub };
}
export const LUG = 0.13, RAD = 0.4;
export const nutAngle = (i: number) => Math.PI / 2 - (i * Math.PI * 2) / 5;
/** A wheel, facing +z: a tyre with its tread and its letters, a painted steel rim, five holes. `flat`: it sits down on its rim. */
export function buildWheel(rim: number, stripe: string, flat: boolean): THREE.Group {
  const G = new THREE.Group(), prof: [number, number][] = [[0.235, -0.085], [0.27, -0.1], [0.34, -0.105], [0.385, -0.085], [0.4, -0.055], [0.4, 0.055], [0.385, 0.085], [0.34, 0.105], [0.27, 0.1], [0.235, 0.085]];
  const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 72).rotateX(Math.PI / 2);
  if (flat) { const p = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const y = p.getY(i), lim = -0.3; if (y < lim) { const over = lim - y; p.setY(i, lim - over * 0.28); p.setZ(i, p.getZ(i) * (1 + over * 4.5)); p.setX(i, p.getX(i) * (1 + over * 0.6)); } } g.computeVertexNormals(); }
  const side = paint(1024, 128, (c, w, h) => { c.fillStyle = '#2b2a2c'; c.fillRect(0, 0, w, h); c.fillStyle = '#1b1a1c'; for (let x = 0; x < w; x += 14) c.fillRect(x, 50, 6, 28); c.fillStyle = 'rgba(190,150,100,.28)'; for (let i = 0; i < 900; i++) c.fillRect(Math.random() * w, Math.random() * h, 3, 2); c.fillStyle = 'rgba(210,205,195,.55)'; c.fillRect(0, 105, w, 2.500); });
  put(G, g, mat({ map: side, roughness: 0.92 }));
  const face = paint(512, 512, (c, w) => { const m = w / 2, k = m / 0.245; c.fillStyle = stripe; c.fillRect(0, 0, w, w); c.fillStyle = '#' + rim.toString(16).padStart(6, '0'); c.beginPath(); c.arc(m, m, 0.215 * k, 0, 7); c.fill(); const sh = c.createRadialGradient(m, m, 0.07 * k, m, m, 0.22 * k); sh.addColorStop(0, 'rgba(0,0,0,.28)'); sh.addColorStop(0.5, 'rgba(255,255,255,.10)'); sh.addColorStop(1, 'rgba(0,0,0,.25)'); c.fillStyle = sh; c.fillRect(0, 0, w, w);
    for (let i = 0; i < 5; i++) { const a = nutAngle(i) + 0.628; c.fillStyle = '#141212'; c.beginPath(); c.ellipse(m + Math.cos(a) * 0.17 * k, m - Math.sin(a) * 0.17 * k, 0.034 * k, 0.021 * k, -a + 1.57, 0, 7); c.fill(); } if (flat) { c.fillStyle = 'rgba(120,60,24,.35)'; for (let i = 0; i < 70; i++) { c.beginPath(); c.ellipse(Math.random() * w, Math.random() * w, 4 + Math.random() * 16, 3 + Math.random() * 9, 0, 0, 7); c.fill(); } } });
  const rimG = new THREE.LatheGeometry([[0.06, 0.0], [0.17, 0.0], [0.2, -0.03], [0.225, -0.01], [0.236, 0.075], [0.246, 0.09]].map(([r, y]) => new THREE.Vector2(r, y)), 60).rotateX(Math.PI / 2), P = rimG.attributes.position, U = rimG.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < P.count; i++) U.setXY(i, 0.5 + P.getX(i) / 0.49, 0.5 + P.getY(i) / 0.49);
  put(G, rimG, new THREE.MeshStandardMaterial({ map: face, roughness: 0.38, metalness: 0.35, side: THREE.DoubleSide })); put(G, new THREE.CylinderGeometry(0.02, 0.02, 0.05, 6).rotateX(Math.PI / 2), mat({ color: 0x141212 }), 0.0, -0.205, 0.05);
  return G;
}
/** The yard behind and around: the painted wall, old tyres, a tree's shade, sand black with oil. */
export function buildYard(scene: THREE.Object3D) {
  const sand = paint(1024, 1024, (g, w, h) => { g.fillStyle = '#c8a16a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 6000; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(255,240,205,.13)' : 'rgba(80,50,24,.10)'; g.fillRect(Math.random() * w, Math.random() * h, 3, 2); } for (let i = 0; i < 17; i++) { const x = 300 + Math.random() * 500, y = 380 + Math.random() * 400, r = 20 + Math.random() * 70, k = g.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, 'rgba(34,24,16,.62)'); k.addColorStop(0.7, 'rgba(40,28,18,.4)'); k.addColorStop(1, 'rgba(40,28,18,0)'); g.fillStyle = k; g.fillRect(x - r, y - r, 2 * r, 2 * r); } g.strokeStyle = 'rgba(90,60,30,.25)'; g.lineWidth = 16; for (let i = 0; i < 4; i++) { g.setLineDash([9, 7]); g.beginPath(); g.moveTo(0, 520 + i * 60); g.bezierCurveTo(300, 480 + i * 70, 700, 640 + i * 20, 1024, 560 + i * 60); g.stroke(); } });
  put(scene, new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), mat({ map: sand, roughness: 1 }), 0, 0, -1); put(scene, new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2), mat({ color: 0xc8a16a, roughness: 1 }), 0, -0.02, 0);
  const wall = paint(1024, 320, (g, w, h) => { g.fillStyle = '#efe2c4'; g.fillRect(0, 0, w, h); g.fillStyle = '#1d6f8a'; g.fillRect(0, h * 0.62, w, h); g.fillStyle = 'rgba(150,110,64,.35)'; for (let i = 0; i < 60; i++) g.fillRect(Math.random() * w, h - Math.random() * 46, 40, 40); g.font = "400 118px 'CT Anton', Impact, sans-serif"; g.textAlign = 'center'; g.fillStyle = '#c93226'; g.fillText('GARAGE MODOU', w * 0.5, 140); g.font = "400 46px 'CT Anton', Impact, sans-serif"; g.fillStyle = '#14213d'; g.fillText('PNEUS · FREINS · TÔLERIE · VULCANISATEUR', w * 0.5, 184); g.fillStyle = '#26262a'; for (const x of [90, 934]) { g.beginPath(); g.arc(x, 105, 58, 0, 7); g.fill(); g.fillStyle = '#efe2c4'; g.beginPath(); g.arc(x, 105, 27, 0, 7); g.fill(); g.fillStyle = '#26262a'; } });
  put(scene, new THREE.BoxGeometry(8.4, 2.6, 0.2), mat({ map: wall }), -5.1, 1.3, -5.2);
  const tyre = new THREE.TorusGeometry(0.31, 0.115, 9, 26).rotateX(Math.PI / 2), tm = mat({ color: 0x2b2a2c, roughness: 0.95 }), white = mat({ color: 0xe9e4d8 }), red = mat({ color: 0xc93226 });
  for (const [x, z, n] of [[-3.0, -3.7, 4], [-3.9, -3.9, 3], [-2.35, -4.2, 2], [-6.1, -3.8, 5]]) for (let i = 0; i < n; i++) put(scene, tyre, i % 2 && x < -3.5 ? (i % 4 === 1 ? white : red) : tm, x + Math.sin(i * 3) * 0.05, 0.12 + i * 0.22, z + Math.cos(i * 5) * 0.05);
  const bark = mat({ color: 0x6b5138 }), leaf = mat({ color: 0x55863e, roughness: 1, flatShading: true }), leaf2 = mat({ color: 0x6b9a48, roughness: 1, flatShading: true }); put(scene, new THREE.CylinderGeometry(0.14, 0.24, 3.4, 8), bark, -4.6, 1.7, -7); for (let i = 0; i < 16; i++) { const g = new THREE.IcosahedronGeometry(0.75 + Math.random() * 0.55, 1); put(scene, g, i % 2 ? leaf : leaf2, -4.6 + (Math.random() - 0.5) * 4.4, 3.8 + Math.random() * 1.6, -7 + (Math.random() - 0.5) * 2); }
  put(scene, new THREE.CylinderGeometry(0.29, 0.29, 0.88, 20), mat({ color: 0x1f6fb2, roughness: 0.5, metalness: 0.3 }), -1.95, 0.44, -2.4); put(scene, new THREE.CylinderGeometry(0.29, 0.29, 0.88, 20), mat({ color: 0xc0532f, roughness: 0.6, metalness: 0.3 }), -2.6, 0.44, -2.1);
}
