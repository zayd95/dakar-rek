import * as THREE from 'three';
import './peche.css';
import type { StageEnv, StageGame } from '../types';
import type { ShowLook } from '../showLight';
import { Bits, Set3, clamp01, ease, lerp, mat, paint, put } from '../stage';
import { Folk } from '../folk';
import { Sea } from './sea';

/**
 * Le grand filet (Soumbédioune): the net comes up over the painted gunwale by hand. Keep a finger down and the crew hauls; every metre brings what swam in it.
 * The rope has a limit: hauling tightens it, a big swell tightens it at once (seen coming from the horizon: let go and let it pass), and past the red the mesh
 * tears and fish go back to the sea. Hauling with the rope well tight, without the red, goes faster: that is the whole game.
 */
const LOOK: ShowLook = { sun: [-0.42, 0.13, -0.9], sunColor: 0xffc48a, sunPower: 3.1, sky: 0xd6ccff, ground: 0x7a8f96, fill: 1.75, zenith: 0x3a63b4, horizon: 0xffa964, haze: 0xffc888, glow: 0xff9a48, fog: [40, 220], exposure: 1.06, rim: 0xffb36b, rimPower: 1.1 };
const KEY = new THREE.Vector3(0.62, 0.6, 0.5).normalize();
const LEN = 11, HALF = 1.12, H = 1.0, KEEL = -0.32, NET = 46, TIME = 62, RED = 0.86, GOOD = 0.52;
const half = (t: number) => (0.13 + Math.sin(t * Math.PI) * 0.94) * HALF, rise = (t: number) => Math.pow(Math.abs(t - 0.5) * 2, 3) * 0.95;
type Kind = 'yaboy' | 'sompat' | 'thiof';
const FISH: Record<Kind, { kg: number; len: number; back: number; belly: number; name: string }> = {
  yaboy: { kg: 1, len: 0.3, back: 0x3f6f8f, belly: 0xe9f2f2, name: 'Yaboy' }, sompat: { kg: 3, len: 0.42, back: 0xb98a3e, belly: 0xf6e6b8, name: 'Sompat' }, thiof: { kg: 12, len: 0.8, back: 0x7a4a36, belly: 0xe7c7a4, name: 'Thiof' } };

