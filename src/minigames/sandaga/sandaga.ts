import pack from '../sound/packs/sandaga.json';
import * as THREE from 'three';
import './sandaga.css';
import type { StageEnv, StageGame } from '../types';
import { LOOKS, type ShowLook } from '../showLight';
import { Bits, Set3, clamp01, ease, lerp, mat, paint, pick, put, spring } from '../stage';
import { Folk } from '../folk';
import { fcfaText } from '../../economy/format';
import { buildVehicle, animateVehicle } from '../../actors/vehicleKit';
import { HAIRS_FOR } from '../../actors/appearance';
import { GOODS, iconOf, type GoodId } from './goods';
import { buildStreet } from './street';

/**
 * L'étal de Sandaga: you stand behind the table. Someone stops, their order shows beside their face, you touch what they asked for and it flies into their basket;
 * the last thing in, they pay. Patience runs out: they go and see across the street. Quick and without a mistake, the tip grows, order after order.
 */
const LOOK: ShowLook = { ...LOOKS.aprem, sun: [-0.55, 0.72, 0.62], sunPower: 3, fill: 2.05, fog: [14, 62], horizon: 0xe6e6da, haze: 0xf3e4c6, exposure: 1.0 };
const TIME = 75, PAR = 14000;
interface Client { f: Folk; slot: number; state: 'in' | 'wait' | 'pay' | 'out'; t: number; from: number; want: Map<GoodId, number>; got: Map<GoodId, number>; value: number; patience: number; full: number; clean: boolean; el: HTMLElement | null; bar: HTMLElement | null; basket: THREE.Group; way: number }
interface Fly { o: THREE.Mesh; a: THREE.Vector3; b: THREE.Vector3; t: number; c: Client | null; id: GoodId }

const basketPaint = () => paint(256, 64, (g, w, h) => { for (let y = 0; y < 8; y++) for (let x = 0; x < 32; x++) { g.fillStyle = (x + y) % 2 ? '#c98f45' : '#e3b468'; g.fillRect(x * 8, y * 8, 8, 8); } g.fillStyle = 'rgba(180,40,30,.8)'; for (let x = 0; x < w; x += 32) { g.beginPath(); g.moveTo(x, 40); g.lineTo(x + 16, 18); g.lineTo(x + 32, 40); g.fill(); } g.fillStyle = 'rgba(40,20,10,.25)'; for (let y = 0; y < h; y += 8) g.fillRect(0, y, w, 1.500); });

