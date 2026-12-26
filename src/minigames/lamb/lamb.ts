import * as THREE from 'three';
import './lamb.css';
import { bodyReady, preloadBody } from '../../actors/humanoid';
import { rdaUrl } from '../../actors/rdaFlag';
import { loadCombatClips, type ClipId } from '../../lamb/combatClips';
import { loadWall } from '../crowdWall';
import { Set3, ease } from '../stage';
import type { StageEnv, StageGame } from '../types';
import type { Bone } from './body';
import { Brain } from './brain';
import { Contact } from './contact';
import { Fighter } from './fighter';
import { CHARM_ICON, Hud, type Btn } from './hud';
import { Pit, PIT_LOOKS } from './pit';
import { RIVALS, type Rival } from './rivals';
import { Fight, REST, type Charm, type Ev, type Intent, type Man, type ThrowId } from './rules';
import { PitSound, fetchPit } from './sound';
import { BLOOD, Mess } from './wounds';

let WALL: THREE.Texture | null = null;
export async function loadLamb(low: boolean): Promise<void> { fetchPit(); await Promise.all([loadWall().then(t => { WALL = t; }), loadCombatClips(), bodyReady('rda') ? true : preloadBody('rda', rdaUrl(low ? 'medium' : 'high', import.meta.env.BASE_URL))]); }

const THROW: Record<ThrowId, { name: string; a: ClipId; b: ClipId; gap: number; from: number; impact: number; end: number; /** How much higher than the clip he is carried. */ up?: number; /** He goes down past the winner, not away from him. */ past?: boolean }> = {
  croc: { name: 'Croc-en-jambe', a: 'trip_a', b: 'trip_b', gap: 0.6, from: 0.5, impact: 1.5, end: 2.9 },
  balai: { name: 'Balayage', a: 'trip_a', b: 'trip_b', gap: 0.6, from: 0.5, impact: 1.5, end: 2.9 },
  hanche: { name: 'Coup de hanche', a: 'hip_throw', b: 'hip_b', gap: 0.55, from: 0.45, impact: 1.7, end: 2.9 },
  souleve: { name: 'Soulevé de terre', a: 'hip_throw', b: 'hip_b', gap: 0.5, from: 0.3, impact: 1.7, end: 2.9, up: 0.34 },
  ramene: { name: 'Ramené au sable', a: 'push_a', b: 'fall_fwd', gap: 0.62, from: 0.3, impact: 1.0, end: 2.2, past: true },
};
const CHARMS: Record<Charm, { name: string; line: string }> = { souffle: { name: 'Safara du souffle', line: 'Une fois : ton souffle revient d’un coup.' }, racine: { name: 'Ceinture des racines', line: 'Une fois : tu tiens debout quand tu devais tomber.' }, oeil: { name: 'L’œil du marabout', line: 'Une fois : le temps ralentit, tu vois tout venir.' } };
/** The parts of a lying man that take room on the ground, and how much. */
const LYING: readonly (readonly [Bone, Bone, number])[] = [['hips', 'neck', 0.36], ['thighL', 'footL', 0.22], ['thighR', 'footR', 0.22]];
const LIMBS: readonly Bone[] = ['head', 'handL', 'handR', 'footL', 'footR', 'hips'];
const UV = Array.from({ length: 8 }, () => new THREE.Vector2());
/** What the falling shot must keep in the picture: true is the beaten man. */
const WHOLE: readonly (readonly [boolean, Bone])[] = [[true, 'head'], [true, 'footL'], [true, 'footR'], [true, 'handL'], [true, 'handR'], [true, 'hips'], [false, 'hips'], [false, 'head']];
type Mode = 'idle' | 'verdict' | 'card' | 'walk' | 'bakk' | 'face' | 'fight' | 'down' | 'done';
const V = new THREE.Vector3(), W = new THREE.Vector3(), H = new THREE.Vector3(), clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const F0 = (n: number) => n.toLocaleString('fr-FR').replace(/\u202f/g, ' ');

