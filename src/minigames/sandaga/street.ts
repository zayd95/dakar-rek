import * as THREE from 'three';
import { Kit, facadeMaterial, rng, tileTexture, tree } from '../../game/campCourt';
import { mat, paint, put } from '../stage';

/** The street in front of the stall: the shops across it with their painted signs, cloth hung out, parasols, the Plateau's buildings in the dust. */
const SIGNS: [string, string, string][] = [['TISSUS CHEZ NABOU', '#1b5fa8', '#ffd84a'], ['COUTURE BAYE ZÉ', '#c93226', '#fff3d6'], ['QUINCAILLERIE DU COIN', '#f2b41f', '#20160f'], ['COIFFURE TERANGA', '#15803d', '#fff3d6'], ['CAFÉ TOUBA ICI', '#7a3f22', '#ffd84a']];
const WAX: ((g: CanvasRenderingContext2D) => void)[] = [
  g => { g.fillStyle = '#1c3f7a'; g.fillRect(0, 0, 64, 128); for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) for (const [r, c] of [[8, '#f4b61f'], [5, '#c93226'], [2, '#fff']] as const) { g.fillStyle = c; g.beginPath(); g.arc(8 + x * 16 + (y % 2) * 8, 8 + y * 16, r, 0, 7); g.fill(); } },
  g => { g.fillStyle = '#e2622b'; g.fillRect(0, 0, 64, 128); g.lineWidth = 5; for (let k = 0; k < 10; k++) { g.strokeStyle = ['#20160f', '#f7e3b4', '#15803d'][k % 3]; g.beginPath(); for (let x = -8; x <= 72; x += 16) g.lineTo(x, k * 14 + ((x / 16) % 2 ? 9 : 0)); g.stroke(); } },
  g => { g.fillStyle = '#f7e3b4'; g.fillRect(0, 0, 64, 128); for (let y = 0; y < 6; y++) for (let x = 0; x < 3; x++) { g.fillStyle = ['#c2417f', '#6b2a83', '#1f8a5e'][(x + y) % 3]; for (let a = 0; a < 6; a++) { g.beginPath(); g.ellipse(11 + x * 21 + Math.cos(a * 1.05) * 6, 11 + y * 21 + Math.sin(a * 1.05) * 6, 5, 3, a * 1.05, 0, 7); g.fill(); } } },
  g => { g.fillStyle = '#0f6e6e'; g.fillRect(0, 0, 64, 128); for (let y = 0; y < 128; y += 16) { g.fillStyle = y % 32 ? '#f4b61f' : '#fff3d6'; for (let x = 0; x < 64; x += 16) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + 8, y + 12); g.lineTo(x + 16, y); g.fill(); } } },
];
/** `night`: the shops are lit from inside, bulbs hang under the parasols, the street lamps are on. */
export function buildStreet(scene: THREE.Object3D, low: boolean, night = false) {
  const k = new Kit(), r = rng(77), dim = night ? 0x6e688c : 0xffffff, kill: (() => void)[] = [], F = facadeMaterial(low); if (night) (F.mat as THREE.MeshLambertMaterial).color.set(0x5a5478); kill.push(() => F.dispose());
  // the ground: tired asphalt that sand is eating, the kerb, our own pavement
  const ground = paint(1024, 512, (g, w, h) => { g.fillStyle = '#8d8578'; g.fillRect(0, 0, w, h); const q = rng(5); for (let i = 0; i < 5200; i++) { g.fillStyle = q() < 0.5 ? 'rgba(255,240,210,.09)' : 'rgba(30,22,14,.08)'; g.fillRect(q() * w, q() * h, 2.500, 2); } for (let i = 0; i < 46; i++) { const y = q() < 0.6 ? (q() < 0.5 ? q() * 80 : h - q() * 90) : q() * h, gr = g.createRadialGradient(0, 0, 0, 0, 0, 60 + q() * 90); gr.addColorStop(0, 'rgba(222,190,138,.75)'); gr.addColorStop(1, 'rgba(222,190,138,0)'); g.save(); g.translate(q() * w, y); g.scale(1.8, 0.5); g.fillStyle = gr; g.fillRect(-160, -160, 320, 320); g.restore(); } });
  put(scene, new THREE.PlaneGeometry(40, 9).rotateX(-Math.PI / 2), mat({ map: ground, roughness: 0.95, color: dim }), 0, 0, -6.2, false);
  put(scene, new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), mat({ color: night ? 0x4a4048 : 0xc9ad80, roughness: 1 }), 0, -0.02, -6, false);
  // across the street
  const X = [-13.4, -8.2, -3.1, 2.2, 7.4, 12.8], H = [8.6, 12, 7.4, 13.5, 9.4, 11], C = [0xf0e2c4, 0xe9c9a0, 0xf4efe2, 0xd9b48e, 0xe6d6c8, 0xbfd6cf];
  X.forEach((x, i) => {
    const z = -14.2 + (i % 2) * 0.35, w = 5.1; k.box('facade', w, H[i], 6, x, 3.1, z, C[i], 0, 3); k.box('flat', w, 3.1, 6, x, 0, z, C[(i + 2) % 6]); k.box('flat', w + 0.3, 0.16, 7.2, x, 3.05, z + 0.4, 0xe8dcc4);
    for (const s of [-1.25, 1.25]) { k.box('flat', 1.9, 2.3, 0.06, x + s, 0.1, z + 3.01, 0x4a372a); for (let q = 0; q < 3; q++) for (let b = 0; b < 6; b++) { const hh = 0.24 + r() * 0.26; k.box('flat', 0.22, hh, 0.05, x + s - 0.75 + b * 0.3, 0.55 + q * 0.6, z + 3.05, [0xc93226, 0xf4b61f, 0x1b7fb8, 0xf7efdc, 0x1f8a5e, 0xe8742c, 0x8a4a8a][Math.floor(r() * 7)]); if (!b) k.box('flat', 1.8, 0.05, 0.12, x + s, 0.5 + q * 0.6, z + 3.05, 0x9a7a55); } k.box('tin', 1.9, 0.5, 0.1, x + s, 2.35, z + 3.05, 0x6f8a94); }
    k.quad('flat', [x - 2.5, 2.55, z + 3.1], [x + 2.5, 2.55, z + 3.1], [x + 2.5, 1.95, z + 4.6], [x - 2.5, 1.95, z + 4.6], [0xc0532f, 0x2f6fb3, 0x1f8a5e, 0xe2a427][i % 4]); k.quad('flat', [x - 2.5, 1.95, z + 4.6], [x + 2.5, 1.95, z + 4.6], [x + 2.5, 2.55, z + 3.1], [x - 2.5, 2.55, z + 3.1], 0x7a6a58);
    for (let b = 0; b < 2; b++) k.box('flat', 0.7, 0.5, 0.35, x - 1.6 + b * 3, 6.4 + r() * 2, z + 3.15, 0xd8d4cc);
  });
  for (let i = 0; i < 9; i++) k.box('facade', 6 + r() * 5, 13 + r() * 15, 6, -34 + i * 8.5, 0, -27 - r() * 14, [0xe8d6b4, 0xd8c2a4, 0xcfc4b8, 0xe0b890][i % 4], 0, 3.2);
  for (const [x, z] of [[-11.6, -9.8], [11.8, -9.9]]) tree(k, x, z, 'neem', r);
  // the other stalls: parasols, tables, heaps
  const dome = (x: number, y: number, z: number, R: number, c: number, c2: number) => { for (let i = 0; i < 8; i++) { const a = i * 0.7854, b = a + 0.7854; k.quad('flat', [x + Math.sin(b) * R, y - 0.42, z + Math.cos(b) * R], [x, y, z], [x, y, z], [x + Math.sin(a) * R, y - 0.42, z + Math.cos(a) * R], i % 2 ? c : c2); k.quad('flat', [x + Math.sin(a) * R, y - 0.42, z + Math.cos(a) * R], [x, y - 0.03, z], [x, y - 0.03, z], [x + Math.sin(b) * R, y - 0.42, z + Math.cos(b) * R], 0x9a7a58); } k.cyl('flat', 0.03, 0.03, y, x, 0, z, 0x8c6f4e, 5); };
  for (const [x, z, c, d] of [[-4.6, -8.9, 0xd9322b, 0xf7efdc], [-1.5, -9.4, 0x2f6fb3, 0xf4c20d], [1.9, -9.1, 0x1f8a5e, 0xf7efdc], [5.4, -9.3, 0xe8742c, 0xfff3d6], [-9.2, -9.1, 0xf4c20d, 0xc93226]] as const) { dome(x, 2.35, z, 1.35, c, d); k.box('flat', 1.8, 0.75, 0.9, x, 0, z + 0.3, 0x8a6040); for (let i = 0; i < 5; i++) k.blob('flat', 0.17, 0.13, 0.17, x - 0.7 + i * 0.35, 0.82, z + 0.35, [0xd8261c, 0xf3a81c, 0x86b52c, 0x8d2f55, 0xe2a427][(i + ((x * 3) | 0) + 9) % 5]); }
  // the wires overhead
  for (let i = 0; i < 4; i++) for (let s = 0; s < 8; s++) { const f = (u: number) => [-20 + u * 40, 5.6 + i * 0.13 - Math.sin(u * 3.14) * (0.9 + i * 0.1), -10.2 + i * 0.06]; k.tube('flat', f(s / 8), f((s + 1) / 8), 0.012, 0x2b2622, 3); }
  const flat = new THREE.MeshLambertMaterial({ vertexColors: true, color: night ? 0x8a80a0 : 0xffffff }), tin = new THREE.MeshLambertMaterial({ vertexColors: true, color: dim, map: tileTexture('tin') });
  for (const [n, m] of [['flat', flat], ['facade', F.mat], ['tin', tin]] as const) { const g = k.build(n); if (g) { const o = put(scene, g, m, 0, 0, 0, !low); if (n === 'facade') o.userData.shared = true, kill.push(() => g.dispose()); } }
  if (night) {
    // light one can see: warm rooms behind the goods, a tube over each sign, pools on the asphalt, bulbs, two lamp posts
    const lamp = (w: number, h: number, c0: string, c1: string) => paint(w, h, (g, W, H) => { const q = g.createRadialGradient(W / 2, H / 2, 1, W / 2, H / 2, W / 2); q.addColorStop(0, c0); q.addColorStop(1, c1); g.fillStyle = q; g.fillRect(0, 0, W, H); });
    const room = new THREE.MeshBasicMaterial({ map: paint(128, 128, (g, w, h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#ffe3a6'); q.addColorStop(0.5, '#f0a04a'); q.addColorStop(1, '#7a3a18'); g.fillStyle = q; g.fillRect(0, 0, w, h); const z = rng(9); for (let y = 0; y < 4; y++) for (let x = 0; x < 9; x++) { g.fillStyle = ['#8e2418', '#caa02a', '#1b4f78', '#e8dcc0', '#1f6a48', '#5c2a5e'][Math.floor(z() * 6)]; const hh = 10 + z() * 12; g.fillRect(4 + x * 14, 36 + y * 26 - hh, 10, hh); } g.fillStyle = 'rgba(40,16,6,.55)'; for (let y = 0; y < 4; y++) g.fillRect(0, 36 + y * 26, w, 3); }) });
    const pool = new THREE.MeshBasicMaterial({ map: lamp(128, 128, 'rgba(255,176,92,.5)', 'rgba(255,150,70,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), tube = new THREE.MeshBasicMaterial({ color: 0xe8f6ff }), halo = new THREE.SpriteMaterial({ map: lamp(64, 64, 'rgba(255,220,160,.95)', 'rgba(255,170,80,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    X.forEach((x, i) => { const z = -14.2 + (i % 2) * 0.35; for (const s of [-1.25, 1.25]) put(scene, new THREE.PlaneGeometry(1.86, 2.2), room, x + s, 1.2, z + 3.1, false); put(scene, new THREE.BoxGeometry(1.5, 0.05, 0.05), tube, x, 3.48, z + 4.12, false); const f = put(scene, new THREE.PlaneGeometry(5.4, 4.6).rotateX(-Math.PI / 2), pool, x, 0.02, z + 5.4, false); f.renderOrder = 1; });
    for (const [x, z] of [[-4.6, -8.9], [-1.5, -9.4], [1.9, -9.1], [5.4, -9.3], [-9.2, -9.1]]) { const s = new THREE.Sprite(halo); s.position.set(x, 1.82, z); s.scale.setScalar(0.9); scene.add(s); }
    for (const x of [-6.6, 7.2]) { put(scene, new THREE.CylinderGeometry(0.05, 0.07, 5.2, 8), new THREE.MeshLambertMaterial({ color: 0x5a5650 }), x, 2.6, -10.4, false); const s = new THREE.Sprite(halo); s.position.set(x + 0.5, 5.1, -10.1); s.scale.setScalar(2.6); scene.add(s); put(scene, new THREE.PlaneGeometry(7, 6).rotateX(-Math.PI / 2), pool, x, 0.025, -9.2, false).renderOrder = 1; }
  }
  // signs, and cloth hung in front of two shops
  SIGNS.forEach(([t, bg, fg], i) => { const s = paint(512, 88, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = fg; g.lineWidth = 5; g.strokeRect(6, 6, w - 12, h - 12); g.fillStyle = fg; g.font = "400 48px 'CT Anton', Impact, sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, w / 2, h / 2 + 3, w - 40); }); put(scene, new THREE.PlaneGeometry(4.5, 0.77), (night ? new THREE.MeshBasicMaterial({ map: s, color: 0xd8cfc0 }) : new THREE.MeshLambertMaterial({ map: s })), X[i], 2.98, -14.2 + (i % 2) * 0.35 + 4.03 + 0.05, false); });
  const cloths = WAX.map(d => new THREE.MeshLambertMaterial({ map: paint(64, 128, d), side: THREE.DoubleSide })), hung: THREE.Mesh[] = [];
  for (let i = 0; i < (low ? 8 : 14); i++) { const o = put(scene, new THREE.PlaneGeometry(0.66, 1.25, 4, 3).translate(0, -0.62, 0), cloths[i % 4], (i < 7 ? -10.3 : 0.2) + (i % 7) * 0.72, 1.98, -9.62 + (i % 2) * 0.05); hung.push(o); }
  return { update(t: number) { hung.forEach((o, i) => { o.rotation.x = Math.sin(t * 1.3 + i * 0.7) * 0.07; }); }, dispose() { for (const f of kill) f(); } };
}