/** A hull skin between two heights (0 the keel, 1 the gunwale), painted: u runs bow to stern. */
function skin(lo: number, hi: number, inset: number, out: boolean, seg = 28): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], R = 4;
  for (const s of [-1, 1]) { const base = pos.length / 3;
    for (let i = 0; i <= seg; i++) for (let j = 0; j <= R; j++) { const t = i / seg, f = lerp(lo, hi, j / R); pos.push(s * Math.max(0.02, half(t) * (0.36 + 0.64 * Math.pow(f, 0.62)) - inset), KEEL + rise(t) + f * H, (t - 0.5) * LEN); uv.push(s > 0 ? 1 - t : t, j / R); }
    for (let i = 0; i < seg; i++) for (let j = 0; j < R; j++) { const a = base + i * (R + 1) + j, b = a + 1, c = a + R + 1, d = c + 1; if ((s > 0) === out) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** The side of a Soumbédioune pirogue: bands, teeth, lozenges, a name, an eye at the bow. All of it invented. */
const hullPaint = () => paint(2048, 256, (g, w, h) => {
  g.fillStyle = '#f7efdc'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#c93226'; g.fillRect(0, 0, w, 40); g.fillStyle = '#f4b61f'; g.fillRect(0, 40, w, 14); g.fillStyle = '#1b5fa8'; g.fillRect(0, 186, w, 70); g.fillStyle = '#15803d'; g.fillRect(0, 172, w, 14);
  for (let x = 0; x < w; x += 44) { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x, 40); g.lineTo(x + 22, 6); g.lineTo(x + 44, 40); g.fill(); g.fillStyle = '#f4b61f'; g.beginPath(); g.moveTo(x, 186); g.lineTo(x + 22, 216); g.lineTo(x + 44, 186); g.fill(); }
  const loz = (x: number, c: string, c2: string) => { g.fillStyle = c; g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 46, 113); g.lineTo(x, 162); g.lineTo(x - 46, 113); g.fill(); g.fillStyle = c2; g.beginPath(); g.moveTo(x, 86); g.lineTo(x + 25, 113); g.lineTo(x, 140); g.lineTo(x - 25, 113); g.fill(); };
  for (let i = 0; i < 6; i++) { loz(330 + i * 92, ['#c93226', '#1b5fa8', '#15803d'][i % 3], '#f4b61f'); loz(1420 + i * 92, ['#1b5fa8', '#15803d', '#c93226'][i % 3], '#f7efdc'); }
  g.font = "400 108px 'CT Anton', Impact, sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 12; g.strokeStyle = '#f4b61f'; g.strokeText('YAAY FATOU', 1110, 116); g.fillStyle = '#14213d'; g.fillText('YAAY FATOU', 1110, 116);
  g.fillStyle = '#fff'; g.beginPath(); g.ellipse(170, 108, 62, 36, 0, 0, 7); g.fill(); g.lineWidth = 9; g.strokeStyle = '#14213d'; g.stroke(); g.fillStyle = '#14213d'; g.beginPath(); g.arc(162, 108, 20, 0, 7); g.fill();
  g.globalAlpha = 0.1; g.fillStyle = '#3a2412'; for (let i = 0; i < 260; i++) g.fillRect(Math.random() * w, Math.random() * h, 10 + Math.random() * 60, 1.500); g.globalAlpha = 1;
});
const plankPaint = () => paint(1024, 256, (g, w, h) => { g.fillStyle = '#4f93b8'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 43) { g.fillStyle = 'rgba(12,30,46,.45)'; g.fillRect(0, y, w, 4); } for (let i = 0; i < 420; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(70,45,25,.12)'; g.fillRect(Math.random() * w, Math.random() * h, 8 + Math.random() * 70, 2); } });
const mesh = () => paint(128, 128, (g, w, h) => { g.clearRect(0, 0, w, h); g.lineWidth = 7; g.strokeStyle = '#7fd0b4'; for (const d of [-1, 1]) for (let i = -1; i < 3; i++) { g.beginPath(); g.moveTo(i * 64, d > 0 ? 0 : h); g.lineTo(i * 64 + 128, d > 0 ? h : 0); g.stroke(); } g.fillStyle = '#c9f2df'; for (const [x, y] of [[0, 0], [64, 64], [128, 0], [0, 128], [128, 128], [0, 64], [64, 0], [128, 64], [64, 128]]) { g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); } });
/** One fish, 1 m long, nose at −x; its back and its belly in vertex colours. */
function fishGeo(back: number, belly: number, deep: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(0.5, 12, 8), p = g.attributes.position as THREE.BufferAttribute, c = new Float32Array(p.count * 3), a = new THREE.Color(back), b = new THREE.Color(belly), k = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), taper = 1 - Math.pow(Math.max(0, x + 0.1) / 0.62, 2) * 0.86, y = p.getY(i) * deep * taper; k.copy(b).lerp(a, ease((p.getY(i) + 0.12) / 0.34)); if (x < -0.3 && Math.abs(p.getY(i)) < 0.16 && Math.abs(p.getZ(i)) > 0.2) k.set(0x111111); c.set([k.r, k.g, k.b], i * 3); p.setXYZ(i, x * 0.86, y, p.getZ(i) * deep * 0.5 * taper); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const tail = new THREE.BufferGeometry(); tail.setAttribute('position', new THREE.Float32BufferAttribute([0.34, 0, 0, 0.58, 0.2, 0, 0.5, 0, 0, 0.34, 0, 0, 0.5, 0, 0, 0.58, -0.2, 0], 3)); tail.setAttribute('color', new THREE.Float32BufferAttribute(Array(6).fill([a.r, a.g, a.b]).flat(), 3)); tail.computeVertexNormals();
  const n = g.toNonIndexed(), P = [n, tail], out = new THREE.BufferGeometry(); for (const at of ['position', 'color'] as const) { const A = P.flatMap(q => Array.from(q.attributes[at].array)); out.setAttribute(at, new THREE.Float32BufferAttribute(A, 3)); } n.computeVertexNormals(); g.dispose(); out.setAttribute('normal', new THREE.Float32BufferAttribute(P.flatMap(q => Array.from(q.attributes.normal.array)), 3)); return out;
}
interface Caught { kind: Kind; at: number; z: number; state: 0 | 1 | 2; t: number; i: number; from: THREE.Vector3; to: THREE.Vector3; rot: number }

