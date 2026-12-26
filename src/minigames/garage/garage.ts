import pack from '../sound/packs/garage.json';
import * as THREE from 'three';
import './garage.css';
import type { StageEnv, StageGame } from '../types';
import { LOOKS, type ShowLook } from '../showLight';
import { Bits, Set3, clamp01, ease, lerp, mat, put } from '../stage';
import { Folk } from '../folk';
import { LUG, RAD, buildCar, buildWheel, buildYard, nutAngle } from './car';

/**
 * Garage Modou: a car rapide with a flat, its passengers still on board. Pump the jack, spin the five nuts off (the finger goes round the nut, as the brace does),
 * drag the flat away and the new wheel on, then tighten: each nut to the green and no further, across the wheel and never to the next one round. Down, and it leaves.
 */
const LOOK: ShowLook = { ...LOOKS.aprem, sun: [-0.5, 0.62, 0.78], sunPower: 2.9, fill: 1.75, fog: [12, 46], horizon: 0xe9e2cc, haze: 0xf2dfba, exposure: 1.0 };
const TIME = 95, UP = 0.13, LO = 0.74, HI = 0.94;
type Phase = 'jack' | 'loose' | 'off' | 'on' | 'tight' | 'down' | 'go' | 'end';
interface Nut { m: THREE.Mesh; k: number; off: boolean; done: boolean; fall: number; v: THREE.Vector3 }
const ARROW = '<svg viewBox="0 0 100 100"><path d="M50 8a42 42 0 0 1 42 42" fill="none" stroke="#ffc52e" stroke-width="7" stroke-linecap="round"/><path d="M80 47l12 14 9-16z" fill="#ffc52e"/></svg>';