/** Its recordings. */
export const SOUNDS = pack;
export function sandaga(env: StageEnv): StageGame {
  const low = env.quality === 'low', S = new Set3(LOOK, env.quality, 7, [0, 0, -2]), street = buildStreet(S.scene, low), rnd = env.rnd, sfx = env.sfx;
  // ---- the table: planks on trestles, an oilcloth, a step at the back
  const cloth = paint(512, 256, (g, w, h) => { g.fillStyle = '#c93226'; g.fillRect(0, 0, w, h); for (let y = 0; y < 5; y++) for (let x = 0; x < 9; x++) { const X = x * 60 + (y % 2) * 30, Y = y * 56 + 10; for (let a = 0; a < 6; a++) { g.fillStyle = '#ffd35a'; g.beginPath(); g.ellipse(X + Math.cos(a * 1.05) * 12, Y + Math.sin(a * 1.05) * 12, 9, 5, a * 1.05, 0, 7); g.fill(); } g.fillStyle = '#fff3d6'; g.beginPath(); g.arc(X, Y, 6, 0, 7); g.fill(); } });
  cloth.wrapS = cloth.wrapT = THREE.RepeatWrapping; const top = mat({ map: cloth, roughness: 0.5 }), wood = mat({ color: 0x8a6040 });
  put(S.scene, new THREE.BoxGeometry(3.3, 0.05, 0.62), top, 0, 0.78, 0.62); put(S.scene, new THREE.BoxGeometry(3.3, 0.05, 0.6), top, 0, 0.9, 0.04); put(S.scene, new THREE.BoxGeometry(3.3, 0.14, 0.03), wood, 0, 0.83, 0.33); put(S.scene, new THREE.BoxGeometry(3.3, 0.9, 0.04), mat({ map: cloth }), 0, 0.45, -0.27);
  for (const x of [-1.55, 1.55]) put(S.scene, new THREE.BoxGeometry(0.08, 0.8, 0.9), wood, x, 0.38, 0.3);
  // our own parasol: its scalloped edge at the top of the picture, its shade on the table
  const shade = new THREE.Group(); S.scene.add(shade); for (let i = 0; i < 12; i++) { const a = i * T12, b = a + T12, g = new THREE.BufferGeometry(), R = 2.5; g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.72, 0, Math.sin(a) * R, 0, Math.cos(a) * R, Math.sin(b) * R, 0, Math.cos(b) * R, Math.sin(a) * R, 0, Math.cos(a) * R, Math.sin((a + b) / 2) * R, -0.17, Math.cos((a + b) / 2) * R, Math.sin(b) * R, 0, Math.cos(b) * R], 3)); g.computeVertexNormals(); put(shade, g, new THREE.MeshLambertMaterial({ color: i % 2 ? 0xfff3d6 : 0x1b7fb8, side: THREE.DoubleSide, emissive: i % 2 ? 0x5a4a30 : 0x0a2a40 })); } shade.position.set(0.3, 2.55, 1.3);
  // ---- the basins and their heaps
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3();
  const bowlG = new THREE.LatheGeometry([[0.0, 0.0], [0.15, 0.0], [0.19, 0.035], [0.222, 0.115], [0.24, 0.122], [0.238, 0.108], [0.208, 0.1], [0.176, 0.04], [0, 0.03]].map(([x, y]) => new THREE.Vector2(x, y)), 28);
  const stalls = GOODS.map((G, i) => {
    const g = new THREE.Group(); S.scene.add(g); put(g, bowlG, new THREE.MeshStandardMaterial({ color: G.basin, roughness: 0.32, side: THREE.DoubleSide }));
    const geo = G.geo(), m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: G.rough }), I = new THREE.InstancedMesh(geo, m, G.n); I.castShadow = I.receiveShadow = true;
    // a heap: rings that narrow as they climb
    let n = 0; const set = (x: number, y: number, z: number, rx: number, ry: number, rz: number) => { if (n < G.n) { E.set(rx, ry, rz); M.compose(V.set(x, y, z), Q.setFromEuler(E), ONE); I.setMatrixAt(n++, M); } };
    if (G.id === 'poisson') for (let l = 0; l < 3; l++) for (let j = 0; j < 4 - (l >> 1); j++) set((j - 1.5 + l * 0.35) * 0.075 + (rnd() - 0.5) * 0.01, 0.085 + l * 0.034 + (j % 2) * 0.012, (rnd() - 0.5) * 0.03, 0.12, 1.25 + (rnd() - 0.5) * 0.22 + l * 0.12, -0.1);
    else for (let ring = 0, y = 0.055; ; ring++, y += G.r * 1.25) {
      const R = y < 0.1 ? 0.15 + (y - 0.03) * 0.8 - G.r : 0.2 - G.r - (y - 0.1) * 0.66; if (R <= 0 || n >= G.n) break;
      for (let q = R; q >= 0; q -= G.r * 2) { const c = Math.max(1, Math.floor((q * 6.283) / (G.r * 1.9))); for (let j = 0; j < c; j++) { const a = (j / c) * 6.283 + ring * 0.7 + (rnd() - 0.5) * 0.2; set(Math.cos(a) * q, y + (rnd() - 0.5) * 0.008 + (y < 0.1 ? 0 : (0.18 - q) * 0.1), Math.sin(a) * q, rnd() * 1.2 - 0.6, rnd() * 6.283, rnd() * 1.2 - 0.6); } }
    }
    I.count = n; g.add(I);
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.42, 8), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 0.16; g.add(hit);
    // the price on a bit of cardboard
    const tag = put(g, new THREE.PlaneGeometry(0.3, 0.165), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, map: paint(320, 176, (c, w, h) => { c.fillStyle = '#d9b27c'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(120,80,40,.25)'; for (let l = 0; l < h; l += 9) c.fillRect(0, l, w, 2); c.fillStyle = '#20160f'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = "400 50px 'CT Anton', Impact, sans-serif"; c.fillText(G.name.toUpperCase(), w / 2, 46, w - 22); c.font = "400 92px 'CT Anton', Impact, sans-serif"; c.fillText(`${G.price} F`, w / 2, 122); }) }), 0.1, 0.33, -0.17); tag.rotation.set(-0.25, -0.15 + (i % 3) * 0.12, 0.05); put(g, new THREE.CylinderGeometry(0.005, 0.005, 0.2, 4), wood, 0.12, 0.17, -0.165);
    return { G, g, geo, m, tag, pulse: 0, wrong: 0 };
  });
  const place = (tall: boolean) => stalls.forEach((s, i) => { s.tag.scale.setScalar(tall ? 0.72 : 0.92); s.tag.position.y = tall ? 0.265 : 0.31; if (tall) { const r = (i / 3) | 0, c = i % 3; s.g.position.set((c - (r === 2 ? 0.5 : 1)) * 0.47, r === 0 ? 0.925 : 0.805, r === 0 ? 0.08 : r === 1 ? 0.5 : 0.92 - 0.03); } else { const r = (i / 4) | 0, c = i % 4; s.g.position.set((c - 1.5) * 0.66 + (r ? 0 : 0), r === 0 ? 0.925 : 0.805, r === 0 ? 0.04 : 0.58); } });
  // ---- the clients
  const slots = [-1.18, 0, 1.18], clients: Client[] = [], flies: Fly[] = [], basketM = new THREE.MeshLambertMaterial({ map: basketPaint(), side: THREE.DoubleSide }), basketG = new THREE.LatheGeometry([[0, 0], [0.12, 0], [0.165, 0.1], [0.175, 0.15], [0.165, 0.15], [0.15, 0.1], [0.1, 0.015], [0, 0.015]].map(([x, y]) => new THREE.Vector2(x, y)), 20);
  const walkers = Array.from({ length: low ? 2 : 4 }, (_, i) => ({ f: new Folk(S.scene, { woman: i % 2 === 0, a: { skin: 3 + (i % 3), hair: i % 2 ? 'kufi' : 'wrap', outfit: (i + 2) % 3, color: (i * 2 + 1) % 6 } }, -9 + i * 5, 0, -5.4 - (i % 3) * 1.1, 0, false), v: (i % 2 ? 1 : -1) * (0.95 + i * 0.12) }));
  const car = buildVehicle('carRapide', { seed: 4, passengers: true, lod: 'near' }).group; car.rotation.y = Math.PI / 2; car.position.set(-26, 0, -7.4); S.scene.add(car); let carT = 3;
  const coins = new Bits(S.scene, 60, 0xffd35a, 0.045, 5);

  // ---- the screen
  const ui = env.ui; ui.insertAdjacentHTML('beforeend', `<div class="sa-pad"></div><div class="mg-hud"><div><b data-f>0</b><small>francs</small></div><div data-clock><b data-t>${TIME}</b><small>secondes</small></div><div><b data-c>×1</b><small>sans erreur</small></div></div><div class="mg-say" data-say></div>`);
  const q = <E2 extends HTMLElement>(s: string) => ui.querySelector<E2>(s)!, pad = q('.sa-pad'), eF = q('[data-f]'), eT = q('[data-t]'), eC = q('[data-c]'), eSay = q('[data-say]'), clock = q('[data-clock]'); let W = 844, H = 390, tall = false, sayT = 0;
  const tell = (s: string, t = 1.6) => { eSay.textContent = ''; void eSay.offsetWidth; eSay.textContent = s; sayT = t; };
  const pops: { el: HTMLElement; t: number }[] = [], at = (v: THREE.Vector3) => { P.copy(v).project(S.camera); return [(P.x * 0.5 + 0.5) * W, (0.5 - P.y * 0.5) * H] as const; };
  const pop = (s: string, v: THREE.Vector3) => { const [x, y] = at(v), el = document.createElement('div'); el.className = 'mg-pop'; el.textContent = s; el.style.left = `${x}px`; el.style.top = `${y}px`; ui.appendChild(el); pops.push({ el, t: 0.9 }); };

  // ---- the game
  let on = false, over = false, t = 0, clockT = 0, money = 0, tips = 0, served = 0, gone = 0, wrong = 0, streak = 0, spawn = 0.2, seen = 0, lastLook = -1;
  const order = (): Map<GoodId, number> => { const m = new Map<GoodId, number>(), hard = clamp01(clockT / 55), kinds = seen < 2 ? 1 + seen : 1 + Math.floor(rnd() * (1.6 + hard * 1.6)); while (m.size < Math.min(4, kinds)) { const G = GOODS[Math.floor(rnd() * GOODS.length)]; m.set(G.id, 1 + (rnd() < 0.28 + hard * 0.2 ? 1 : 0)); } return m; };
  const enter = (slot: number) => {
    const woman = rnd() < 0.66, hairs = HAIRS_FOR[woman ? 'femme' : 'homme']; let c = Math.floor(rnd() * 6); if (c === lastLook) c = (c + 1) % 6; lastLook = c;
    const side = slot === 0 ? -1 : slot === 2 ? 1 : rnd() < 0.5 ? -1 : 1, f = new Folk(S.scene, { woman, a: { skin: 2 + Math.floor(rnd() * 4), hair: woman && rnd() < 0.5 ? 'wrap' : hairs[Math.floor(rnd() * hairs.length)], outfit: Math.floor(rnd() * 3), color: c } }, side * 4.6, 0, -1.9, side > 0 ? -1.57 : 1.57), want = order();
    const basket = new THREE.Group(); put(basket, basketG, basketM); basket.position.set(slots[slot], 0.925, -0.42); basket.visible = false; S.scene.add(basket);
    let n = 0, value = 0; want.forEach((k, id) => { n += k; value += k * GOODS.find(g => g.id === id)!.price; }); const full = lerp(13, 8.5, clamp01(clockT / 60)) + n * 1.5 + (seen < 2 ? 6 : 0); seen++;
    clients.push({ f, slot, state: 'in', t: 0, from: side * 4.6, want, got: new Map(), value, patience: full, full, clean: true, el: null, bar: null, basket, way: side });
  };
  const paper = (c: Client) => { const el = document.createElement('div'); el.className = 'sa-order'; el.innerHTML = [...c.want].map(([id, n]) => `<span data-g="${id}"><img src="${iconOf(id)}" alt=""><b>${n}</b></span>`).join('') + '<i></i>'; ui.insertBefore(el, pad.nextSibling); c.el = el; c.bar = el.querySelector('i'); };
  const left = (c: Client, id: GoodId) => (c.want.get(id) ?? 0) - (c.got.get(id) ?? 0);
  const give = (i: number) => {
    if (!on || over) return; const s = stalls[i], id = s.G.id, c = clients.filter(x => x.state === 'wait' && left(x, id) > 0).sort((a, b) => a.patience - b.patience)[0]; sfx.wake();
    s.g.getWorldPosition(V); V.y += 0.22;
    if (!c) { if (!clients.some(x => x.state === 'wait')) return; s.wrong = 0.45; wrong++; streak = 0; sfx.cue('sandaga.wrong', { k: 1 }, () => { sfx.bad(); }); navigator.vibrate?.(40); for (const x of clients) if (x.state === 'wait') { x.patience -= 1.6; x.clean = false; } pop('Personne n’en veut', V); return; }
    s.pulse = 1; sfx.cue("sandaga.item.pick", { k: 0.7 }, () => sfx.kora(4 + (c.got.size + i) % 4, 0, 0.8)); c.got.set(id, (c.got.get(id) ?? 0) + 1);
    const el = c.el?.querySelector<HTMLElement>(`[data-g="${id}"]`); if (el) { const r = left(c, id); el.classList.toggle('ok', r <= 0); el.querySelector('b')!.textContent = r > 0 ? String(r) : '✓'; }
    const o = new THREE.Mesh(s.geo, s.m); o.castShadow = true; o.userData.shared = true; S.scene.add(o); flies.push({ o, a: V.clone(), b: c.basket.position.clone().add(new THREE.Vector3((rnd() - 0.5) * 0.12, 0.09 + c.got.size * 0.012, (rnd() - 0.5) * 0.1)), t: 0, c, id });
    if ([...c.want.keys()].every(k => left(c, k) <= 0)) { c.state = 'pay'; c.t = 0; }
  };
  const out = (c: Client, happy: boolean) => { c.state = 'out'; c.t = 0; c.el?.classList.add('out'); const e = c.el; setTimeout(() => e?.remove(), 220); c.el = null; if (!happy) { gone++; streak = 0; c.basket.visible = false; tell(['Elle va voir en face.', '« Mënuma xaar ! »'][gone % 2 ? 0 : 1]); sfx.cue('sandaga.client.leaves', { k: 1 }, () => { sfx.bad(); }); } };
  const pay = (c: Client) => {
    const quick = clamp01(c.patience / c.full); if (c.clean) streak++; const mult = 1 + Math.min(4, Math.max(0, streak - 1)) * 0.1, tip = Math.round((c.value * (0.35 * quick) * mult) / 25) * 25; money += c.value + tip; tips += tip; served++;
    V.set(slots[c.slot], 1.25, -0.6); pop(`+${c.value + tip} F`, V); sfx.cue('sandaga.pay', { k: 1 }, () => { sfx.coin(); }); if (streak > 2) sfx.good(Math.min(4, streak - 2)); coins.burst(slots[c.slot], 1.05, -0.4, 12, 1.7, 0.7);
    if (tip >= 250) tell(streak >= 4 ? 'Tu gères le marché !' : 'Jërëjëf ! Garde la monnaie.', 1.3);
  };
  const down = (e: PointerEvent) => { e.preventDefault(); const o = pick(S.camera, e.clientX, e.clientY, W, H, stalls.map(s => s.g)); const i = stalls.findIndex(s => s.g === o); if (i >= 0) give(i); }; pad.addEventListener('pointerdown', down);
  const key = (e: KeyboardEvent) => { const m = /^(Digit|Numpad)([1-8])$/.exec(e.code); if (m && on && !e.repeat) { e.preventDefault(); e.stopPropagation(); give(Number(m[2]) - 1); } }; addEventListener('keydown', key, true);
  const finish = () => {
    if (over) return; over = true; for (const c of clients) c.el?.remove(); const score = clamp01(money / PAR);
    env.end({ score, points: money, line: score >= 0.88 ? 'Adja te laisse l’étal les yeux fermés.' : score >= 0.65 ? 'Belle journée : il ne reste que des queues d’oignon.' : score >= 0.35 ? 'Ça va, mais la voisine a pris des clientes.' : 'Doucement… Regarde le papier avant de tendre la main.', rows: [['Clientes servies', `${served}`], ['Parties en face', `${gone}`], ["Pourboires", fcfaText(tips)]] });
  };
  const update = (dt: number) => {
    t += dt; if (on && !over) clockT += dt;
    if (on && !over) { spawn -= dt; const free = [1, 0, 2].filter(s => !clients.some(c => c.slot === s && c.state !== 'out')); const max = clockT < 7 ? 1 : clockT < 18 ? 2 : 3; if (spawn <= 0 && free.length && clients.filter(c => c.state !== 'out').length < max) { enter(free[Math.floor(rnd() * free.length)]); spawn = lerp(1.3, 0.45, clamp01(clockT / 50)); } }
    for (let i = clients.length - 1; i >= 0; i--) {
      const c = clients[i], g = c.f.h.group, X = slots[c.slot]; c.t += dt; let v = 0;
      if (c.state === 'in') { const k = clamp01(c.t / 1.55), e = k * (2 - k); const nx = lerp(c.from, X, e), nz = lerp(-1.9, -0.98, ease(k * 1.2 - 0.2)); v = Math.hypot(nx - g.position.x, nz - g.position.z) / Math.max(dt, 1e-3); g.position.set(nx, 0, nz); g.rotation.y = lerp(c.from > 0 ? -1.57 : 1.57, -Math.sign(X) * 0.24, ease((k - 0.55) / 0.45)); if (k >= 1) { c.state = 'wait'; c.basket.visible = true; c.t = 0; paper(c); c.f.h.hold = 'Talk'; c.f.h.play('Talk', 0.2, rnd()); sfx.cue('sandaga.client.stops', { k: 0.5 }, () => { sfx.wood(0.5); }); } }
      else if (c.state === 'wait') { if (!over) c.patience -= dt; const k = clamp01(c.patience / c.full); if (c.bar) c.bar.style.transform = `scaleX(${k.toFixed(3)})`; c.el?.classList.toggle('late', k < 0.28); if (c.t > 1.6 && c.f.h.hold === 'Talk') { c.f.h.hold = 'Idle'; c.f.h.play('Idle', 0.3); } c.f.hands.nod = k < 0.28 ? 0 : 0.12; g.rotation.z = k < 0.28 ? Math.sin(t * 9) * 0.012 : 0; if (c.patience <= 0) out(c, false); }
      else if (c.state === 'pay') { if (c.t > 0.5) { pay(c); out(c, true); } }
      else { const k = c.t / 1.7, sx = Math.sign(X) || c.way; v = 2.1; if (k < 0.18) { g.rotation.y = lerp(g.rotation.y, sx * 1.4, dt * 12); v = 0; } else { g.position.x += sx * 2.1 * dt; g.position.z = lerp(g.position.z, -1.75, dt * 2.4); g.rotation.y = lerp(g.rotation.y, sx * 1.5, dt * 10); } c.f.hands.nod = 0; if (c.basket.visible) { c.basket.position.set(g.position.x, 1.0, g.position.z + 0.28); } if (Math.abs(g.position.x) > 5) { c.f.dispose(); c.basket.removeFromParent(); clients.splice(i, 1); continue; } }
      if (c.state === 'out' && c.basket.visible) { c.f.hands.L ??= new THREE.Vector3(); c.f.hands.R ??= new THREE.Vector3(); c.f.hands.L.copy(c.basket.position).add(V.set(-0.16, 0.05, 0)); c.f.hands.R.copy(c.basket.position).add(V.set(0.16, 0.05, 0)); }
      c.f.update(dt, v);
      if (c.el) { P.set(g.position.x, 1.63, g.position.z); const [x, y] = at(P); const w = c.el.offsetWidth, hh = c.el.offsetHeight; c.el.style.translate = tall ? `${Math.max(6, Math.min(W - w - 6, x - w / 2)).toFixed(1)}px ${(y - hh - 52).toFixed(1)}px` : `${Math.min(W - w - 8, x + 34).toFixed(1)}px ${(y - hh * 0.35).toFixed(1)}px`; }
    }
    for (let i = flies.length - 1; i >= 0; i--) { const f = flies[i]; f.t += dt * 3.1; const k = clamp01(f.t); f.o.position.lerpVectors(f.a, f.b, k); f.o.position.y += Math.sin(k * Math.PI) * 0.42; f.o.rotation.set(k * 5, k * 7, 0); f.o.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.7); if (k >= 1) { flies.splice(i, 1); sfx.cue('sandaga.basket.drop', { k: 0.5 }, () => { sfx.wood(0.4); }); if (f.c && f.c.basket.parent) { f.o.position.sub(f.c.basket.position); f.o.scale.setScalar(1); f.c.basket.add(f.o); } else f.o.removeFromParent(); } }
    stalls.forEach(s => { s.pulse = Math.max(0, s.pulse - dt * 3.4); s.wrong = Math.max(0, s.wrong - dt); const k = s.pulse > 0 ? 1 + 0.14 * (1 - spring(1 - s.pulse)) + 0.05 * s.pulse : 1; s.g.scale.setScalar(k); s.g.rotation.y = s.wrong > 0 ? Math.sin(t * 48) * 0.14 : 0; });
    for (const w of walkers) { const g = w.f.h.group; g.position.x += w.v * dt; g.rotation.y = w.v > 0 ? 1.57 : -1.57; if (Math.abs(g.position.x) > 13) w.v *= -1; w.f.update(dt, Math.abs(w.v)); }
    carT -= dt; if (carT <= 0) { car.position.x += 5.2 * dt; animateVehicle(car, 5.2, 0, dt); if (car.position.x > 27) { car.position.x = -27; carT = 9; } }
    coins.update(dt); street.update(t); S.frame(dt, 0.012);
    for (let i = pops.length - 1; i >= 0; i--) if ((pops[i].t -= dt) <= 0) { pops[i].el.remove(); pops.splice(i, 1); }
    if (sayT > 0 && (sayT -= dt) <= 0) eSay.textContent = '';
    if (on) { const l = Math.max(0, TIME - clockT); eF.textContent = String(money); eT.textContent = String(Math.ceil(l)); eC.textContent = `×${streak}`; clock.classList.toggle('late', l < 10); if (l <= 0) finish(); }
  };
  place(false);
  return {
    scene: S.scene, camera: S.camera, exposure: S.exposure,
    start() { on = true; sfx.place('sandaga.bed', 1, () => sfx.murmur()); tell('La première cliente arrive.', 2); }, update,
    layout(w, h) { W = w; H = h; tall = h > w; place(tall); slots.splice(0, 3, ...(tall ? [-0.62, 0, 0.62] : [-1.18, 0, 1.18])); if (tall) S.view([0, 2.25, 2.7], [0, 1.3, -0.55], 55); else S.view([0, 1.95, 2.2], [0, 1.1, -0.7], 45); S.size(w, h); },
    info: () => ({ t: clockT, money, tips, served, gone, wrong, streak, clients: clients.map(c => `${c.slot}:${c.state}:${c.patience.toFixed(0)}`) }),
    auto() { if (!on || over || (autoT -= 1) > 0) return; const c = clients.filter(x => x.state === 'wait' && x.t > 0.8).sort((a, b) => a.patience - b.patience)[0]; if (!c) return; const id = [...c.want.keys()].find(k => left(c, k) > 0); if (id) { give(GOODS.findIndex(g => g.id === id)); autoT = 21; } },
    dispose() { pad.removeEventListener('pointerdown', down); removeEventListener('keydown', key, true); for (const c of clients) c.f.dispose(); for (const w of walkers) w.f.dispose(); car.removeFromParent(); street.dispose(); bowlG.dispose(); basketG.dispose(); basketM.map?.dispose(); basketM.dispose(); S.dispose(); },
  };
}
const T12 = Math.PI / 6; let autoT = 0;