export function peche(env: StageEnv): StageGame {
  const low = env.quality === 'low', S = new Set3(LOOK, env.quality, 5.5, [0, 0, 0]);
  S.sun.position.copy(KEY).multiplyScalar(30);
  const sea = new Sea(LOOK, new THREE.Vector3(...LOOK.sun), low, { half: HALF, len: LEN }); S.scene.add(sea.mesh);
  const boat = new THREE.Group(); S.scene.add(boat);
  // ---- the pirogue
  const wood = mat({ color: 0x9a6b40 }), dark = mat({ color: 0x5d3d24 });
  put(boat, skin(0, 1, 0, true), mat({ map: hullPaint(), roughness: 0.55 })); put(boat, skin(0, 1, 0.055, false), mat({ map: plankPaint(), roughness: 0.8 }));
  for (const s of [-1, 1]) { const pts = Array.from({ length: 29 }, (_, i) => { const t = i / 28; return new THREE.Vector3(s * (half(t) - 0.02), KEEL + rise(t) + H + 0.015, (t - 0.5) * LEN); }); put(boat, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.055, 6), mat({ color: 0xf4b61f, roughness: 0.5 })); }
  for (let i = 1; i < 11; i++) { const t = i / 11; put(boat, new THREE.BoxGeometry(half(t) * 0.96, 0.05, 0.07), dark, 0, KEEL + rise(t) + 0.12, (t - 0.5) * LEN); }
  put(boat, new THREE.BoxGeometry(1.15, 0.05, LEN * 0.62), wood, 0, 0.02, 0);
  for (const t of [0.16, 0.34, 0.7, 0.86]) put(boat, new THREE.BoxGeometry(half(t) * 1.66, 0.06, 0.3), wood, 0, KEEL + rise(t) + 0.66, (t - 0.5) * LEN);
  // the bow: a tall painted prow with its pennant; aft: crates, a jerrycan, the coiled rope
  put(boat, new THREE.CylinderGeometry(0.05, 0.1, 1.5, 6).rotateX(0.5), mat({ color: 0xc93226 }), 0, KEEL + 0.95 + H + 0.25, -LEN / 2 - 0.25);
  const flag = put(boat, new THREE.PlaneGeometry(0.8, 0.46, 8, 1).translate(0.4, 0, 0), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, map: paint(96, 56, g => { ['#0a8a43', '#fbd116', '#d7202c'].forEach((c, i) => { g.fillStyle = c; g.fillRect(i * 32, 0, 32, 56); }); g.fillStyle = '#0a8a43'; g.font = '30px serif'; g.textAlign = 'center'; g.fillText('★', 48, 39); }) }), 0, 2.45, -LEN / 2 - 0.6);
  const crate = (x: number, z: number, c: number, y = 0.05) => { const m = mat({ color: c }); for (const [w, h, d, X, Y, Z] of [[0.62, 0.05, 0.44, 0, 0, 0], [0.62, 0.3, 0.03, 0, 0.15, 0.21], [0.62, 0.3, 0.03, 0, 0.15, -0.21], [0.03, 0.3, 0.44, 0.3, 0.15, 0], [0.03, 0.3, 0.44, -0.3, 0.15, 0]] as const) put(boat, new THREE.BoxGeometry(w, h, d), m, x + X, y + Y, z + Z); };
  crate(-0.42, 2.7, 0x1f6fb2); crate(0.3, 2.75, 0xd9432b); crate(-0.1, 3.25, 0x1a8a4a);
  put(boat, new THREE.TorusGeometry(0.24, 0.045, 6, 18).rotateX(Math.PI / 2), mat({ color: 0xd8b26a }), 0.38, 0.1, 1.95); put(boat, new THREE.TorusGeometry(0.19, 0.045, 6, 18).rotateX(Math.PI / 2), mat({ color: 0xc79f58 }), 0.38, 0.18, 1.95);
  // ---- far off: the Madeleine islands, the Corniche's first lights, two other pirogues
  const isle = mat({ color: 0x6a5668 }); for (const [x, z, r, h] of [[-34, -120, 17, 7], [-16, -124, 9, 4], [-52, -118, 7, 3]]) { const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) p.setY(i, Math.max(0, p.getY(i)) * (0.75 + 0.25 * Math.sin(p.getX(i) * 9))); g.scale(r, h, r * 0.6).computeVertexNormals(); put(S.scene, g, isle, x, -0.4, z, false); }
  const far: THREE.Group[] = []; for (const [x, z, y] of [[-15, -24, 1.25], [9, -46, -0.9]]) { const g = new THREE.Group(); put(g, skin(0, 1, 0, true, 12), mat({ map: hullPaint(), side: THREE.DoubleSide })); for (let i = 0; i < 3; i++) put(g, new THREE.CapsuleGeometry(0.2, 0.7, 3, 6), mat({ color: [0x27407a, 0xf4c20d, 0x1f7a44][i] }), 0, 0.95, -1.6 + i * 1.5); g.position.set(x, 0, z); g.rotation.y = y; S.scene.add(g); far.push(g); }
  const gulls = Array.from({ length: low ? 3 : 7 }, (_, i) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.1, -0.7, 0, 0, 0, 0, 0.14, 0, 0, -0.1, 0, 0, 0.14, 0.7, 0, 0], 3)); g.computeVertexNormals(); const m = put(S.scene, g, new THREE.MeshBasicMaterial({ color: 0xfff4e0, side: THREE.DoubleSide }), 0, 0, 0, false); m.userData.k = i; return m; });

  // ---- the crew: at the gunwale, facing the net
  const G0 = HALF * 1.0, NZ = -0.35;
  const looks = [{ skin: 0x4e2e1c, style: 'tee' as const, top: 0xf4b61f, bottom: 0x2b4a3a, hat: 'kufi' as const, hatColor: 0xc93226, muscular: 0.8, shoes: 0x1c1c1f }, { skin: 0x3b2216, style: 'tee' as const, top: 0x1b7fb8, pattern: 'rayure' as const, accent: 0xffffff, bottom: 0x2b2f3a, hat: null, muscular: 0.6, shoes: 0x1c1c1f }, { skin: 0x5b3420, style: 'tee' as const, top: 0xe2622b, bottom: 0x3d4a5c, hat: 'kufi' as const, hatColor: 0x14213d, beard: 0xd8d4cc, heavy: 0.4, shoes: 0x1c1c1f }];
  const crew = looks.map((l, i) => new Folk(boat, l, 0.24 + (i === 1 ? 0.05 : 0), 0.05, NZ + 0.95 - i * 1.15, Math.PI / 2 + (i - 1) * 0.12));
  const grips = crew.map(() => ({ L: new THREE.Vector3(), R: new THREE.Vector3() })); crew.forEach((c, i) => { c.hands.L = grips[i].L; c.hands.R = grips[i].R; });
  // ---- the net: a sheet over the gunwale, down to the water and under; its floats out on the sea, a ring that closes
  const NU = 14, NV = 16, netG = new THREE.PlaneGeometry(1, 1, NU, NV), netT = mesh(); netT.wrapS = netT.wrapT = THREE.RepeatWrapping; netT.repeat.set(13, 9);
  const netM = put(boat, netG, new THREE.MeshStandardMaterial({ map: netT, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.9 }), 0, 0, 0); netM.frustumCulled = false;
  const heap = put(boat, new THREE.SphereGeometry(1, 14, 7, 0, 6.283, 0, 1.57), new THREE.MeshStandardMaterial({ map: netT, alphaTest: 0.3, side: THREE.DoubleSide, color: 0xbfe6d6 }), -0.42, 0.04, NZ - 0.2);
  const corks = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 8, 6).scale(1.35, 0.9, 0.9), mat({ color: 0xff7a1f, roughness: 0.6 }), 34); corks.frustumCulled = false; S.scene.add(corks);
  const ropeN = 80, ropeG = new THREE.BufferGeometry(); ropeG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ropeN * 3), 3)); const rope = new THREE.Line(ropeG, new THREE.LineBasicMaterial({ color: 0xf0dca6 })); rope.frustumCulled = false; S.scene.add(rope);
  // ---- what is in it
  const kinds = Object.keys(FISH) as Kind[], inst = Object.fromEntries(kinds.map(k => { const m = new THREE.InstancedMesh(fishGeo(FISH[k].back, FISH[k].belly, k === 'yaboy' ? 0.3 : 0.42), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.25, side: THREE.DoubleSide }), k === 'yaboy' ? 130 : 26); m.frustumCulled = false; m.castShadow = !low; boat.add(m); return [k, m]; })) as unknown as Record<Kind, THREE.InstancedMesh>;
  const count: Record<Kind, number> = { yaboy: 0, sompat: 0, thiof: 0 }, fish: Caught[] = []; let total = 0;
  for (let m = 3; m < NET - 1; m += 0.5) { const school = Math.max(0, Math.sin(m * 0.62 + env.rnd()) * 1.5 + env.rnd() * 1.3), add = (kind: Kind) => { if (count[kind] >= inst[kind].count) return; fish.push({ kind, at: m + env.rnd() * 0.5, z: (env.rnd() - 0.5) * 2.7, state: 0, t: 0, i: count[kind]++, from: new THREE.Vector3(), to: new THREE.Vector3(), rot: env.rnd() * 6.28 }); total += FISH[kind].kg; }; for (let i = 0; i < Math.round(school); i++) add('yaboy'); if (env.rnd() < 0.16) add('sompat'); }
  for (const m of [15, 29, 41]) { fish.push({ kind: 'thiof', at: m + env.rnd() * 3, z: (env.rnd() - 0.5) * 1.6, state: 0, t: 0, i: count.thiof++, from: new THREE.Vector3(), to: new THREE.Vector3(), rot: 0 }); total += 12; }
  const drops = new Bits(S.scene, 220, 0xf2fbff, 0.075, 8), shine = new Bits(S.scene, 60, 0xffe7a8, 0.11, 2);

  // ---- the screen
  const ui = env.ui; ui.insertAdjacentHTML('beforeend', `<div class="mg-hud"><div><b data-kg>0</b><small>kg</small></div><div data-clock><b data-t>${TIME}</b><small>secondes</small></div><div><b data-left>${NET}</b><small>mètres de filet</small></div></div><div class="pe-rope" aria-hidden="true"><i class="pe-good"></i><i class="pe-red"></i><i class="pe-fill" data-fill></i></div><div class="mg-say" data-say></div><div class="pe-pad" data-pad><span data-hint>Appuie et tiens</span></div>`);
  const q = <T extends HTMLElement>(s: string) => ui.querySelector<T>(s)!, eKg = q('[data-kg]'), eT = q('[data-t]'), eL = q('[data-left]'), eFill = q('[data-fill]'), eSay = q('[data-say]'), pad = q('[data-pad]'), hint = q('[data-hint]'), clock = q('[data-clock]'), gauge = q('.pe-rope');
  let say = '', sayT = 0; const tell = (s: string, t = 1.6) => { say = s; sayT = t; eSay.textContent = ''; void eSay.offsetWidth; eSay.textContent = s; };
  const pops: { el: HTMLElement; t: number }[] = [], P = new THREE.Vector3(); let W = 844, Hh = 390;
  const pop = (s: string, at: THREE.Vector3) => { P.copy(at).project(S.camera); const el = document.createElement('div'); el.className = 'mg-pop'; el.textContent = s; el.style.left = `${(P.x * 0.5 + 0.5) * W}px`; el.style.top = `${(0.5 - P.y * 0.5) * Hh}px`; ui.appendChild(el); pops.push({ el, t: 0.9 }); };
  let hold = false; const down = (e: Event) => { e.preventDefault(); hold = true; env.sfx.wake(); }, up = () => { hold = false; };
  pad.addEventListener('pointerdown', down); addEventListener('pointerup', up); addEventListener('pointercancel', up); addEventListener('blur', up);
  const key = (e: KeyboardEvent) => { if (e.code === 'Space') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) hold = e.type === 'keydown'; } }; addEventListener('keydown', key, true); addEventListener('keyup', key, true);

  // ---- the game
  let on = false, over = false, t = 0, pulled = 2, tension = 0, kg = 0, tears = 0, lost = 0, stun = 0, next = 5.5, speed = 0, big: Kind[] = [], phase = 0, waves = 0, tick = 0, best = 0, good = 0, near = false;
  const swell = () => Math.exp(-(sea.swellAt * sea.swellAt) / 14) * Math.min(1, sea.swellH / 1.05);
  const tear = () => {
    tears++; stun = 1.15; tension = 0.2; S.shake(0.09); env.sfx.cue('peche.net.snap', { k: 1 }, () => { env.sfx.hiss(1800, 0.7, 0.35, 0.6); env.sfx.bad(); }); tell('Le filet a craqué !'); navigator.vibrate?.(60);
    let n = 0; for (const f of fish) if (f.state === 0 && f.at > pulled - 1.4 && f.at < pulled + 5 && n < 7) { f.state = 2; f.t = -1; lost += FISH[f.kind].kg; n++; }
    const v = new THREE.Vector3(G0 + 0.2, 0, NZ); boat.localToWorld(v); drops.burst(v.x, sea.height(v.x, v.z), v.z, 60, 4, 2.4); env.sfx.cue('peche.net.splash', { k: 1 }, () => { env.sfx.splash(); });
  };
  const finish = () => {
    if (over) return; over = true; hold = false;
    const thiof = big.filter(k => k === 'thiof').length;
    env.end({ score: clamp01(kg / (total * 0.9)), points: kg, line: kg >= total * 0.8 ? 'La plage entière est venue porter les caisses.' : kg >= total * 0.55 ? 'Belle sortie : les mareyeuses t’attendent déjà.' : kg >= total * 0.3 ? 'De quoi faire un bon ceebu jën, pas plus.' : 'La mer a gagné aujourd’hui. Demain, lâche plus tôt.',
      rows: [['Filet remonté', `${Math.min(NET, Math.round(pulled))} m sur ${NET}`], ['Thiofs', `${thiof}`], ['Déchirures', `${tears}`]] });
  };
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), SC = new THREE.Vector3(), N = new THREE.Vector3();
  /** A point of the net's sheet in the boat's frame: v 0 inside on the heap, ~0.25 over the gunwale, 1 deep under. */
  const sheet = (z: number, v: number, out: THREE.Vector3) => {
    const top = KEEL + H + 0.09, k = v < 0.26 ? v / 0.26 : 1, d = Math.max(0, v - 0.26) / 0.74, sag = Math.sin(z * 2.1 + phase) * 0.03;
    if (v < 0.26) return out.set(lerp(-0.12, G0 + 0.03, ease(k)), lerp(0.3, top, Math.sin(k * 1.57)) + sag + (1 - k) * 0.05, NZ + z * lerp(0.6, 0.92, k));
    return out.set(G0 + 0.05 + d * (0.42 + tension * 0.25) + Math.sin(d * 7 - phase * 1.4 + z * 3) * 0.035 * (1 - tension * 0.7), top - d * 2.3, NZ + z * lerp(0.92, 1.12, d));
  };
  const drawNet = () => {
    const p = netG.attributes.position as THREE.BufferAttribute; for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { sheet((i / NU - 0.5) * 3.1, j / NV, N); p.setXYZ(j * (NU + 1) + i, N.x, N.y, N.z); }
    p.needsUpdate = true; netG.computeVertexNormals(); netT.offset.y = pulled * 0.62 % 1;
    const k = clamp01(pulled / NET); heap.scale.set(0.34 + k * 0.32, 0.1 + k * 0.42, 0.7 + k * 0.75);
  };
  const drawFish = (dt: number) => {
    for (const f of fish) {
      const F = FISH[f.kind], m = inst[f.kind]; let s = F.len;
      if (f.state === 0) {                                   // in the net: it rises with it
        const v = 0.26 + (f.at - pulled) / 4.2;
        if (v > 1.05) s = 0; else if (v < 0.2) { f.state = 1; f.t = 0; f.from.copy(sheet(f.z, 0.2, N)); const a = (f.i * 2.399 + (f.kind === 'yaboy' ? 0 : 1)), r = Math.sqrt((f.i % 40) / 40) * 0.36, l = 1 + ((f.i / 40) | 0); f.to.set(f.kind === 'thiof' ? 0.1 - f.i * 0.2 : -0.38 + Math.cos(a) * r, 0.1 + l * 0.05 + (f.kind === 'thiof' ? 0.2 : 0), 1.62 + Math.sin(a) * r * 1.5 + (f.kind === 'thiof' ? -0.2 : 0));
          kg += F.kg; best++; if (on) { env.sfx.tone(620 + (best % 6) * 70, 900, 0.06, 0.12, 'triangle'); if (F.kg > 1) { big.push(f.kind); boat.localToWorld(P.copy(f.from)); pop(`${F.name} +${F.kg}`, V.copy(P)); if (f.kind === 'thiof') { env.sfx.cue('peche.catch.big', { k: 1 }, () => { env.sfx.good(2); }); shine.burst(P.x, P.y + 0.1, P.z, 24, 2, 1.4); tell('Un thiof !'); } } } }
        else { sheet(f.z, clamp01(v), N); const w = Math.sin(t * 17 + f.rot * 9) * 0.5 * (v < 0.72 ? 1 : 0.3); E.set(f.rot, w, 1.2 + w * 0.6); M.compose(V.set(N.x + 0.05, N.y, N.z), Q.setFromEuler(E), SC.setScalar(s)); m.setMatrixAt(f.i, M); continue; }
      }
      if (f.state === 1) { f.t += dt * 1.9; const k = clamp01(f.t); V.lerpVectors(f.from, f.to, ease(k)); V.y += Math.sin(k * Math.PI) * 0.5; V.x += Math.sin(Math.min(1, k * 1.25) * Math.PI) * 0.62; const fl = Math.max(0, 1 - f.t * 0.22) * Math.sin(t * 24 + f.i) * 0.5; E.set(1.45 + fl * 0.4, f.rot + fl, 0.05); M.compose(V, Q.setFromEuler(E), SC.setScalar(s)); }
      else M.makeScale(0, 0, 0);
      m.setMatrixAt(f.i, M);
    }
    for (const k of kinds) inst[k].instanceMatrix.needsUpdate = true;
  };
  const drawFloats = () => {
    const left = clamp01(1 - pulled / NET), R = 1.2 + left * 7.5, a = ropeG.attributes.position as THREE.BufferAttribute, z0 = NZ + boat.position.z;
    const at = (k: number, out: THREE.Vector3) => { const th = -1.57 + k * 3.1416, x = G0 + 0.55 + Math.cos(th) * R * 1.15, z = z0 + Math.sin(th) * (1.5 + left * 4.2); return out.set(x, sea.height(x, z) + 0.03, z); };
    for (let i = 0; i < ropeN; i++) { at(i / (ropeN - 1), V); a.setXYZ(i, V.x, V.y + 0.04, V.z); } a.needsUpdate = true;
    const n = Math.max(3, Math.round(corks.count * (0.16 + 0.84 * left))); for (let i = 0; i < corks.count; i++) { if (i >= n) { M.makeScale(0, 0, 0); } else { at((i + 0.5) / n, V); E.set(0, i, Math.sin(t * 2 + i) * 0.2); M.compose(V, Q.setFromEuler(E), SC.setScalar(1)); } corks.setMatrixAt(i, M); } corks.instanceMatrix.needsUpdate = true;
  };
  let clockT = 0;
  const update = (dt: number) => {
    t += dt; if (on && !over) clockT += dt;
    // the swell: one after another, closer together as the light goes
    if (on && !over) { next -= dt; if (next <= 0 && sea.swellAt < -9) { sea.swellAt = 34; sea.swellH = 1.05 + Math.min(0.45, waves * 0.06); waves++; next = lerp(9.5, 6, clockT / TIME) + env.rnd() * 1.6; near = false; } }
    if (sea.swellAt > -60) sea.swellAt -= dt * 8.2; else if (!on && t > 1) { sea.swellAt = 40; sea.swellH = 0.5; }
    if (on && !near && sea.swellAt < 15 && sea.swellAt > 0) { near = true; env.sfx.cue('peche.wave.coming', { k: 1 }, () => env.sfx.hiss(380, 0.5, 2.6, 0.55, 0, 1.4, 'lowpass')); if (waves < 3 && env.played < 3) tell('La vague arrive : lâche !', 2); }
    if (on && near && waves === 1 && sea.swellAt < -5 && sea.swellAt > -6.2 && !say) tell('Maintenant, tire !', 1.4);
    sea.update(dt);
    const y = sea.height(0, 0), py = (sea.height(0, -3.4) - sea.height(0, 3.4)) / 6.8, ry = (sea.height(1, 0) - sea.height(-1, 0)) / 2; boat.position.y = lerp(boat.position.y, y, 1 - Math.exp(-dt * 7)); boat.rotation.x = lerp(boat.rotation.x, py * 0.75, 1 - Math.exp(-dt * 5)); boat.rotation.z = lerp(boat.rotation.z, ry * 0.45 - tension * 0.05, 1 - Math.exp(-dt * 5));
    boat.updateMatrixWorld(true);
    const sw = swell(); stun = Math.max(0, stun - dt);
    const pull = on && !over && hold && stun <= 0;
    if (on && !over) {
      if (pull) { tension += dt * (0.3 + sw * 2.1 + clamp01(pulled / NET) * 0.1); const fast = tension > GOOD && tension < RED; if (fast) good += dt; speed = lerp(speed, fast ? 1.75 : 1.15, 1 - Math.exp(-dt * 5)); if (tension >= 1) tear(); }
      else { tension -= dt * (stun > 0 ? 0.2 : 0.85); speed = lerp(speed, stun > 0 ? -0.5 : 0, 1 - Math.exp(-dt * 8)); }
      tension = clamp01(tension); pulled = Math.max(1, pulled + speed * dt);
      if (pull) { tick -= dt * (0.6 + speed); if (tick <= 0) { tick = 0.62; env.sfx.cue('peche.rope.haul', { k: 0.6 }, () => { env.sfx.tan(0, 0.5); env.sfx.hiss(500, 1.2, 0.2, 0.18); }); } }
      if (speed > 0.4 && env.rnd() < dt * 16) { V.set(G0 + 0.3, 0, NZ + (env.rnd() - 0.5) * 2.8); boat.localToWorld(V); V.y = sea.height(V.x, V.z); drops.burst(V.x, V.y, V.z, 3, 1.8, 0.6, 0.5); }
    }
    phase += dt * (1 + Math.max(0, speed) * 3.4);
    // the crew: hand over hand, all together
    crew.forEach((c, i) => {
      const w = Math.max(0, speed) / 1.75, a = phase * 1.05 + i * 0.35, z = c.h.group.position.z, L = 0.5 + 0.5 * Math.sin(a), Rr = 0.5 - 0.5 * Math.sin(a), top = KEEL + H;
      const g = grips[i], place = (o: THREE.Vector3, k: number, s: number) => { o.set(lerp(G0 - 0.02, 0.62, k * w + (1 - w) * 0.35), top + 0.12 + Math.sin(k * 3.14) * 0.14 * w + (1 - w) * 0.02, z + s * 0.17); boat.localToWorld(o); };
      place(g.L, L, 1); place(g.R, Rr, -1); c.hands.lean = lerp(0.42, 0.2 + Math.sin(a * 2) * 0.1, w) - tension * 0.22; c.hands.down = 0.1 + tension * 0.16; c.hands.nod = 0.15; c.update(dt);
    });
    drawNet(); drawFish(dt); drawFloats(); drops.update(dt); shine.update(dt);
    { const fp = flag.geometry.attributes.position as THREE.BufferAttribute; for (let i = 0; i < fp.count; i++) fp.setZ(i, Math.sin(fp.getX(i) * 7 - t * 9) * 0.09 * fp.getX(i)); fp.needsUpdate = true; }
    far.forEach((g, i) => { g.position.y = sea.height(g.position.x, g.position.z) * 0.8; g.rotation.z = Math.sin(t * 0.8 + i) * 0.06; });
    gulls.forEach((g, i) => { const a = t * (0.35 + i * 0.03) + i * 1.7, r = 5 + i * 1.6; g.position.set(-3 + Math.cos(a) * r, 5.2 + Math.sin(t * 0.7 + i * 2) * 0.7 + i * 0.3, -9 + Math.sin(a) * r); g.rotation.y = -a; const p = g.geometry.attributes.position as THREE.BufferAttribute, f = Math.sin(t * 7 + i * 2) * 0.32; p.setY(1, f); p.setY(5, f); p.needsUpdate = true; });
    S.frame(dt, 0.035); S.camera.position.y += boat.position.y * 0.35;
    // the screen
    for (let i = pops.length - 1; i >= 0; i--) if ((pops[i].t -= dt) <= 0) { pops[i].el.remove(); pops.splice(i, 1); }
    if (sayT > 0 && (sayT -= dt) <= 0) { eSay.textContent = ''; say = ''; }
    if (on) {
      const left = Math.max(0, TIME - clockT); eKg.textContent = String(kg); eT.textContent = String(Math.ceil(left)); eL.textContent = String(Math.max(0, Math.ceil(NET - pulled))); clock.classList.toggle('late', left < 10);
      eFill.style.transform = `scaleY(${tension.toFixed(3)})`; gauge.classList.toggle('hot', tension > RED); gauge.classList.toggle('ok', tension > GOOD && tension <= RED); pad.classList.toggle('on', hold); if (hold) hint.textContent = '';
      if (!over && (left <= 0 || pulled >= NET)) finish();
    }
  };
  return {
    scene: S.scene, camera: S.camera, exposure: S.exposure,
    start() { on = true; ui.classList.add('pe-on'); env.sfx.ocean(); },
    update,
    layout(w, h) { W = w; Hh = h; if (w > h) S.view([4.0, 2.1, 3.3], [-0.15, 0.78, -1.0], 39); else S.view([4.7, 3.5, 5.0], [0.1, 0.75, -0.9], 58); S.size(w, h); },
    info: () => ({ t: clockT, kg, total, pulled, tension, swell: swell(), swellAt: sea.swellAt, tears, hold, stun }),
    auto() { hold = tension < 0.8 && !(sea.swellAt < 5.5 && sea.swellAt > -4.5); },
    dispose() { ui.classList.remove('pe-on'); pad.removeEventListener('pointerdown', down); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); removeEventListener('blur', up); removeEventListener('keydown', key, true); removeEventListener('keyup', key, true); crew.forEach(c => c.dispose()); S.dispose(); },
  };
}
