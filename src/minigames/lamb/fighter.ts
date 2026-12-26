import * as THREE from 'three';
import { Body } from './body';
import { BUILDS, setBuild } from './builds';
import { Gear, type GearSpec } from './gear';
import { Mess, SPOTS, Skin, type Spot } from './wounds';
import { T, type Fight, type Man } from './rules';

/** One man on the sand: his body follows what the rules say he is doing (src/minigames/lamb/rules.ts), and keeps the marks. */
export interface Dress extends GearSpec { skin: number; heavy: boolean; build?: keyof typeof BUILDS }
const V = new THREE.Vector3(), V2 = new THREE.Vector3(), clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

export class Fighter {
  readonly body: Body; readonly skin: Skin; private readonly gear: Gear; private was = ''; private strikeSide: 1 | -1 = 1; private swayT = Math.random() * 5; private after = 0; yaw = 0; private readonly head = new THREE.Vector3(); private groanT = 0; private readonly mine = new THREE.Vector3(); private aside = 0; private lean = { x: 0, y: 0 }; private pushed = { x: 0, y: 0 }; /** Told when he heaves: a grunt, dust under his feet. */ onHeave: ((k: number) => void) | null = null; private heave = 0;
  constructor(parent: THREE.Object3D, readonly dress: Dress) {
    this.body = new Body(dress.skin, dress.heavy, parent); const w = this.body.w; w.setWrestler({ ngembColor: 'noir', ngembPattern: 'uni', accessories: [] }, 'A', dress.skin); w.setBuild(dress.heavy ? 'heavy' : 'athletic'); w.setRdaParts({ armsWaist: false, chest: false }); if (!dress.heavy) w.group.traverse(o => { const m = o as THREE.Mesh, d = m.morphTargetDictionary; if (d && d.HeavyStudy !== undefined && m.morphTargetInfluences) { m.morphTargetInfluences[d.AthleticStudy] = 0.25; m.morphTargetInfluences[d.HeavyStudy] = 0.75; } }); if (dress.build) setBuild(w, BUILDS[dress.build]); this.gear = new Gear(w, dress); this.skin = new Skin(w); if (dress.build) this.skin.lean(Math.max(0, 1 - BUILDS[dress.build].mass));
    w.group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.frustumCulled = false; m.receiveShadow = true; m.castShadow = !/^HeadRda/.test(m.name); m.userData.shared = true; } });
  }
  /** Marks a blow: where it landed, how hard. */
  wound(side: 'L' | 'R' | 'ribs', d: number, m: Man) {
    const s = this.skin, k = clamp(d / 16); if (side === 'ribs') { s.mark(Math.random() < 0.5 ? SPOTS.ribL : SPOTS.ribR, 0, 0.18 + 0.3 * k, 0.05); return; }
    const L = side === 'L', eye = m.eye[side], j = (p: Spot): Spot => p; s.mark(j(L ? SPOTS.eyeL : SPOTS.eyeR), 0, 0.12 + 0.3 * k, 0.03); s.mark(j(L ? SPOTS.cheekL : SPOTS.cheekR), k > 0.55 ? 0.6 : 0.12, 0.1 + 0.25 * k, 0.026, 0.05 + 0.1 * k);
    if (eye > 0.3) s.mark(L ? SPOTS.browL : SPOTS.browR, 0.35 + 0.4 * k, 0.1, 0.018, 0.09 + 0.16 * k); if (Math.random() < 0.3 + 0.5 * k) s.mark(Math.random() < 0.6 ? SPOTS.nose : SPOTS.lip, 0.3 + 0.5 * k, 0.05, 0.014, 0.05 + 0.12 * k);
    // it reaches the chest in the end
    if (m.vit < 45) s.mark([L ? 0.05 : -0.05, 1.44, 0.11], 0.35, 0, 0.016, 0.16);
  }
  /** The body for this frame. `cx`…: where he stands, `yaw` where he faces. */
  pose(f: Fight, dt: number) {
    const m = f.m[this.id], o = f.other(m), b = this.body, sgn = m.id === 0 ? 1 : -1; this.swayT += dt; const key = `${f.phase}:${m.act}:${m.grip}:${m.guarding}:${m.anchor}`, fresh = key !== this.was; this.was = key;
    b.effort = clamp(1 - m.breath / 75); b.strain = 0; b.bounce = f.phase === 'stand' && m.act === 'free' ? 1 - 0.6 * b.effort : 0; b.beat = f.beat; const h = b.hands; h.quick = 0.09; h.dL.set(0, 0, 0); h.dR.set(0, 0, 0);
    const c = Math.cos(f.ang), s = Math.sin(f.ang), hd = f.dist / 2; const x = f.cx - sgn * c * hd, z = f.cz - sgn * s * hd, yaw = Math.atan2(c * sgn, s * sgn); b.g.position.set(x, 0, z); b.g.rotation.y = this.yaw = yaw;
    const st = m.act === 'jab' || m.act === 'hook' || m.act === 'heavy' || m.act === 'cock'; b.fist.L = m.guarding || (st && m.hand < 0) ? 1 : 0.4; b.fist.R = m.guarding || (st && m.hand > 0) ? 1 : 0.4; if (m.act === 'grab') b.fist.L = b.fist.R = 0;
    if (f.phase === 'clinch' || f.phase === 'teeter') { b.fist.L = b.fist.R = 0.6; this.close(f, m, o, dt, sgn, fresh); return; } h.wL = h.wR = 0;
    switch (m.act) {
      case 'free': if (m.guarding) b.pose('guard', 24); else if (m.idle < 0.25 && !fresh) { /* settling */ } else b.pose('stance', m.breath < 25 ? 6 : 9); if (!m.guarding && m.breath < 22) { b.add.pitch = 0.22; b.add.hy = 0.05; } break;
      case 'cock': b.pose('cock', 15, m.hand); b.add.twist = -0.16 * m.power * m.hand; b.add.hz = -0.05 * m.power; b.strain = 0.35 * m.power; break;
      case 'jab': case 'hook': case 'heavy': {
        this.strikeSide = m.hand; const left = m.dur - m.t; if (m.act !== 'heavy' && left > 0.12) { b.pose('cock', 20, m.hand); break; } b.pose(m.act, m.act === 'heavy' ? { k: 40, z: 0.7 } : { k: 38, z: 0.72 }, m.hand);
        // the fist finds the jaw it was thrown at (when it is there to be found)
        if (left < 0.06 && f.dist < T[m.act].reach && o.act !== 'slip') { this.foe!.body.point('head', this.head); const t = m.hand > 0 ? h.R : h.L; t.copy(this.head); V.set(-c * sgn, 0, -s * sgn); t.addScaledVector(V, 0.1); t.y += 0.03; if (o.guarding) { t.addScaledVector(V, 0.1); } h.quick = 0.03; if (m.hand > 0) h.wR = 0.85; else h.wL = 0.85; } break;
      }
      case 'recover': if (m.t < 0.05) break; if (m.power < 0 || m.open > 0.3) b.pose('overrun', 12, this.strikeSide); else b.pose('stance', 11); break;
      case 'grab': b.pose(m.dur - m.t > 0.13 ? 'gather' : 'lunge', m.dur - m.t > 0.13 ? 17 : 26); break;
      case 'slip': if (m.slipTo.x < 0) b.pose('back', 26); else b.pose('slip', { k: 27, z: 0.75 }, (m.slipTo.y * sgn > 0 ? 1 : -1)); break;
      case 'hurt': b.pose(m.t < 0.16 + 0.2 * m.power ? 'hitHead' : 'stance', m.t < 0.2 ? 20 : 8, o.hand > 0 ? -1 : 1); break;
      case 'parried': b.pose('overrun', 15, this.strikeSide); break;
      case 'groggy': b.pose('dazed', 7); b.add.hx = 0.09 * Math.sin(this.swayT * 2.3); b.add.roll = 0.16 * Math.sin(this.swayT * 2.3 + 0.6); b.add.pitch = 0.1 * Math.sin(this.swayT * 1.7); break;
      case 'gasp': b.pose('tired', 9); break;
    }
    if (fresh) this.after = 0; this.after += dt;
  }
  id: 0 | 1 = 0; foe: Fighter | null = null;
  private close(f: Fight, m: Man, o: Man, dt: number, sgn: number, fresh: boolean) {
    const b = this.body, h = b.hands, B = this.foe!.body, tee = f.phase === 'teeter' && f.tee!.who === m.id, press = m.last; void fresh;
    const lx = this.lean.x += (m.bal.x - this.lean.x) * Math.min(1, dt * 16), ly = this.lean.y += (m.bal.y * sgn - this.lean.y) * Math.min(1, dt * 16);
    if (tee) { b.pose('going', 13); const k = 1 - 0.35 * clamp(f.tee!.got / f.tee!.need); b.add.pitch = lx * 0.62 * k; b.add.roll = ly * 0.7 * k; b.add.hz = lx * 0.24; b.add.hx = ly * 0.24; b.add.hy = 0.04; b.strain = 1; h.wL = h.wR = 0; if (f.pt > 0.2) { h.wL = 0.55; B.point('neck', h.L); } return; }
    const throwing = m.grip === 'throw' || (f.phase === 'teeter');
    b.pose(m.act === 'groggy' ? 'dazed' : throwing ? 'haul' : m.anchor ? 'anchor' : 'clinch', throwing ? 19 : m.anchor ? 16 : 10);
    // his weight: the whole man goes with it, and the effort shows
    b.add.pitch = lx * 0.6 + press.x * 0.14; b.add.roll = ly * 0.72; b.add.hz = lx * 0.24 + press.x * 0.08; b.add.hx = ly * 0.29; b.add.twist = press.y * sgn * -0.3 + 0.1 * Math.sin(this.swayT * 1.9 + m.id * 2); b.add.hy = 0.03 * Math.sin(this.swayT * 2.7 + m.id); b.strain = clamp(Math.hypot(press.x, press.y) * 0.8 + (o.anchor ? 0.3 : 0));
    // he changes his mind: a heave, felt by both
    const dx = press.x - this.pushed.x, dy = press.y - this.pushed.y, turn = Math.hypot(dx, dy); if (turn > 0.75) { this.pushed.x = press.x; this.pushed.y = press.y; if (Math.hypot(press.x, press.y) > 0.4) { const k = Math.min(1.4, turn); this.heave = 1; b.jolt({ hip: [press.y * sgn * 1.3 * k, 1.5 * k, press.x * 2.1 * k], pitch: press.x * 3.4 * k, roll: press.y * sgn * 2.6 * k, twist: -press.y * sgn * 3 * k }); B.jolt({ hip: [press.y * -sgn * 0.9 * k, 0.4, -press.x * 1.5 * k], pitch: -press.x * 2.6 * k, roll: press.y * -sgn * 1.8 * k }); this.onHeave?.(k); } }
    this.heave *= Math.exp(-dt * 2.2); const w = this.swayT * 3.1 + m.id * 1.7; b.add.hz += 0.035 * Math.sin(w) * (0.5 + b.strain); b.add.hx += 0.03 * Math.sin(w * 0.73); b.add.pitch += 0.05 * Math.sin(w * 1.21) * b.strain; b.add.hy += 0.07 * this.heave;
    // two heads are not in the same place: whoever is too close slides past, to his own side
    b.point('head', this.mine); B.point('head', this.head); this.mine.y += 0.09; this.head.y += 0.09; const gap = this.mine.distanceTo(this.head), lat = (this.mine.x - this.head.x) * Math.cos(b.g.rotation.y) - (this.mine.z - this.head.z) * Math.sin(b.g.rotation.y); this.aside += ((lat < -0.03 ? -1 : 1) * clamp((0.27 - gap) / 0.12) - this.aside) * Math.min(1, dt * 7); b.add.hx += 0.13 * this.aside; b.add.roll -= 0.34 * this.aside;
    if (throwing) { b.add.pitch += m.dir.x * 0.25; b.add.twist += m.dir.y * sgn * -0.7; b.add.hz += m.dir.x * 0.16; }
    if (m.act === 'groggy') { h.wL = h.wR = 0; return; }
    // the hold: one hand at his nape or his arm, the other low; the better the hold, the lower they are, to the ngemb
    const k = m.hold, back = V2.set(Math.sin(B.g.rotation.y), 0, Math.cos(B.g.rotation.y)).multiplyScalar(-1); const L = h.L, R = h.R; h.quick = 0.16;
    const sx = Math.cos(B.g.rotation.y), sz = -Math.sin(B.g.rotation.y), grab1 = (n: 'neck' | 'hips' | 'chest', out: THREE.Vector3, left: number, behind: number, up: number) => { B.point(n, out); out.x += sx * left + back.x * behind; out.z += sz * left + back.z * behind; out.y += up; };          // (his left, his back)
    // the wrists fold over him: down his back, round his arm, into the cloth
    h.dL.set(back.x * -0.25, -1, back.z * -0.25); if (k < 0.33) h.dR.set(sx * -0.6 - back.x * 0.3, -0.5, sz * -0.6 - back.z * 0.3); else h.dR.set(back.x * 0.6 - sx * 0.7, -0.35, back.z * 0.6 - sz * 0.7); if (k >= 0.66) h.dL.set(back.x * 0.6 + sx * 0.7, -0.35, back.z * 0.6 + sz * 0.7);
    if (k < 0.66) grab1('neck', L, -0.05, 0.07, 0.0); else grab1('hips', L, -0.19, 0.0, 0.07);
    if (k < 0.33) { B.point('upper_armL', R); B.point('forearmL', this.head); R.lerp(this.head, 0.62); R.x += sx * 0.05; R.z += sz * 0.05; } else grab1('hips', R, 0.19, 0.0, 0.07);
    h.wL = h.wR = 1; if (m.grip === 'body') { const u = m.gt / m.gdur, t = m.hand > 0 ? R : L; if (u < 0.55) { const q = m.hand > 0 ? 1 : -1, ux = Math.cos(b.g.rotation.y), uz = -Math.sin(b.g.rotation.y); b.point('hips', t); t.x += -ux * 0.3 * q + back.x * 0.16; t.z += -uz * 0.3 * q + back.z * 0.16; t.y += 0.2; h.quick = 0.05; (m.hand > 0 ? b.fist.R = 1 : b.fist.L = 1); } else { B.point('spine', t); const q = m.hand > 0 ? 1 : -1; t.x += sx * 0.16 * q - back.x * 0.06; t.z += sz * 0.16 * q - back.z * 0.06; t.y += 0.12; h.quick = 0.04; } }
    if (m.grip === 'regrip') { const q = Math.sin(m.gt / m.gdur * Math.PI); R.x += (sx * -0.12 - back.x * 0.12) * q; R.z += (sz * -0.12 - back.z * 0.12) * q; R.y += 0.1 * q; h.quick = 0.07; }
  }
  /** A shove on his springs from a blow that came with `hand` of the other man. */
  struck(act: string, hand: number, k: number) { const b = this.body, s = hand > 0 ? 1 : -1; if (act === 'body') { b.jolt({ hip: [0, 0.5, -0.6], pitch: 3.2, nod: 2 }); return; } b.jolt({ hip: [-s * 0.3 * k, 0.2, -1.7 * k], pitch: -4.2 * k, roll: -s * 3 * k, twist: -s * 6 * k, nod: -7 * k, look: -s * 13 * k }); }
  /** He is falling, or down: his body rests on the sand. */ down = false;
  update(dt: number) { this.body.update(dt); if (this.down) this.body.ground(); this.skin.update(dt); void this.groanT; }
  dispose() { this.gear.dispose(); this.body.dispose(); this.skin.dispose(); }
}
export { Mess };