export function lamb(env: StageEnv): StageGame {
  const live = env.live, J = env.juice, rung = live ? 0 : Math.max(0, env.memory.get('rung')), crown = Math.max(0, rung - RIVALS.length + 1), R: Rival = live ? { ...RIVALS[live.body % RIVALS.length], name: live.foe, nick: '', bpm: 112, place: 1, taunt: 'Bëre !' } : rung < RIVALS.length ? RIVALS[rung] : RIVALS[(rung * 5) % (RIVALS.length - 1) + 1];
  const me0 = { skin: 0x4a2c1c, heavy: false, cloth: 0xf0e6d2, trim: rung > 4 ? 0xd9a032 : 0x1f6b45, short: 0x16181f, rank: Math.min(4, Math.floor(rung / 2)), seed: 5 };
  const qp = import.meta.env.DEV ? new URLSearchParams(location.search).get('place') : null, PLACE = (qp ? +qp : R.place) as 0 | 1 | 2; const set = new Set3(PIT_LOOKS[PLACE], env.quality, 9.5); set.juice = J; const key = new THREE.DirectionalLight(PLACE === 2 ? 0xffc48a : 0xffd2a0, PLACE === 2 ? 3.4 : 2.9); set.scene.add(key, key.target); const pit = new Pit(set.scene, PLACE, env.quality, 0xe8dcc0, WALL), mess = new Mess(set.scene);
  const A = new Fighter(set.scene, me0), B = new Fighter(set.scene, R); A.id = 0; B.id = 1; A.foe = B; B.foe = A; const both = [A, B] as const, touch = new Contact(set.scene, [A.body, B.body]);
  const f = live ? new Fight({}, {}, 1) : new Fight({ str: 1 + 0.025 * Math.min(rung, 8), charm: null }, { ...R.man, str: (R.man.str ?? 1) * (1 + 0.05 * crown), vit: (R.man.vit ?? 100) }, Math.floor(env.rnd() * 1e9)); f.bpm = R.bpm; if (live) live.take(f);
  const brain = new Brain(f, f.m[1], R.n), snd = new PitSound(env.sfx); let close: { p: [number, number, number]; t: [number, number, number] } | null = null, frozen = false, verdict: 0 | 1 | null = null, mode: Mode = 'idle', mt = 0, acc = 0, hype = 0.1, portrait = false, aspect = 2, evn = 0, seen = 0, dead = false, ended = false;
  const hud = new Hud(env.ui, live ? { name: live.name, line: 'en direct' } : { name: 'Toi', line: env.memory.get('v') ? `${env.memory.get('v')} V, ${env.memory.get('d')} D` : 'premier combat' }, { name: R.name, nick: R.nick }, () => (rung < 3 ? 1 : 0)); hud.show(false); hud.el.classList.add('pre'); BLOOD.value = env.memory.get('blood') === 1 ? 1 : 0;
  const pan = (i: number) => ({ pan: i ? 0.35 : -0.35, me: i === 0 }); const stat = { hits: 0, perfect: 0, near: 0, thr: 0 }; for (const [i, F] of both.entries()) F.body.onStep = (x, z, k) => { snd.step('step.sand', k, pan(i)); if (k > 0.35) mess.dust(x, 0, z, k > 0.7 ? 2 : 1, 0.35 * k); if (i === 0 && k > 0.8) mess.stain(x, z, 0.2); };
  for (const X of both) X.onHeave = k => { if (Math.random() < 0.7) snd.strain('heave.voice', X.dress.heavy ? 0.8 : 1, pan(X.id)); snd.step('heave.feet', 1, pan(X.id)); const p = X.body.g.position; mess.dust(p.x, 0, p.z, 3, 0.6 * k); J.shake(0.05 * k); };
  // ------------------------------------------------------------------ the camera: low, close, on the side; it turns with them and comes in when they hold
  const LIMIT = 4.85; const cam = { p: new THREE.Vector3(0, 1.2, 5), t: new THREE.Vector3(0, 1, 0), fov: 34, wp: new THREE.Vector3(), wt: new THREE.Vector3(), wf: 34, k: 4 }; let orbit = 0, drift = 0; const was = { x: 0, z: 0 };
  const shoot = (back: number, side: number, h: number, look: number, fov: number, k: number) => { const c = Math.cos(f.ang + orbit), s = Math.sin(f.ang + orbit), fx = s, fz = -c; cam.wt.set(f.cx, look, f.cz); cam.wp.set(f.cx - fx * back - c * side, h, f.cz - fz * back - s * side); cam.wf = fov; cam.k = k;
    // never over the sandbags: it stays on the sand and opens its angle instead
    const dx = cam.wp.x - f.cx, dz = cam.wp.z - f.cz; if (Math.hypot(cam.wp.x, cam.wp.z) > LIMIT && Math.hypot(f.cx, f.cz) < LIMIT) { let u = 1; for (; u > 0.3; u -= 0.02) if (Math.hypot(f.cx + dx * u, f.cz + dz * u) <= LIMIT) break; cam.wp.x = f.cx + dx * u; cam.wp.z = f.cz + dz * u; cam.wf = Math.min(66, 2 * Math.atan(Math.tan(fov * Math.PI / 360) / Math.max(0.3, u)) * 180 / Math.PI); } };
  /** Turns and opens the wanted picture until every joint of both men is inside it, heads and lifted hands too: above the buttons on a phone held upright. */
  const FW = new THREE.Vector3(), RT = new THREE.Vector3(), UP = new THREE.Vector3(), JP = new THREE.Vector3(); const whole = (p: boolean) => {
    FW.copy(cam.wt).sub(cam.wp); const far = FW.length(); FW.divideScalar(far); RT.set(-FW.z, 0, FW.x).normalize(); UP.crossVectors(RT, FW); let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (const F of both) for (const b of LIMBS) { F.body.point(b, JP).sub(cam.wp); const z = Math.max(0.8, JP.dot(FW)), x = JP.dot(RT) / z, y = JP.dot(UP) / z, m = (b === 'head' ? 0.2 : 0.14) / z; x0 = Math.min(x0, x - m); x1 = Math.max(x1, x + m); y0 = Math.min(y0, y - m); y1 = Math.max(y1, y + m); }
    const hw = (x1 - x0) / 2, hh = (y1 - y0) / 2, tan = Math.max(hw / aspect, hh / (p ? 0.43 : 0.84), Math.tan(cam.wf * Math.PI / 360) * (p ? 0.94 : 1)); cam.wf = Math.min(p ? 74 : 60, 2 * Math.atan(tan) * 180 / Math.PI); if (p) cam.wt.addScaledVector(RT, (x0 + x1) / 2 * far).addScaledVector(UP, (y1 - tan * 0.5) * far); else cam.wt.addScaledVector(UP, Math.max(0, y1 - tan * 0.56) * far);
  };
  const frame = () => {
    const real = J.real, cl = f.phase === 'clinch', te = f.phase === 'teeter'; if (mode === 'fight') { drift += real; const w = cl || te ? 0.2 * Math.sin(drift * 0.55) : 0.07 * Math.sin(drift * 0.4); orbit += (w - orbit) * Math.min(1, real * 1.4); }
    if (mode === 'fight') { const p = portrait, d = clamp((f.dist - 1.1) / 1.6); if (te) shoot(p ? 3.5 : 3.0, p ? 1.2 : 0.55, 0.72, p ? 0.8 : 1.12, 33, 5); else if (cl) shoot(p ? 3.9 : 3.3, p ? 1.5 : 0.7, 0.95, p ? 0.78 : 1.1, p ? 36 : 34, 3.2); else shoot(p ? 4.1 + 0.9 * d : 3.2 + 0.9 * d, p ? 2.0 : 0.75, 1.12, p ? 0.78 : 1.0, p ? 42 : 34, 3);
      whole(p); }
    // a push carries the picture with it: held upright, a phone has no room beside the men
    { const x = f.cx - was.x, z = f.cz - was.z, m = Math.hypot(x, z); if (portrait && mode === 'fight' && m < 0.4) { const u = 0.75; cam.p.x += x * u; cam.p.z += z * u; cam.t.x += x * u; cam.t.z += z * u; } was.x = f.cx; was.z = f.cz; }
    const k = 1 - Math.exp(-real * cam.k); cam.p.lerp(cam.wp, k); cam.t.lerp(cam.wt, k); cam.fov += (cam.wf - cam.fov) * k; set.view([cam.p.x, cam.p.y, cam.p.z], [cam.t.x, cam.t.y, cam.t.z], cam.fov); set.frame(real, 0.02);
    // a light goes with the camera, high on its left: faces and muscles always read, the sun and the torches do the edges
    if (close) { set.camera.position.set(...close.p); set.camera.lookAt(...close.t); set.camera.fov = 26; set.camera.updateProjectionMatrix(); } const cp = set.camera.position; key.target.position.set(f.cx, 1, f.cz); W.copy(cp).sub(key.target.position).setY(0).normalize(); key.position.set(f.cx + W.x * 3 + W.z * 2.6, 4.2, f.cz + W.z * 3 - W.x * 2.6); key.target.updateMatrixWorld();
  };
  const cut = () => { cam.p.copy(cam.wp); cam.t.copy(cam.wt); cam.fov = cam.wf; };
  const at = (F: Fighter, n: 'head' | 'chest' | 'hips' = 'head') => F.body.point(n, H); const xy = (p: THREE.Vector3) => { V.copy(p).project(set.camera); return { x: (V.x * 0.5 + 0.5) * innerWidth, y: (-V.y * 0.5 + 0.5) * innerHeight }; };
  const word = (t: string, F: Fighter, cls = '', up = 0.35) => { const p = at(F); p.y += up; const q = xy(p); J.word(t, { x: clamp(q.x, 90, innerWidth - 90), y: clamp(q.y, 86, innerHeight - 120), cls }); };

  // ------------------------------------------------------------------ what happened: seen, heard, felt
  function onEv(e: Ev) {
    const F = 'by' in e && e.by !== null ? both[e.by] : 'who' in e ? both[e.who] : A, O = F === A ? B : A, mine = F === A, P = pan(F.id), c = Math.cos(f.ang) * (F === A ? 1 : -1), s = Math.sin(f.ang) * (F === A ? 1 : -1);
    switch (e.k) {
      case 'swing': snd.swish(`whoosh.${e.act}`, e.act === 'heavy' ? 1 : 0.4, P); if (e.act === 'heavy') snd.grunt('effort.strike', 0.6, F.dress.heavy ? 0.82 : 1); break;
      case 'cock': snd.breath('breath.wind', 1, P); if (!mine) snd.strain('effort.cock', 0.9, P); break;
      case 'reach': snd.swish('whoosh.grab', 0.2, P); mess.dust(f.cx, 0, f.cz, 1, 0.4); break;
      case 'feint': snd.swish('whoosh.feint', 0.1, P); if (mine && brain.bites) { word('Feinte !', A, 'good'); } brain.bites = 0; break;
      case 'hit': {
        const big = e.act === 'heavy', k = clamp(e.dmg / 17, 0.22, 1); snd.hit(`hit.${e.act}`, k, pan(O.id)); O.struck(e.act, e.hand, big ? 1 : e.act === 'hook' ? 0.62 : e.act === 'body' ? 0.4 : 0.34); if (k > 0.35) snd.grunt('hurt.voice', k, O.dress.heavy ? 0.8 : 1, pan(O.id)); O.wound(e.where, e.dmg, f.m[O.id]);
        J.hitStop(big ? 0.11 : e.act === 'hook' ? 0.07 : 0.035); J.shake(big ? 0.5 : e.act === 'hook' ? 0.28 : 0.12); J.punch((mine ? 1 : -1) * (big ? 0.09 : 0.035)); J.buzz(big ? 'hit' : 'tick'); if (big) J.zoom(-2.4);
        const p = e.act === 'body' ? at(O, 'chest') : at(O); p.y += e.act === 'body' ? -0.1 : 0.08; mess.spray(p, c, s, big ? 14 : e.act === 'hook' ? 8 : 4, false, big ? 1.2 : 0.7); if (e.where !== 'ribs' && (f.m[O.id].eye[e.where] > 0.28 || big)) mess.spray(p, c, s, big ? 16 : 7, true, big ? 1.2 : 0.8);
        if (mine) { stat.hits++; if (e.counter && big) word('Contre !', O, 'big'); else if (e.beat && e.act !== 'jab') word('En rythme !', O, 'good'); } else if (big) J.flash('rgba(150,12,8,.32)'); if (e.cut) { word(e.where === 'L' ? 'Œil gauche touché' : 'Œil droit touché', O, mine ? 'good' : 'bad', 0.5); snd.tell('hit.cut', { k: 1, ...pan(O.id) }); snd.shot('cut', 'ooh', 0.7); }
        hype = Math.min(1, hype + k * 0.13); if (big) pit.crowd.burst(0.45, mine ? 0 : 1); break;
      }
      case 'block': snd.block(e.broke ? 'block.broken' : e.act === 'heavy' ? 'block.heavy' : 'block.light', e.act === 'heavy' ? 1 : 0.4, pan(O.id)); J.shake(e.act === 'heavy' ? 0.3 : 0.08); J.hitStop(e.act === 'heavy' ? 0.05 : 0.02); O.body.jolt({ hip: [0, 0.4, -0.9], pitch: 1.2 }); if (e.broke) { word('Garde brisée !', O, mine ? 'big' : 'bad'); J.slow(0.4, 0.35); } break;
      case 'parry': snd.parry(P); J.hitStop(0.07); J.slow(0.35, 0.45); J.buzz('hit'); word(mine ? 'Paré !' : 'Il pare', F, mine ? 'good' : ''); O.body.jolt({ twist: 6, hip: [0, 0, -0.8], pitch: 2 }); if (mine) { stat.perfect++; hype += 0.08; } break;
      case 'slipped': if (e.perfect) { J.slow(0.28, 0.55); J.zoom(-2); } snd.swish(e.perfect ? 'slip.perfect' : 'slip', 1, P); if (mine) { J.buzz('tick'); word(e.perfect ? 'Esquive parfaite !' : 'Esquivé', A, e.perfect ? 'big' : 'good'); if (e.perfect) { stat.perfect++; snd.shot('slip', 'ooh', 0.6); hype += 0.12; } } break;
      case 'miss': if (e.close && mine === false) J.shake(0.06); break;
      case 'stuffed': word(mine ? 'Arrêté net !' : 'Il t’arrête', O, mine ? 'good' : 'bad'); J.hitStop(0.08); break;
      case 'iron': word(mine ? 'Tu serres les dents' : 'Il serre les dents', F); snd.grunt('stuffed.voice', 1, 0.8); break;
      case 'clinch': snd.grab('clinch.lock'); J.hitStop(0.07); J.shake(0.35); J.buzz('hit'); mess.dust(f.cx, 0, f.cz, 5, 0.9); mess.spray(at(O, 'chest'), 0, 0, 8, false, 0.6); for (const X of both) X.body.jolt({ hip: [0, 0.8, 0.9], pitch: 2.4 }); snd.shot('clinch', 'cheer1', 0.4); hype += 0.08; if (seen < 2) hud.call('Corps à corps !'); break;
      case 'groggy': J.slow(0.3, 0.7); J.shake(0.3); snd.tell('groggy', { k: 1, ...P }); snd.shot('groggy', 'cheer2', 0.8); word(mine ? 'Tu vacilles !' : 'Il est sonné !', F, mine ? 'bad' : 'big'); if (!mine) hud.call('Saisis-le !', 1.8); hype += 0.25; break;
      case 'gasp': snd.breath('breath.gone', 2, P); word(mine ? 'À bout de souffle' : 'Il n’a plus de souffle', F, mine ? 'bad' : 'good'); break;
      case 'regrip': snd.grab('grip.better', e.level, P); if (mine) word(e.level > 0.65 ? 'Le ngemb !' : 'Meilleure prise', A, 'good'); break;
      case 'try': snd.strain('throw.try', F.dress.heavy ? 0.8 : 1, P); J.shake(0.1); if (!mine) { hud.arrow(-e.dir.x || 0, e.dir.y, 'him'); if (seen < 4) hud.tip('Ancre-toi !'); } else stat.thr++; break;
      case 'near': word(mine ? 'Presque !' : 'Il t’ébranle', O, mine ? 'good' : 'bad'); J.shake(0.3); J.slow(0.5, 0.35); O.body.jolt({ hip: [0, -0.4, -1.4], pitch: -3 }); mess.dust(f.cx, 0, f.cz, 4, 0.8); snd.shot('near', 'ooh', 0.8); hype += 0.12; if (mine) stat.near++; hud.arrow(0, 0); break;
      case 'countered': word(F === A ? 'Il s’est jeté : à toi !' : 'Il a tenu !', F, F === A ? 'big' : 'bad'); J.hitStop(0.06); J.shake(0.25); hud.arrow(0, 0); break;
      case 'teeter': { const me = e.who === 0; J.slow(0.42, 2.4); J.zoom(-3); J.buzz('big'); snd.heart(); snd.shot('teeter', 'ooh', 0.9, 0); hud.call(me ? 'Résiste !' : 'Pousse !', 2); if (me) hud.arrow(-e.dir.x, -e.dir.y, 'me'); else hud.arrow(-e.dir.x, e.dir.y, 'go'); pit.crowd.burst(0.7); hype = Math.min(1, hype + 0.3); break; }
      case 'saved': hud.arrow(0, 0); J.slow(1, 0.01); J.shake(0.4); snd.shot('saved', 'cheerBig', 0.8, 0); word(e.charm ? 'Les racines tiennent !' : e.who === 0 ? 'Tu tiens debout !' : 'Il tient !', F, e.who === 0 ? 'big' : 'bad'); mess.dust(f.cx, 0, f.cz, 8, 1.1); hype = 1; break;
      case 'wall': snd.block('wall.back', 1, P); J.shake(0.25); word(mine ? 'Dos au mur' : 'Il est au mur', F, mine ? 'bad' : 'good'); mess.dust(f.cx, 0.2, f.cz, 5, 0.8); break;
      case 'break': hud.call('Séparez-vous !'); snd.shot('whistle.break', 'whistle', 0.7, 0); break;
      case 'fire': if (mine) { hud.call('Le géew est à toi !', 1.8); J.flash('rgba(255,170,40,.28)'); } snd.shot('fire.ululation', 'ululation', 0.7, 0); snd.shot('fire', 'cheer2', 0.7, 0); pit.crowd.burst(1, mine ? 0 : 1); hype = 1; break;
      case 'charm': if (mine) { J.flash('rgba(120,220,160,.25)'); snd.tell('charm', { k: 1 }, () => { env.sfx.kora(9); env.sfx.kora(12, 0.12); }); } else word('Son gris-gris !', B, 'bad'); break;
      case 'fall': fall(e.id, e.who); break;
      case 'time': { mode = 'verdict'; mt = 0; verdict = e.winner; hud.show(false); hud.arrow(0, 0); hud.tip(null); snd.shot('whistle.end', 'whistle', 0.9, 0); snd.shot('verdict', 'cheerBig', 0.8, 0); hud.big(e.winner === 0 ? 'Gagné !' : e.winner === 1 ? 'Perdu' : 'Match nul', 'Aux points'); pit.crowd.burst(1.6, e.winner === 1 ? 1 : 0); break; }
    }
  }
  // ------------------------------------------------------------------ the fall
  let fl: { id: ThrowId; who: 0 | 1; t: number; hit: boolean } | null = null;
  function fall(id: ThrowId, who: 0 | 1) {
    const T = THROW[id], win = both[1 - who as 0 | 1], los = both[who], sg = win === A ? 1 : -1, c = Math.cos(f.ang) * sg, s = Math.sin(f.ang) * sg; mode = 'down'; mt = 0; fl = { id, who, t: T.from, hit: false }; hud.arrow(0, 0); hud.tip(null); hud.call('', 0.01); hud.show(false);
    win.body.g.position.set(f.cx - c * T.gap / 2, 0, f.cz - s * T.gap / 2); los.body.g.position.set(f.cx + c * T.gap / 2, 0, f.cz + s * T.gap / 2); for (const X of both) { X.body.hands.wL = X.body.hands.wR = 0; } win.body.clip(T.a, { from: T.from, to: T.end, fade: 0.16 }); los.body.clip(T.b, { from: T.from, to: T.end, fade: 0.16 }); J.slow(0.5, 0.9); snd.grunt(`throw.voice.${id}`, 1, 0.8, pan(win.id)); orbit = 0; los.down = true;
  }
  function downStep(dt: number) {
    mt += J.real; const x = fl!; x.t += dt; const T = THROW[x.id], L = both[x.who], Wn = both[1 - x.who as 0 | 1];
    if (!x.hit && x.t > T.impact - 0.42 && x.t < T.impact - 0.36) J.slow(0.22, 1.1);
    if (T.up) { const u = clamp((x.t - T.from - 0.25) / (T.impact - T.from - 0.25)); L.body.g.position.y = T.up * Math.sin(u * Math.PI) * (x.hit ? 0 : 1); Wn.body.g.position.y = 0; }
    if (!x.hit && x.t >= T.impact) { x.hit = true; const p = L.body.point('chest', W); snd.fall(`fall.${x.id}`, pan(x.who)); J.hitStop(0.16); J.shake(0.95); J.buzz('big'); J.slow(0.3, 1.2); mess.dust(p.x, 0, p.z, 14, 1.8); mess.dust(p.x, 0, p.z, 5, 0.8); L.skin.sand = Math.min(1, L.skin.sand + 0.45); mess.stain(p.x, p.z, 0.9); if (f.m[x.who].vit < 60) { mess.stain(p.x + 0.1, p.z - 0.1, 0.35, true); mess.spray(L.body.point('head', W), 0, 0, 10, true, 0.7); } snd.drums('fete', 138); snd.shot('fall', 'cheerBig', 1, 0); snd.shot('fall.ululation', 'ululation', 0.8, 0); hype = 1; pit.crowd.burst(3, x.who === 1 ? 0 : 1); pit.crowd.burst(0.8); mt = 0; hud.big(x.who === 1 ? 'Daan na !' : 'À terre…', THROW[x.id].name); }
    if (x.hit && mt > 2.0 && Wn.body.clipLeft < 0.05 && !dead) { dead = true; Wn.body.clip('victory', { from: 0.35, to: 2.3, fade: 0.4, loop: true }); }
    // the winner steps clear of the man on the ground instead of standing in him
    if (x.hit && mt > 0.35) { const g = Wn.body.g.position; for (const S of ['footL', 'footR'] as const) { const q = Wn.body.point(S, W); for (const [a, b, r] of LYING) { L.body.point(a, V); L.body.point(b, H).sub(V).setY(0); const u = clamp(((q.x - V.x) * H.x + (q.z - V.z) * H.z) / Math.max(1e-4, H.x * H.x + H.z * H.z)), ex = q.x - V.x - H.x * u, ez = q.z - V.z - H.z * u, d = Math.hypot(ex, ez), over = r - d; if (over > 0) { const bx = g.x - V.x - H.x * u, bz = g.z - V.z - H.z * u, m = Math.hypot(bx, bz) || 1, w = Math.min(over, J.real * 0.9); g.x += bx / m * w; g.z += bz / m * w; } } } }
    // the camera swings to the beaten man's side, so he lies toward us with the winner standing behind, and it keeps both whole in the picture whichever way the phone is held
    orbit += (((x.hit ? Math.min(portrait ? 1.05 : 0.8, 0.12 + mt * (portrait ? 0.55 : 0.2)) : portrait ? 0.3 : 0.06) * (x.who === 1 ? -1 : 1) * (T.past ? -1 : 1)) - orbit) * Math.min(1, J.real * 3); const c = Math.cos(f.ang + orbit), s = Math.sin(f.ang + orbit); let lo = 9, hi = -9, dl = 0; for (const [i, [X, b]] of WHOLE.entries()) { const q = (X ? L : Wn).body.point(b, W), u = UV[i].x = q.x * c + q.z * s; lo = Math.min(lo, u); hi = Math.max(hi, u); dl += UV[i].y = -q.x * s + q.z * c; }
    const mid = (lo + hi) / 2, dep = dl / WHOLE.length, k = Math.min(1, J.real * 3.2); f.cx += (mid * c - dep * s - f.cx) * k; f.cz += (mid * s + dep * c - f.cz) * k; const fov = portrait ? 46 : 40, tan = Math.tan(fov * Math.PI / 360) * set.camera.aspect, need = UV.reduce((m, q) => Math.max(m, (Math.abs(q.x - mid) + 0.24) / tan + q.y - dep), 0), st = x.hit ? Math.max(0, mt - 1.6) : 0; shoot(Math.max(portrait ? 3.6 : 3.1, need) + Math.min(0.9, st * 0.4), 0, x.hit ? Math.min(portrait ? 1.7 : 1.05, 0.55 + mt * (portrait ? 0.5 : 0.2)) : 0.75, x.hit ? 0.5 + Math.min(0.5, st * 0.3) : 0.85, fov, 3.8);
    { const b = Math.hypot(cam.wp.x - f.cx, cam.wp.z - f.cz), wide = UV.reduce((m, q) => Math.max(m, (Math.abs(q.x - mid) + 0.22) / Math.max(0.6, b - q.y + dep)), 0) / set.camera.aspect; cam.wf = clamp(2 * Math.atan(wide) * 180 / Math.PI, 36, 76); }
    if (x.hit && mt > 5.2) over(1 - x.who as 0 | 1, x.id);
  }
  function over(w: 0 | 1 | null, how: ThrowId | 'time') {
    if (ended) return; if (live) { ended = true; mode = 'done'; hud.show(false); live.over(); return; } ended = true; mode = 'done'; hud.show(false); const [a, b] = f.m, won = w === 0, mem = env.memory, style = stat.perfect * 60 + stat.near * 25 + a.saves * 80 + Math.round(a.vit * 2) + Math.round(Math.max(0, f.clock) * 3), pts = Math.round((won ? 600 + 250 * rung : 0) + (won ? style : style * 0.35) + stat.hits * 6);
    mem.set('n', mem.get('n') + 1); if (won) { mem.set('v', mem.get('v') + 1); mem.set('rung', rung + 1); } else mem.set('d', mem.get('d') + 1); const next = won ? RIVALS[rung + 1] : null, purse = won ? Math.round(R.purse * (1 + 0.5 * crown)) : 0; if (!won) mem.set('grudge', 1);
    env.end({ score: won ? clamp(0.62 + 0.0004 * style, 0.65, 1) : w === null ? 0.4 : clamp(0.1 + (1 - Math.max(0, b.vit) / b.vit0) * 0.24, 0, 0.34), points: pts, again: won ? (next ? 'Combat suivant' : 'Défendre la couronne') : 'Revanche', head: won ? 'Victoire' : w === null ? 'Match nul' : 'Défaite', line: won ? (rung + 1 === RIVALS.length ? 'Tu es le roi du géew. Tout Dakar crie ton nom.' : next ? `${R.name} est au sol. ${next.name} t’attend.` : `${R.name} est au sol. Ta couronne tient.`) : w === null ? 'L’arbitre ne peut pas vous départager.' : `${R.name} t’a mis au sable. Il t’attend.`,
      rows: [['Comment', how === 'time' ? 'Décision au temps' : THROW[how].name], ['Durée', `${Math.max(1, Math.round(100 - f.clock))} s`], ['Coups portés', String(stat.hits)], ['Parades et esquives parfaites', String(stat.perfect)], ['Bilan', `${mem.get('v')} V, ${mem.get('d')} D`]], ...(purse ? { prize: purse, prizeLabel: 'Bourse' } : {}) });
  }

  // ------------------------------------------------------------------ before the fight
  let panel: HTMLElement | null = null, bk = { n: 0, good: 0, last: -9, from: 0 }; const BAKK = 8;
  function card() {
    mode = 'card'; const chosen = { c: (['souffle', 'racine', 'oeil'] as const)[env.memory.get('charm') % 3] as Charm, blood: env.memory.get('blood') }; panel = document.createElement('div'); panel.className = 'lp-card';
    const line = (id: Charm) => `<button data-c="${id}" aria-pressed="${id === chosen.c}"><svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${CHARM_ICON[id]}</svg><b>${CHARMS[id].name}</b><small>${CHARMS[id].line}</small></button>`;
    const go = () => { env.memory.set('charm', ['souffle', 'racine', 'oeil'].indexOf(chosen.c)); f.m[0].charm = chosen.c; panel!.remove(); panel = null; hud.charm(chosen.c === 'racine' ? null : chosen.c); walk(); };
    panel.innerHTML = `<div class="lp-sheet"><header><small>${rung < RIVALS.length ? `Combat ${rung + 1} sur ${RIVALS.length}` : `Défense de couronne ${crown}`}</small><h2>${R.name}</h2><p>${R.nick}, de ${R.from}. Bourse : <b>${F0(Math.round(R.purse * (1 + 0.5 * crown)))} F</b></p></header><p class="lp-key">${R.key}</p><h3>Le marabout t’a préparé un gris-gris</h3><div class="lp-charms">${(['souffle', 'racine', 'oeil'] as Charm[]).map(line).join('')}</div>
      <footer>${chosen.blood ? `<button class="lp-blood" role="switch" aria-checked="${chosen.blood === 1}"><i></i><span>Sang</span></button><button class="mg-go lp-go">Au combat</button>` : '<button class="mg-go lp-red" data-red="1">Avec le sang</button><button class="mg-go" data-red="2">Sans le sang</button>'}</footer></div>`; env.ui.appendChild(panel);
    panel.querySelectorAll<HTMLButtonElement>('[data-c]').forEach(b => { b.onclick = () => { chosen.c = b.dataset.c as Charm; panel!.querySelectorAll('[data-c]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); env.sfx.tan(); }; }); const bl = panel.querySelector<HTMLButtonElement>('.lp-blood'); if (bl) bl.onclick = () => { chosen.blood = chosen.blood === 1 ? 2 : 1; env.memory.set('blood', chosen.blood); BLOOD.value = chosen.blood === 1 ? 1 : 0; bl.setAttribute('aria-checked', String(chosen.blood === 1)); env.sfx.tan(); };
    const pg = panel.querySelector<HTMLButtonElement>('.lp-go'); if (pg) pg.onclick = go; panel.querySelectorAll<HTMLButtonElement>('[data-red]').forEach(b => { b.onclick = () => { env.memory.set('blood', +b.dataset.red!); BLOOD.value = b.dataset.red === '1' ? 1 : 0; go(); }; }); panel.addEventListener('lp-go', go);
  }
  let skip: HTMLButtonElement | null = null; const skipper = (f0: () => void, t = 'Passer') => { skip?.remove(); skip = document.createElement('button'); skip.className = 'lp-skip'; skip.textContent = t; skip.onclick = () => { skip?.remove(); skip = null; f0(); }; env.ui.appendChild(skip); };
  function walk() { mode = 'walk'; mt = 0; hype = 0.45; snd.drums('entrance', 120); A.body.pose('stand', 7); f.dist = 3.2; f.ang = 0; pit.crowd.burst(0.6, 0); hud.title('Toi', env.memory.get('v') ? `${env.memory.get('v')} victoires` : 'Ton premier combat'); skipper(bakk); }
  function bakk() { mode = 'bakk'; mt = 0; bk = { n: 0, good: 0, last: -9, from: 0 }; snd.drums('bakk', 132); hud.beats(BAKK, t => tapBakk(t)); hud.tip('Ton bàkk : tape sur le tambour'); skipper(face); A.body.pose('taunt', 10); }
  let bb = 0; function tapBakk(_: number) { if (bk.n >= BAKK) return; const fr = bb % 1, off = Math.min(fr, 1 - fr) * 60 / 132, b = Math.round(bb); if (b === bk.last) return; bk.last = b; bk.n++; const ok = off < 0.075, near = off < 0.14; if (near) { bk.good += ok ? 1 : 0.5; J.buzz('tick'); snd.tell(ok ? 'bakk.hit' : 'bakk.near', { k: ok ? 1 : 0.6 }, () => env.sfx.gin(0, 0.9)); hype = Math.min(1, hype + 0.07); J.word(ok ? 'Waaw !' : 'Bien', { y: innerHeight * 0.3, cls: ok ? 'good' : '' }); J.zoom(-0.8); } else { snd.tell('bakk.off', { k: 0.4 }, () => env.sfx.tan(0, 0.5)); } hud.beatHit(bk.n - 1, ok ? 2 : near ? 1 : 0); A.body.pose((['taunt', 'gather', 'armsUp', 'guard'] as const)[bk.n % 4], 22, bk.n % 2 ? 1 : -1); A.body.jolt({ hip: [0, -1.2, 0] }); mess.dust(A.body.g.position.x, 0, A.body.g.position.z, 3, 0.6); if (bk.n >= BAKK) setTimeout0 = 0.9; }
  let setTimeout0 = -1;
  function face() { skip?.remove(); skip = null; mode = 'face'; mt = 0; hud.beats(0); hud.tip(null); snd.drums('bout', R.bpm); if (!live) f.m[0].heat = Math.round(bk.good / BAKK * 70); f.dist = portrait ? 1.0 : 1.4; f.ang = 0; f.cx = f.cz = 0; for (const X of both) { X.body.clip('walk_fwd', { from: 0, to: 0.01 }); X.body.release(0.01); X.pose(f, 0); X.body.place(X.body.g.position.x, X.body.g.position.z, X.yaw); X.body.pose('stand', 8, 1, true); } hud.title(R.name, `« ${R.taunt} »`); shoot(portrait ? 3.6 : 2.5, 0, 1.55, 1.42, portrait ? 41 : 34, 3); cut(); }
  function fight() { mode = 'fight'; mt = 0; hud.show(true); hud.el.classList.remove('pre'); hud.call('Bëre !', 1.3); snd.shot('whistle.start', 'whistle', 0.9, 0); snd.shot('start', 'cheerBig', 0.7, 0); if (!live) { f.phase = 'stand'; f.begin(); f.dist = 2.4; } hype = 0.35; pit.crowd.burst(0.7); }

  // ------------------------------------------------------------------ the thumbs, made into wishes
  const buf: Record<Btn, number> = { strike: -9, guard: -9, grab: -9, slip: -9 }; let auto: (() => Intent) | null = null; const it: Intent = { ...REST };
  function wish(): Intent {
    if (auto) return auto(); const m = f.m[0], free = f.phase === 'clinch' ? !m.grip && m.exposed < 0.34 : m.act === 'free' && m.stun <= 0; it.x = hud.stick.x; it.y = hud.stick.y; it.guard = hud.take('guard'); for (const b of ['strike', 'grab', 'slip'] as const) { const d = hud.take(b); if (d && !held[b]) buf[b] = f.t; held[b] = d; } it.strike = held.strike || (free && f.t - buf.strike < 0.2); it.grab = f.t - buf.grab < (free ? 0.2 : 0.016); it.slip = f.t - buf.slip < (free ? 0.2 : 0.016); if (it.grab && free) buf.grab = -9; if (it.slip && free) buf.slip = -9; return it;
  }
  const held: Record<Btn, boolean> = { strike: false, guard: false, grab: false, slip: false }; hud.onCharm = () => { if (mode === 'fight' && f.useCharm(0)) hud.charm(null); };
  // ---- the first bouts teach, by doing, one thing at a time
  const teach = !live && env.memory.get('n') < 2 ? [
    { t: 'Frappe. Garde le bouton pour armer un gros coup.', ok: () => stat.hits > 2 }, { t: 'Il lève le poing ? Esquive, puis punis.', ok: () => stat.perfect > 0 || f.m[0].habit.slip > 0.6 }, { t: 'Il se protège ? Saisis-le.', ok: () => f.phase === 'clinch' }, { t: 'Pousse puis tire : il penche. Projette du côté doré.', ok: () => stat.thr > 1 } ] : []; let ti = 0;

  let airT = 2;
  const update = (dt: number) => {
    const real = J.real; hype = Math.max(mode === 'fight' ? 0.12 + 0.3 * (1 - f.m[0].vit / 100 * 0.5 - f.m[1].vit / f.m[1].vit0 * 0.5) : 0.1, hype - real * 0.05); const beat = snd.update(real, J.rate, hype); pit.beat = beat; pit.hype(mode === 'idle' || mode === 'card' ? 0.1 : hype); bb = beat;
    if (mode === 'idle' || mode === 'card') { mt += real; orbit = Math.sin(mt * 0.12) * 0.35; f.dist = 1.5; f.beat = beat; A.pose(f, dt); B.pose(f, dt); A.body.bounce = B.body.bounce = 1; shoot(portrait ? 4 : 3.2, mode === 'card' && !portrait ? 1.6 : 0.6, 1.05, portrait ? 0.7 : 1, 38, mt < 0.1 ? 60 : 2); }
    else if (mode === 'walk') {
      mt += real; const k = ease(mt / 5.2), z = 4.9 - 3.6 * k; A.body.g.position.set(Math.sin(k * 3) * 0.12, 0, z); A.body.g.rotation.y = Math.PI; if (mt - real < 0.02) { A.body.place(0, 4.9, Math.PI); A.body.clip('walk_fwd', { from: 0, to: 0.95, rate: 0.9, loop: false }); } if (!A.body.clipping || A.body.clipLeft < 0.03) A.body.clip('walk_fwd', { rate: 0.78, fade: 0.2 }); if (Math.floor(mt * 1.9) !== Math.floor((mt - real) * 1.9)) { snd.step('step.walkin', 1); mess.dust(A.body.g.position.x, 0, z, 2, 0.4); }
      B.body.place(0, -3.4, 0); B.body.pose('stand', 8); B.body.bounce = 0.5; const low = mt < 2.6; cam.wt.set(0, low ? 1.05 : 1.25, z - 0.2); cam.wp.set(low ? 0.9 : -1.1 + mt * 0.05, low ? 0.45 : 1.5, z - (low ? 2.5 : 2.1)); cam.wf = portrait ? 46 : 38; cam.k = 6; if (mt < 0.05 || (mt >= 2.6 && mt - real < 2.6)) cut(); if (mt > 5.4) { skip?.remove(); bakk(); }
    } else if (mode === 'bakk') { mt += real; A.body.release(0.3); A.body.g.position.set(0, 0, 1.2); A.body.g.rotation.y += Math.atan2(Math.sin(Math.PI * 0 - A.body.g.rotation.y), Math.cos(-A.body.g.rotation.y)) * Math.min(1, real * 5); A.body.bounce = 1; A.body.beat = beat; hud.beatAt(beat); cam.wt.set(0, 1.12, 1.2); const w = Math.sin(mt * 0.35) * 0.5; cam.wp.set(w * 2.2, 0.75, 1.2 + (portrait ? 3.6 : 3)); cam.wf = portrait ? 44 : 38; cam.k = 5; if (mt - real < 0.01) cut(); if (setTimeout0 > 0) { setTimeout0 -= real; if (setTimeout0 <= 0) face(); } else if (mt > 9.5) face(); }
    else if (mode === 'face') { mt += real; f.dist = (portrait ? 1.0 : 1.4) - 0.1 * ease(mt / 2); A.pose(f, 0); B.pose(f, 0); for (const X of both) { X.body.pose('stand', 7); X.body.g.position.y = 0; X.body.add.pitch = 0.1 + 0.05 * Math.sin(mt * 3 + X.id); } shoot((portrait ? 3.5 : 2.4) - mt * 0.12, 0.1, 1.5, portrait ? 1.3 : 1.42, portrait ? 41 : 34, 4); if (live ? live.clock() >= 0 : mt > 2.1) fight(); }
    else if (mode === 'fight') {
      if (live) { const w = wish(); if (live.tick(w)) it.grab = it.slip = false; if (live.alone() && !dead) { dead = true; mode = 'verdict'; mt = 0; verdict = 0; hud.show(false); hud.arrow(0, 0); hud.big('Gagné !', `${R.name} est parti`); } }
      else { acc += dt * (f.slowEye > 0 ? 0.55 : 1); const w = wish(); const n = Math.min(12, Math.floor(acc / (1 / 120))); for (let i = 0; i < n && !frozen && (f.phase === 'stand' || f.phase === 'clinch' || f.phase === 'teeter' || f.phase === 'break'); i++) { acc -= 1 / 120; f.step(1 / 120, w, brain.think(1 / 120)); if (i === 0) { it.grab = it.slip = false; } } f.beat = beat; }
      const was = f.phase; while (evn < f.ev.length) onEv(f.ev[evn++]); void was; if (f.phase === 'clinch' && seen % 2 === 0) seen++; else if (f.phase === 'stand' && seen % 2 === 1) seen++;
      if (mode === 'fight') { A.pose(f, dt); B.pose(f, dt); } A.skin.sweat = Math.min(1, 0.25 + (100 - f.clock) / 70 + 0.3 * A.body.effort); B.skin.sweat = Math.min(1, 0.25 + (100 - f.clock) / 70 + 0.3 * B.body.effort); hud.draw(f, real); if (mode === 'fight' && ti >= teach.length && f.phase !== 'clinch' && f.phase !== 'teeter') hud.tip(null); if (mode === 'fight' && ti < teach.length) { if (teach[ti].ok()) { ti++; env.sfx.good(ti); hud.tip(null); } else hud.tip(f.phase === 'clinch' && ti < 3 ? teach[3].t : teach[ti].t); }
      // his own breath, close: how much is left is heard before it is read
      if ((airT -= dt) <= 0) { const br = f.m[0].breath; airT = br > 55 ? 3 : br > 25 ? 2.3 : 1.7; snd.tell(br > 55 ? 'breath.calm' : br > 25 ? 'breath.work' : 'breath.spent', { k: br > 55 ? 0.4 : br > 25 ? 0.65 : 0.9, me: true }); }
      // drops from who is cut, on the sand they stand on
      if (Math.random() < dt * 1.6) for (const X of both) { const m = f.m[X.id]; if (Math.max(m.eye.L, m.eye.R) > 0.45 && Math.random() < 0.5) { mess.spray(at(X), 0, 0, 1, true, 0.15); } } if (f.phase === 'clinch' && Math.random() < dt * 2.5) mess.dust(f.cx, 0, f.cz, 1, 0.4);
    } else if (mode === 'down' && fl) downStep(dt); else if (mode === 'verdict') { mt += real; f.dist += (1.5 - f.dist) * Math.min(1, real * 3); for (const X of both) { X.pose(f, dt); X.body.hands.wL = X.body.hands.wR = 0; X.body.pose(verdict === X.id ? 'armsUp' : 'tired', 7); X.body.bounce = verdict === X.id ? 1 : 0; } shoot(portrait ? 4.4 : 3.3, 0.4, 1.2, 1.1, 38, 3); if (mt > 3.4) over(verdict, 'time'); }
    else if (mode === 'done') { orbit += real * 0.05; }
    A.update(dt); B.update(dt); touch.update(); mess.update(dt, set.camera); pit.update(real); frame();
  };
  if (import.meta.env.DEV) Object.assign(window, { __lamb: { f, A, B, set, cam, BLOOD, J, snapTo: (ph: 'clinch' | 'stand', o: Record<string, unknown> = {}) => { skip?.remove(); panel?.remove(); A.down = B.down = false; mode = 'fight'; hud.show(true); hud.el.classList.remove('pre'); f.phase = 'stand'; if (ph === 'clinch') f.enter(f.m[0]); Object.assign(f, o); evn = f.ev.length; }, hide: () => { hud.el.style.visibility = 'hidden'; }, close: (p: [number, number, number], t: [number, number, number]) => { close = { p, t }; }, freeze: (on: boolean) => { frozen = on; }, idle: () => { auto = () => ({ ...REST, x: 0, y: 0 }); }, doFall: (id: ThrowId, who: 0 | 1) => fall(id, who) } });
  return {
    scene: set.scene, camera: set.camera, exposure: set.exposure,
    start() { if (live) face(); else card(); }, update,
    layout(w, h) { aspect = w / h; portrait = aspect < 1; set.size(w, h); hud.el.classList.toggle('tall', portrait); },
    info: () => ({ mode, phase: f.phase, dist: +f.dist.toFixed(2), clock: +f.clock.toFixed(1), me: brief(f.m[0]), him: brief(f.m[1]), winner: f.winner, how: f.how, rung, rival: R.id }),
    auto() { if (mode === 'card') panel?.dispatchEvent(new Event('lp-go')); else if (mode === 'walk' && mt > 5.2) { skip?.remove(); bakk(); } else if (mode === 'bakk') { const fr = bb % 1; if (fr < 0.06 || fr > 0.94) tapBakk(0); } else if (mode === 'fight' && !auto) auto = player(f); },
    dispose() { for (const X of both) X.dispose(); snd.dispose(); hud.dispose(); touch.dispose(); skip?.remove(); panel?.remove(); pit.crowd.dispose(); set.dispose(); },
  };
}
const brief = (m: Man) => ({ vit: Math.round(m.vit), br: Math.round(m.breath), act: m.act, grip: m.grip, bal: [+m.bal.x.toFixed(2), +m.bal.y.toFixed(2)], hold: +m.hold.toFixed(2), eye: [+m.eye.L.toFixed(2), +m.eye.R.toFixed(2)] });
/** The checks' player: reads and answers like someone who has played ten bouts. */
function player(f: Fight): () => Intent { const N = RIVALS[4].n, b = new Brain(f, f.m[0], { ...N, read: 0.7, react: 0.2, guard: 0.6, clinch: { ...N.clinch, throwAt: 0.6, anchor: 0.7 } }); return () => b.think(1 / 60); }