/** Its recordings. */
export const SOUNDS = pack;
export function garage(env: StageEnv): StageGame {
  const S = new Set3(LOOK, env.quality, 4.5, [0, 0.5, 0]), sfx = env.sfx; buildYard(S.scene);
  const { group: car, hub } = buildCar(); S.scene.add(car);
  const steel = mat({ color: 0xb9bec4, roughness: 0.28, metalness: 0.75 }), red = mat({ color: 0xc93226, roughness: 0.45 });
  const old = buildWheel(0xb9a14a, '#8a7a45', true), neu = buildWheel(0xf5bd1f, '#c93226', false); hub.add(old); old.position.z = 0; S.scene.add(neu); let home = 1.42; neu.position.set(home, RAD, 0.62); neu.rotation.set(-0.12, -0.35, 0);
  const nutG = new THREE.CylinderGeometry(0.026, 0.03, 0.036, 6).rotateX(Math.PI / 2), nuts: Nut[] = Array.from({ length: 5 }, (_, i) => { const m = put(hub, nutG, steel), a = nutAngle(i); m.position.set(Math.cos(a) * LUG, Math.sin(a) * LUG, 0.03); return { m, k: 0, off: false, done: false, fall: -1, v: new THREE.Vector3() }; });
  // the brace: a cross, one socket on the nut
  const brace = new THREE.Group(); put(brace, new THREE.CylinderGeometry(0.036, 0.036, 0.07, 14).rotateX(Math.PI / 2), steel, 0, 0, 0.05); put(brace, new THREE.CylinderGeometry(0.013, 0.013, 0.17, 10).rotateX(Math.PI / 2), steel, 0, 0, 0.15); put(brace, new THREE.CylinderGeometry(0.0125, 0.0125, 0.46, 10), steel, 0, 0, 0.22); put(brace, new THREE.CylinderGeometry(0.0125, 0.0125, 0.46, 10).rotateZ(Math.PI / 2), steel, 0, 0, 0.22); for (const [x, y] of [[0.23, 0], [-0.23, 0], [0, 0.23], [0, -0.23]]) put(brace, new THREE.CylinderGeometry(0.022, 0.022, 0.05, 12).rotateZ(x ? Math.PI / 2 : 0), red, x, y, 0.22); brace.visible = false; S.scene.add(brace);
  // the jack, the basin for the nuts, a tool box, a rag
  const jack = new THREE.Group(), lever = new THREE.Group(); jack.position.set(0.86, 0, 0.12); S.scene.add(jack); put(jack, new THREE.BoxGeometry(0.2, 0.05, 0.2), red, 0, 0.025, 0); put(jack, new THREE.CylinderGeometry(0.05, 0.062, 0.2, 16), red, 0, 0.14, 0); const ram = put(jack, new THREE.CylinderGeometry(0.03, 0.03, 0.2, 14), steel, 0, 0.2, 0); lever.position.set(0.02, 0.1, 0.07); jack.add(lever); put(lever, new THREE.CylinderGeometry(0.013, 0.013, 0.62, 8).translate(0, 0.31, 0).rotateX(1.05), steel);
  put(S.scene, new THREE.LatheGeometry([[0, 0.01], [0.11, 0.01], [0.15, 0.07], [0.16, 0.07], [0.12, 0], [0, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 24), new THREE.MeshStandardMaterial({ color: 0xd8d4cc, side: THREE.DoubleSide, roughness: 0.4 }), 0.34, 0, 0.74);
  const box = new THREE.Group(); box.position.set(-0.62, 0, 0.98); box.rotation.y = 0.4; S.scene.add(box); put(box, new THREE.BoxGeometry(0.42, 0.16, 0.22), mat({ color: 0x1d56a5, roughness: 0.4, metalness: 0.3 }), 0, 0.08, 0); put(box, new THREE.TorusGeometry(0.1, 0.012, 6, 14, Math.PI), steel, 0, 0.16, 0); for (let i = 0; i < 4; i++) put(box, new THREE.CylinderGeometry(0.012, 0.012, 0.24, 6).rotateZ(1.2 + i * 0.1), i % 2 ? steel : red, -0.1 + i * 0.07, 0.19, 0.03 - i * 0.02);
  // Modou at the wheel, two passengers who are late
  const modou = new Folk(S.scene, { woman: false, a: { skin: 5, hair: 'kufi', outfit: 0, color: 1 } }, -0.98, 0, 0.52, 1.25); modou.hands.down = 0.52; modou.hands.lean = 0.35; modou.hands.L = new THREE.Vector3(); modou.hands.R = new THREE.Vector3();
  const riders = [new Folk(car, { woman: true, a: { skin: 4, hair: 'wrap', outfit: 2, color: 4 } }, 0.72, 0.42, -0.34, 0.1, false), new Folk(car, { woman: false, a: { skin: 3, hair: 'natural', outfit: 1, color: 2 } }, 1.78, 0.38, -0.36, -0.25, false)];
  const dust = new Bits(S.scene, 90, 0xd9b782, 0.09, 1.5, 0.8), spark = new Bits(S.scene, 40, 0xffd35a, 0.022, 4);

  // ---- the screen
  const ui = env.ui; ui.insertAdjacentHTML('beforeend', `<div class="ga-pad"></div><div class="mg-hud"><div data-clock><b data-t>${TIME}</b><small>secondes</small></div><div><b data-n>0/5</b><small data-nl>écrous</small></div></div><div class="ga-arrow" hidden>${ARROW}</div><div class="ga-ring" hidden></div><div class="ga-dot" hidden></div><div class="ga-swipe" hidden></div><div class="mg-say" data-say data-announce></div>`);
  const q = <E2 extends HTMLElement>(s: string) => ui.querySelector<E2>(s)!, pad = q('.ga-pad'), eT = q('[data-t]'), eN = q('[data-n]'), eNl = q('[data-nl]'), ring = q('.ga-ring'), arrow = q('.ga-arrow'), dot = q('.ga-dot'), swipe = q('.ga-swipe'), eSay = q('[data-say]'), clock = q('[data-clock]');
  let W = 844, H = 390, sayT = 0; const tell = (s: string, t = 2) => { eSay.textContent = ''; void eSay.offsetWidth; eSay.textContent = s.replace(/ ([!?:;»])/g, '\u00a0$1'); sayT = t; };
  const P = new THREE.Vector3(), at = (v: THREE.Vector3): [number, number] => { P.copy(v).project(S.camera); return [(P.x * 0.5 + 0.5) * W, (0.5 - P.y * 0.5) * H]; }, move = (e: HTMLElement, v: THREE.Vector3) => { const [x, y] = at(v); e.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`; };
  const pops: { el: HTMLElement; t: number }[] = [], pop = (s: string, v: THREE.Vector3) => { const [x, y] = at(v), el = document.createElement('div'); el.className = 'mg-pop'; el.textContent = s; el.style.left = `${x}px`; el.style.top = `${y - 60}px`; ui.appendChild(el); pops.push({ el, t: 0.9 }); };

  // ---- the game
  let on = false, over = false, t = 0, clockT = 0, phase: Phase = 'jack', pt = 0, pumps = 0, lift = 0, cur = -1, ang = 0, last = -1, taps = 0, crossErr = 0, badTight = 0, perfect = 0, points = 0, tick = 0, close = 0, wob = 0, wrongWay = 0, travel = 0, hint = -1;
  const V = new THREE.Vector3(), nutAt = (i: number, z = 0.05) => { const a = nutAngle(i); return hub.localToWorld(V.set(Math.cos(a) * LUG, Math.sin(a) * LUG, z)); };
  const ptr = { down: false, x: 0, y: 0, a: 0, id: -1 }; const ray = new THREE.Raycaster(), v2 = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.35), G = new THREE.Vector3(), grab = new THREE.Vector3(); let held: THREE.Group | null = null;
  const ground = (x: number, y: number, out: THREE.Vector3) => { ray.setFromCamera(v2.set((x / W) * 2 - 1, 1 - (y / H) * 2), S.camera); return ray.ray.intersectPlane(plane, out); };
  const setPhase = (p: Phase) => { phase = p; pt = 0; cur = -1; ring.hidden = arrow.hidden = true; };
  const nearest = (x: number, y: number) => { let b = -1, d = 90; nuts.forEach((n, i) => { if (phase === 'loose' ? n.off : n.done) return; const [nx, ny] = at(nutAt(i)); const k = Math.hypot(nx - x, ny - y) - (i === hint ? 20 : 0); if (k < d) { d = k; b = i; } }); return b; };
  const choose = (i: number) => {
    if (phase === 'tight' && last >= 0 && cur !== i && nuts[i].k === 0) { const d = Math.min((i - last + 5) % 5, (last - i + 5) % 5); if (d === 1 && nuts.filter(n => !n.done).some(n => { const j = nuts.indexOf(n), e = Math.min((j - last + 5) % 5, (last - j + 5) % 5); return e === 2; })) { crossErr++; wob = 0.5; sfx.cue('garage.nut.wrong', { k: 1 }, () => { sfx.bad(); }); tell('En croix, pas à côté !'); navigator.vibrate?.(50); } }
    cur = i; brace.visible = true; sfx.cue("garage.key.seat", { k: 0.7 }, () => sfx.steel(0.7));
  };
  const turn = (d: number) => {                                      // radians, + clockwise on the screen
    const n = nuts[cur]; if (!n) return; const want = phase === 'loose' ? -d : d;
    if (want < 0) { wrongWay += -want; if (wrongWay > 1.4) { wrongWay = -3; tell(phase === 'loose' ? 'Dans l’autre sens pour dévisser' : 'Dans l’autre sens pour serrer'); sfx.cue('garage.key.slip', { k: 0.6 }, () => { sfx.wood(0.6); }); } return; }
    wrongWay = Math.max(0, wrongWay - want); ang += d; n.k += want / (Math.PI * 2 * (phase === 'loose' ? 1.15 : 1.5)); tick += want; if (tick > 0.5) { tick = 0; sfx.cue('garage.key.turn', { k: 0.35 + n.k * 0.4 }, () => { sfx.steel(0.35 + n.k * 0.4); }); if (phase === 'tight' && n.k > LO) navigator.vibrate?.(6); }
    if (phase === 'loose') { n.m.position.z = 0.03 + n.k * 0.05; if (n.k >= 1) { n.off = true; n.fall = 0; hub.localToWorld(n.v.copy(n.m.position)); S.scene.attach(n.m); brace.visible = false; spark.burst(n.v.x, n.v.y, n.v.z, 6, 0.8, 0.5, 0.4); sfx.good(nuts.filter(x => x.off).length); navigator.vibrate?.(12); cur = -1; if (nuts.every(x => x.off)) { setPhase('off'); tell('Sors la vieille roue'); } } }
    else { n.m.position.z = 0.07 - Math.min(1, n.k) * 0.04; if (n.k > 1.06) finishNut(); }
  };
  const finishNut = () => { const n = nuts[cur]; if (!n || n.k < 0.2) return; if (n.k < LO) return; const i = cur; n.done = true; last = i; brace.visible = false; const ok = n.k <= HI; hub.localToWorld(V.copy(n.m.position)); if (ok) { perfect++; pop('Parfait', V); sfx.good(nuts.filter(x => x.done).length); spark.burst(V.x, V.y, V.z, 14, 1, 0.8, 0.5); } else { badTight++; pop('Trop serré', V); sfx.bad(); wob = 0.25; } cur = -1; if (nuts.every(x => x.done)) { setPhase('down'); tell('On descend !'); } };
  const pump = () => { if (phase !== 'jack' || pt < 0.14) return; pumps++; pt = 0; sfx.cue('garage.jack.pump', { k: 1 }, () => { sfx.steel(0.9); sfx.gin(0, 0.6); }); navigator.vibrate?.(10); if (pumps >= 6) { setPhase('loose'); tell('Tourne le doigt autour de l’écrou', 3); } };
  const down = (e: PointerEvent) => {
    if (!on || over) return; e.preventDefault(); sfx.wake(); Object.assign(ptr, { down: true, x: e.clientX, y: e.clientY, id: e.pointerId }); taps++;
    if (phase === 'jack') pump();
    else if (phase === 'loose' || phase === 'tight') { const i = nearest(e.clientX, e.clientY); if (i >= 0 && i !== cur && (cur < 0 || Math.hypot(...(at(nutAt(cur)).map((c, k) => c - [e.clientX, e.clientY][k]) as [number, number])) > 95 || nuts[cur].k === 0)) choose(i); if (cur >= 0) { const [nx, ny] = at(nutAt(cur)); ptr.a = Math.atan2(e.clientY - ny, e.clientX - nx); } }
    else if (phase === 'off' || phase === 'on') { held = phase === 'off' ? old : neu; if (ground(e.clientX, e.clientY, G)) { held.getWorldPosition(V); grab.copy(V).sub(G); if (Math.hypot(grab.x, grab.y) > 0.75) held = null; else grab.z = 0; } }
  };
  const moveP = (e: PointerEvent) => {
    if (!ptr.down || e.pointerId !== ptr.id) return; ptr.x = e.clientX; ptr.y = e.clientY;
    if ((phase === 'loose' || phase === 'tight') && cur >= 0) { const [nx, ny] = at(nutAt(cur)), dx = e.clientX - nx, dy = e.clientY - ny; if (Math.hypot(dx, dy) < 14) return; const a = Math.atan2(dy, dx); let d = a - ptr.a; if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; ptr.a = a; if (Math.abs(d) < 1.6) turn(d); }
  };
  const up = (e: PointerEvent) => { if (e.pointerId !== ptr.id) return; ptr.down = false; if (phase === 'tight' && cur >= 0) finishNut(); held = null; };
  pad.addEventListener('pointerdown', down); addEventListener('pointermove', moveP); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  const finish = (won: boolean) => {
    if (over) return; over = true; const done = nuts.filter(n => n.off).length, tight = nuts.filter(n => n.done).length, left = Math.max(0, TIME - clockT);
    points = won ? Math.max(100, Math.round(380 + Math.min(1, left / (TIME * 0.55)) * 380 + perfect * 48 - crossErr * 50 - badTight * 30)) : Math.round(done * 30 + tight * 40);
    env.end({ score: clamp01(points / 1000), points, line: !won ? 'Les passagers sont partis à pied…' : points >= 880 ? 'Modou : « Tu prends ma place quand tu veux. »' : points >= 650 ? 'Le car rapide repart, l’apprenti tape sur la tôle.' : 'Ça roule. Mais serre en croix, et doucement.', rows: [['Temps', `${Math.round(clockT)} s`], ['Écrous parfaits', `${perfect} sur 5`], ['Erreurs', `${crossErr + badTight}`]] });
  };
  const toHub = (g: THREE.Group, k: number) => { hub.getWorldPosition(V); g.position.lerp(V, k); };
  const update = (dt: number) => {
    t += dt; pt += dt; if (on && !over && phase !== 'go') clockT += dt;
    // the car on its jack
    const target = phase === 'jack' ? (pumps / 6) * UP : phase === 'down' ? UP * (1 - ease(pt / 0.9)) : phase === 'go' || phase === 'end' ? 0 : UP; lift = lerp(lift, target, 1 - Math.exp(-dt * 11)); const low = old.parent === hub ? -0.05 * (1 - lift / UP) : 0; car.position.y = lift + low; car.rotation.z = lift * 0.045; car.rotation.x = Math.sin(t * 23) * wob * 0.012; wob = Math.max(0, wob - dt);
    ram.position.y = 0.2 + lift; lever.rotation.x = phase === 'jack' ? -0.55 * Math.max(0, 1 - pt / 0.28) : lerp(lever.rotation.x, 0, dt * 6); jack.visible = phase !== 'go' && phase !== 'end';
    // the wheels
    if (phase === 'off') {
      if (held && ground(ptr.x, ptr.y, G)) { if (old.parent === hub) { S.scene.attach(old); sfx.cue('garage.wheel.off', { k: 0.7 }, () => { sfx.gin(0, 0.7); }); } G.add(grab); old.position.x = lerp(old.position.x, G.x, 0.4); old.position.y = lerp(old.position.y, Math.max(RAD - 0.06, G.y), 0.4); old.position.z = lerp(old.position.z, 0.42, 0.25); old.rotation.z = -old.position.x / RAD; }
      hub.getWorldPosition(V); if (old.parent !== hub && Math.abs(old.position.x - V.x) > 0.45) { travel = 1; setPhase('on'); held = null; ptr.down = false; tell('La neuve, vite !'); sfx.roll(); }
      else if (!held && old.parent !== hub) toHub(old, 1 - Math.exp(-dt * 7));
    }
    if (travel > 0) { const s = Math.sign(old.position.x) || -1; old.position.x += s * dt * 2.7; old.position.y = lerp(old.position.y, RAD - 0.07, dt * 6); old.position.z = lerp(old.position.z, 0.95, dt * 3); old.rotation.z = -old.position.x / RAD; if (Math.abs(old.position.x) > 3.4) { travel = 0; old.visible = false; } }
    if (phase === 'on') {
      if (held && ground(ptr.x, ptr.y, G)) { G.add(grab); neu.position.x = lerp(neu.position.x, G.x, 0.4); neu.position.y = lerp(neu.position.y, Math.max(RAD, G.y), 0.4); neu.position.z = lerp(neu.position.z, 0.42, 0.25); neu.rotation.set(lerp(neu.rotation.x, 0, 0.2), lerp(neu.rotation.y, 0, 0.2), -(neu.position.x - home) / RAD * 0.9); }
      else if (neu.position.x < home - 0.02) { neu.position.x = lerp(neu.position.x, home, dt * 5); neu.position.y = lerp(neu.position.y, RAD, dt * 8); }
      hub.getWorldPosition(V); if (Math.hypot(neu.position.x - V.x, neu.position.y - V.y) < 0.17) { hub.add(neu); neu.position.set(0, 0, 0.3); neu.rotation.set(0, 0, 0); held = null; ptr.down = false; sfx.cue('garage.wheel.on', { k: 1 }, () => { sfx.gin(); }); sfx.steel(); S.shake(0.02); nuts.forEach((n, i) => { hub.add(n.m); const a = nutAngle(i); n.m.position.set(Math.cos(a) * LUG, Math.sin(a) * LUG, 0.07); n.m.rotation.set(0, 0, 0); n.k = 0; n.fall = -1; }); setPhase('tight'); tell('Serre en croix, lâche dans le vert', 3); }
    }
    if (phase === 'tight' && neu.position.z > 0) neu.position.z = Math.max(0, neu.position.z - dt * 1.6); if (phase === 'tight') neu.rotation.z = Math.sin(t * 30) * wob * 0.05;
    for (const n of nuts) if (n.fall >= 0 && n.fall < 1) { n.fall = Math.min(1, n.fall + dt * 1.8); const k = n.fall, i = nuts.indexOf(n); n.m.position.set(lerp(n.v.x, 0.34 + Math.cos(i * 1.3) * 0.06, k), lerp(n.v.y, 0.035, k * k) + Math.sin(k * 3.14) * 0.12, lerp(n.v.z, 0.74 + Math.sin(i * 1.3) * 0.06, k)); n.m.rotation.set(k * 9 + 1.57 * k, k * 5, 0); if (n.fall >= 1) sfx.cue('garage.nut.drop', { k: 1 }, () => { sfx.steel(1); }); }
    if (phase === 'down' && pt > 1) { setPhase('go'); tell('Jërëjëf Modou !', 3); sfx.roll(); for (const f of [370, 466]) sfx.tone(f, f, 0.5, 0.12, 'square', 0.2); dust.burst(0.2, 0.05, 0.1, 40, 0.9, 1.4, 1.4); modou.h.hold = 'Celebrate'; modou.h.play('Celebrate', 0.2); modou.hands.down = 0; modou.hands.lean = 0; modou.hands.L = modou.hands.R = null; }
    if (phase === 'go') { const v = Math.min(5, pt * 2.4); car.position.x -= v * dt; hub.rotation.z += (v * dt) / RAD; car.position.y += Math.sin(t * 20) * 0.006; if (env.rnd() < dt * 20) dust.burst(car.position.x + 1.5, 0.06, 0.1, 3, 0.7, 0.8, 1.2); if (pt > 2.3) { finish(true); phase = 'end'; } }
    // the brace on its nut; what the finger should do
    const work = phase === 'loose' || phase === 'tight';
    if (work && cur >= 0) { nutAt(cur, nuts[cur].m.position.z); brace.position.copy(V); brace.rotation.z = -ang; nuts[cur].m.rotation.z = -ang; move(ring, V); ring.hidden = false; ring.classList.toggle('tight', phase === 'tight'); ring.style.setProperty('--k', String(clamp01(nuts[cur].k))); arrow.hidden = nuts[cur].k > 0.3 || (nuts.filter(n => n.off || n.done).length > 1 && phase === 'loose'); if (!arrow.hidden) { move(arrow, V); arrow.classList.toggle('back', phase === 'loose'); } } else { ring.hidden = arrow.hidden = true; if (!work) brace.visible = false; }
    if (on && !over && work && cur < 0) { const i = phase === 'loose' ? nuts.findIndex(n => !n.off) : last < 0 ? 0 : [2, 3, 1, 4].map(d => (last + d) % 5).find(j => !nuts[j].done) ?? -1; hint = i; dot.hidden = i < 0; if (i >= 0) move(dot, nutAt(i, 0.07)); } else dot.hidden = true;
    if (on && !over && !held && (phase === 'jack' || phase === 'off' || phase === 'on')) { swipe.hidden = false; const txt = phase === 'jack' ? 'Pompe !' : phase === 'off' ? '← Glisse la roue' : '← Glisse-la sur l’axe'; if (swipe.textContent !== txt) swipe.textContent = txt; if (phase === 'jack') V.set(0.9, 0.72, 0.3); else { (phase === 'off' ? old : neu).getWorldPosition(V); V.y += phase === 'off' ? 0 : 0.02; V.z += 0.15; } move(swipe, V); const sx = parseFloat(swipe.style.translate); if (sx > W - 160) swipe.style.translate = `${W - 160}px ${swipe.style.translate.split(' ')[1]}`; } else swipe.hidden = true;
    // Modou: at the jack's side, a hand on the tyre
    hub.getWorldPosition(P); const near = phase === 'off' || phase === 'on' ? 0.2 : 0, b = Math.sin(t * 2.2) * 0.02; modou.hands.L?.set(-0.42 - near, 0.62 + b, 0.3); modou.hands.R?.set(-0.36 - near, 0.34 - b, 0.34); modou.hands.nod = 0.2; modou.update(dt); riders.forEach((r, i) => { r.h.group.rotation.y = 0.1 - i * 0.4 + Math.sin(t * 0.7 + i * 2) * 0.35; r.hands.nod = 0.25 + Math.sin(t * 1.1 + i) * 0.1; if (phase !== 'end') r.update(dt); });
    dust.update(dt); spark.update(dt);
    // the camera: a step back to see the work, down on the knees for the nuts
    close = lerp(close, work && cur + pt > -1 && pt > 0.15 ? 1 : 0, 1 - Math.exp(-dt * 4.5)); const c = ease(close), gone = phase === 'go' || phase === 'end', A = gone ? (tall ? GO_T : GO) : tall ? WIDE_T : WIDE, B = tall ? NEAR_T : NEAR, L3 = (i: number, j: number) => lerp(A[i][j], B[i][j], c); cam.forEach((v, i) => { const w = i < 3 ? L3(0, i) : i < 6 ? L3(1, i - 3) : L3(2, 0); cam[i] = first ? w : lerp(v, w, gone ? 1 - Math.exp(-dt * 3) : 1); }); first = false; S.view([cam[0], cam[1] + lift * c, cam[2]], [cam[3], cam[4] + lift * c, cam[5]], cam[6]); S.frame(dt, 0.008);
    for (let i = pops.length - 1; i >= 0; i--) if ((pops[i].t -= dt) <= 0) { pops[i].el.remove(); pops.splice(i, 1); }
    if (sayT > 0 && (sayT -= dt) <= 0) eSay.textContent = '';
    if (on) { const l = Math.max(0, TIME - clockT); eT.textContent = String(Math.ceil(l)); clock.classList.toggle('late', l < 15); const tight = phase === 'tight' || phase === 'down' || phase === 'go' || phase === 'end'; eN.textContent = `${nuts.filter(n => (tight ? n.done : n.off)).length}/5`; eNl.textContent = tight ? 'écrous serrés' : 'écrous sortis'; if (l <= 0) finish(false); }
  };
  let tall = false, autoT = 0, first = true; const cam = [0, 0, 0, 0, 0, 0, 0];
  return {
    scene: S.scene, camera: S.camera, exposure: S.exposure,
    start() { on = true; pt = 1; sfx.place('garage.bed', 1, () => sfx.murmur(0.05)); tell('Le car rapide a crevé. Lève-le !', 2.4); }, update,
    layout(w, h) { W = w; H = h; tall = h > w; home = tall ? 0.98 : 1.42; if (phase !== 'on' && neu.parent !== hub) neu.position.x = home; S.size(w, h); },
    info: () => ({ t: clockT, step: phase, pumps, nuts: nuts.map(n => +n.k.toFixed(2)), cur, crossErr, badTight, perfect, pts: points, over, nutXY: nuts.map((_, i) => at(nutAt(i))), oldXY: at(old.getWorldPosition(new THREE.Vector3())), newXY: at(neu.getWorldPosition(new THREE.Vector3())), hubXY: at(hub.getWorldPosition(new THREE.Vector3())) }),
    auto() { if (!on || over) return; if ((autoT += 1) % 2) return; if (phase === 'jack') pump(); else if (phase === 'loose') { if (cur < 0) choose(nuts.findIndex(n => !n.off)); else turn(-0.45); } else if (phase === 'off') { S.scene.attach(old); old.position.x -= 0.35; old.position.z = 0.4; held = null; if (old.position.x < -0.6) { travel = 1; setPhase('on'); } } else if (phase === 'on') { held = null; hub.getWorldPosition(V); neu.position.lerp(V.setZ(0.4), 0.4); neu.rotation.set(0, 0, 0); } else if (phase === 'tight') { if (cur < 0) { choose(last < 0 ? 0 : [2, 3, 1, 4].map(d => (last + d) % 5).find(j => !nuts[j].done)!); } else if (nuts[cur].k > 0.8) finishNut(); else turn(0.45); } },
    dispose() { pad.removeEventListener('pointerdown', down); removeEventListener('pointermove', moveP); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); modou.dispose(); riders.forEach(r => r.dispose()); S.dispose(); },
  };
}
const WIDE = [[0.12, 1.02, 3.05], [0.1, 0.72, 0], [38]], NEAR = [[0.05, 0.6, 1.6], [0, 0.42, 0], [33]], WIDE_T = [[0.12, 1.3, 4.1], [0.12, 0.88, 0], [58]], GO = [[0.2, 1.3, 4.5], [-0.1, 1.0, 0], [40]], GO_T = [[0.1, 1.5, 4.9], [0, 1.1, 0], [60]], NEAR_T = [[0.02, 0.66, 1.9], [0, 0.44, 0], [44]];
