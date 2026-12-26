import * as THREE from 'three';
import { GaitState, RIG } from '../../actors/gait';
import { GaitRig } from '../../actors/gaitRig';
import { Wrestler } from '../../actors/humanoid';
import { addFists } from './fists';
import { ClipPlayer, CLIP_REST_HIPS, combatClips, type ClipId } from '../../lamb/combatClips';

/**
 * A wrestler that moves like a body and not like a sequence of clips. Everything he does is a pose he is thrown toward: hips, trunk, head and the two hands are
 * springs, so a blow leaves from the hips, overshoots and comes back, and two actions melt into each other from wherever the first one was. His feet are planted
 * and step (nobody slides). The paired throws and the falls are the captured clips (src/lamb/combatClips.ts), entered and left through the same blend.
 *
 * Character space: +z ahead (toward the other man), +x his left, +y up, metres of the rig. Hands are given from the middle of the chest.
 */
type V3 = readonly [number, number, number];
export interface Pose {
  /** Hips: sideways, how low, ahead. Trunk: forward, to his left, turned to his left. Head: down, turned to his left. */
  hip: V3; pitch: number; roll: number; twist: number; nod: number; look: number;
  /** Hands from the chest, and which way the elbows go (0 down, 1 out). */
  L: V3; R: V3; elbow: number;
  /** Feet from under him: left [x, z], right [x, z]. */
  fl: readonly [number, number]; fr: readonly [number, number];
}
const P = (o: Partial<Pose>, from?: Pose): Pose => ({ ...(from ?? STANCE), ...o });
/** The fighting stance: low, left foot ahead, hands open in front, ready to parry or to grab. */
export const STANCE: Pose = { hip: [0, 0.22, 0], pitch: 0.52, roll: 0, twist: -0.24, nod: -0.34, look: 0.12, L: [0.21, -0.12, 0.42], R: [-0.22, -0.16, 0.3], elbow: 0.35, fl: [0.2, 0.24], fr: [-0.23, -0.24] };
export const POSES = {
  stance: STANCE,
  /** Upright, arms down: before the bout, breath back. */
  stand: P({ hip: [0, 0.02, 0], pitch: 0.02, twist: 0, nod: 0, look: 0, L: [0.31, -0.62, 0.1], R: [-0.31, -0.62, 0.1], elbow: 0.1, fl: [0.14, 0.05], fr: [-0.14, -0.05] }),
  guard: P({ hip: [0, 0.17, -0.05], pitch: 0.3, twist: 0, nod: 0.2, L: [0.09, 0.19, 0.27], R: [-0.09, 0.16, 0.25], elbow: 0.05 }),
  /** The right hand cocked back, high; the left one ahead: the whole chest turned away. `m` mirrors a pose. */
  cock: P({ hip: [-0.06, 0.15, -0.08], pitch: 0.12, roll: -0.12, twist: -0.75, nod: -0.05, look: 0.55, L: [0.14, 0.06, 0.4], R: [-0.4, 0.2, -0.16], elbow: 0.9, fl: [0.18, 0.16], fr: [-0.2, -0.3] }),
  jab: P({ hip: [0.03, 0.16, 0.12], pitch: 0.42, roll: 0.06, twist: 0.5, nod: -0.18, look: -0.35, R: [0.03, 0.17, 0.72], L: [0.16, 0.1, 0.22], elbow: 0.25, fl: [0.18, 0.3] }),
  hook: P({ hip: [0.08, 0.17, 0.16], pitch: 0.5, roll: 0.2, twist: 1.0, nod: -0.1, look: -0.7, R: [0.34, 0.2, 0.52], L: [0.26, 0.02, 0.05], elbow: 1, fl: [0.2, 0.34], fr: [-0.24, -0.22] }),
  heavy: P({ hip: [0.05, 0.2, 0.24], pitch: 0.62, roll: 0.12, twist: 0.8, nod: -0.24, look: -0.6, R: [0.06, 0.14, 0.76], L: [0.32, -0.1, -0.05], elbow: 0.5, fl: [0.2, 0.42], fr: [-0.24, -0.24] }),
  /** Arms wide, sunk on his legs: he is about to come and take you. */
  gather: P({ hip: [0, 0.34, -0.12], pitch: 0.62, twist: 0, nod: -0.42, look: 0, L: [0.62, 0.0, 0.3], R: [-0.62, 0.0, 0.3], elbow: 0.8, fl: [0.3, 0.08], fr: [-0.3, -0.12] }),
  lunge: P({ hip: [0, 0.3, 0.2], pitch: 0.85, twist: 0, nod: -0.6, look: 0, L: [0.24, 0.02, 0.62], R: [-0.24, 0.02, 0.62], elbow: 0.5, fl: [0.18, 0.4], fr: [-0.22, -0.3] }),
  /** Slipping to his left (mirror for the right). */
  slip: P({ hip: [0.26, 0.26, -0.06], pitch: 0.3, roll: 0.5, twist: 0.35, nod: 0, look: -0.2, L: [0.24, 0.1, 0.3], R: [-0.05, 0.14, 0.34], fl: [0.42, 0.06], fr: [-0.1, -0.16] }),
  back: P({ hip: [0, 0.14, -0.22], pitch: 0.05, twist: -0.1, nod: 0.1, L: [0.2, 0.1, 0.36], R: [-0.2, 0.08, 0.34], fl: [0.18, 0.02], fr: [-0.2, -0.38] }),
  hitHead: P({ hip: [0, 0.1, -0.14], pitch: -0.36, roll: 0.16, twist: 0.5, nod: -0.5, look: 0.5, L: [0.36, -0.06, 0.2], R: [-0.36, -0.1, 0.16], elbow: 0.7 }),
  hitGuard: P({ hip: [0, 0.2, -0.14], pitch: 0.12, twist: 0, nod: 0.3, L: [0.09, 0.16, 0.2], R: [-0.09, 0.14, 0.18], elbow: 0.2 }),
  dazed: P({ hip: [0.05, 0.16, -0.05], pitch: 0.12, roll: 0.14, twist: 0.1, nod: 0.36, look: 0, L: [0.3, -0.34, 0.16], R: [-0.3, -0.38, 0.12], elbow: 0.5 }),
  /** He went through where you were. */
  overrun: P({ hip: [0, 0.3, 0.26], pitch: 1.0, twist: 0.2, nod: -0.2, L: [0.4, -0.3, 0.4], R: [-0.36, -0.26, 0.5], elbow: 0.6, fl: [0.16, 0.45], fr: [-0.2, -0.2] }),
  /** Chest to chest: sunk, a shoulder in his neck, the head past his; the feet far behind. */
  clinch: P({ hip: [-0.05, 0.27, -0.13], pitch: 0.74, roll: 0.16, twist: 0.12, nod: -0.3, look: 0.35, L: [0.2, 0.06, 0.5], R: [-0.24, -0.06, 0.5], elbow: 0.7, fl: [0.24, 0.02], fr: [-0.26, -0.46] }),
  anchor: P({ hip: [0, 0.4, -0.26], pitch: 0.86, roll: 0.1, twist: 0.05, nod: -0.4, look: 0.3, L: [0.24, -0.02, 0.5], R: [-0.26, -0.1, 0.5], elbow: 0.9, fl: [0.36, 0], fr: [-0.38, -0.4] }),
  /** Going over: the arms look for something to hold. */
  going: P({ hip: [0, 0.1, 0], pitch: -0.05, twist: 0, nod: -0.2, look: 0, L: [0.62, 0.34, 0.16], R: [-0.6, 0.3, 0.2], elbow: 0.7, fl: [0.12, 0.1], fr: [-0.12, -0.05] }),
  haul: P({ hip: [0, 0.22, 0.14], pitch: 0.6, twist: 0.5, nod: -0.3, look: -0.2, L: [0.22, 0.05, 0.46], R: [-0.16, 0, 0.5], elbow: 0.7, fl: [0.22, 0.34], fr: [-0.24, -0.24] }),
  tired: P({ hip: [0, 0.2, -0.04], pitch: 0.7, twist: 0, nod: 0.1, L: [0.2, -0.36, 0.22], R: [-0.2, -0.36, 0.22], elbow: 0.6 }),
  taunt: P({ hip: [0, 0.06, 0], pitch: -0.12, twist: 0, nod: -0.2, look: 0, L: [0.62, 0.12, 0.08], R: [-0.62, 0.12, 0.08], elbow: 0.3, fl: [0.22, 0.04], fr: [-0.22, -0.04] }),
  armsUp: P({ hip: [0, 0.03, 0], pitch: -0.14, twist: 0, nod: -0.3, look: 0, L: [0.34, 0.62, 0.05], R: [-0.34, 0.62, 0.05], elbow: 0.8, fl: [0.2, 0.02], fr: [-0.2, -0.02] }),
} satisfies Record<string, Pose>;
export type PoseId = keyof typeof POSES;
/** How much of him there is round each joint (m): what keeps a lying body on top of the ground. */
const UPPER: readonly (readonly [Bone, number])[] = [['head', 0.115], ['neck', 0.1], ['chest', 0.15]], LOWER: readonly (readonly [Bone, number])[] = [['hips', 0.14], ['thighL', 0.1], ['thighR', 0.1]], FLESH: readonly (readonly [Bone, number])[] = [...UPPER, ...LOWER, ['spine', 0.13], ['shinL', 0.065], ['shinR', 0.065], ['footL', 0.05], ['footR', 0.05], ['upper_armL', 0.07], ['upper_armR', 0.07]];
const mir = (v: V3): V3 => [-v[0], v[1], v[2]];
/** The same pose the other way round: what the right hand did, the left does. */
export const mirror = (p: Pose): Pose => ({ ...p, hip: mir(p.hip), roll: -p.roll, twist: -p.twist, look: -p.look, L: mir(p.R), R: mir(p.L), fl: [-p.fr[0], p.fr[1]], fr: [-p.fl[0], p.fl[1]] });

/** How hard he is thrown toward a pose: angular frequency (rad/s) and damping. A blow 34, a settle 9. */
export interface Drive { k: number; z?: number }

const N = 21;                                                                     // the springs: hip 3, trunk 3, head 2, hands 6, elbow 1, feet 4, spare 2
const pack = (p: Pose, o: Float64Array) => { o[0] = p.hip[0]; o[1] = p.hip[1]; o[2] = p.hip[2]; o[3] = p.pitch; o[4] = p.roll; o[5] = p.twist; o[6] = p.nod; o[7] = p.look; for (let i = 0; i < 3; i++) { o[8 + i] = p.L[i]; o[11 + i] = p.R[i]; } o[14] = p.elbow; o[15] = p.fl[0]; o[16] = p.fl[1]; o[17] = p.fr[0]; o[18] = p.fr[1]; };

export const BONES = ['root', 'hips', 'spine', 'chest', 'neck', 'head', 'shoulderL', 'upper_armL', 'forearmL', 'handL', 'shoulderR', 'upper_armR', 'forearmR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'] as const;
export type Bone = (typeof BONES)[number];
interface Foot { x: number; z: number; yaw: number; s: number; dur: number; fx: number; fz: number; fyaw: number; swing: boolean }
const V = Array.from({ length: 8 }, () => new THREE.Vector3()), Q = Array.from({ length: 5 }, () => new THREE.Quaternion()), E = new THREE.Euler(0, 0, 0, 'YXZ'), UP = new THREE.Vector3(0, 1, 0);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), smooth = (u: number) => { const x = clamp(u, 0, 1); return x * x * (3 - 2 * x); };
const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class Body {
  readonly w: Wrestler; readonly g: THREE.Group;
  readonly b = {} as Record<Bone, THREE.Object3D>;
  private rest = {} as Record<Bone, THREE.Quaternion>; private restP = {} as Record<Bone, THREE.Vector3>;
  private legs: GaitRig; private gs = new GaitState(); private space: THREE.Object3D;
  private x = new Float64Array(N); private v = new Float64Array(N); private to = new Float64Array(N); private kf = 9; private zf = 0.8;
  private feet: [Foot, Foot] = [0, 1].map(() => ({ x: 0, z: 0, yaw: 0, s: 1, dur: 0.2, fx: 0, fz: 0, fyaw: 0, swing: false })) as [Foot, Foot]; private placed = false;
  private pvx = 0; private pvz = 0; private lx = NaN; private lz = NaN;
  // the clips
  private player = new ClipPlayer(); private clipW = 0; private clipOn = false; private fadeIn = 0.1; private fadeOut = 0.25; private clipT = 0; private clipDur = 1; private clipRate = 1; private clipLoop = false;
  /** Where each hand goes in the world instead (a hold, a fist on a jaw), and how much of it (eased over a tenth of a second, `snap` at once). */
  readonly hands = { L: new THREE.Vector3(), R: new THREE.Vector3(), wL: 0, wR: 0, quick: 0.1, /** Which way each hand itself points once there (the wrist bends): zero for straight on. */ dL: new THREE.Vector3(), dR: new THREE.Vector3() }; private hl = 0; private hr = 0;
  /** How closed each hand is (0 open, 1 a fist). */
  readonly fist = { L: 0.35, R: 0.35 }; private fl = 0.35; private fr = 0.35; private fists: { set(l: number, r: number): void } | null = null;
  /** Breath: the chest lifts, faster and wider when he is spent (0–1). */
  effort = 0; private t = Math.random() * 9;
  /** The bounce of someone who is ready, on the drum's beat (0–1), and its phase (beats). */
  bounce = 0; beat = 0;
  /** A small tremble: the strain of a clinch (0–1). */
  strain = 0;
  steps = 0; onStep: ((x: number, z: number, hard: number) => void) | null = null;

  constructor(skin: number, heavy: boolean, parent: THREE.Object3D) {
    const w = this.w = new Wrestler(skin); w.setBuild(heavy ? 'heavy' : 'athletic'); this.g = w.group; parent.add(this.g);
    const root = this.g.children.find(c => c.name === 'Scene') ?? this.g.children[0];
    for (const n of BONES) { this.b[n] = root.getObjectByName(n)!; this.rest[n] = this.b[n].quaternion.clone(); this.restP[n] = this.b[n].position.clone(); }
    this.space = this.b.root.parent!; this.legs = GaitRig.from(root)!; this.gs.m = 0;
    this.g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.frustumCulled = false; m.castShadow = !/Head|Acc/.test(m.name); m.userData.shared = true; } });
    const mesh = w.rda?.body; if (mesh) this.fists = addFists(mesh);
    pack(STANCE, this.x); pack(STANCE, this.to);
  }
  get scale() { return this.g.scale.x || 1; }
  place(x: number, z: number, yaw: number) { this.g.position.set(x, 0, z); this.g.rotation.y = yaw; this.placed = false; this.lx = NaN; this.pvx = this.pvz = 0; }
  /** Thrown toward a pose. `side` −1 mirrors it. `snap`: there at once (a cut). */
  pose(p: PoseId | Pose, d: Drive | number = 9, side: 1 | -1 = 1, snap = false) {
    let q = typeof p === 'string' ? POSES[p] as Pose : p; if (side < 0) q = mirror(q); pack(q, this.to);
    if (typeof d === 'number') { this.kf = d; this.zf = 0.78; } else { this.kf = d.k; this.zf = d.z ?? 0.78; }
    if (snap) { this.x.set(this.to); this.v.fill(0); }
  }
  /** A knock: a push on the springs themselves (hips m/s, trunk rad/s), whatever he is doing. */
  jolt(o: { hip?: V3; pitch?: number; roll?: number; twist?: number; nod?: number; look?: number }) { if (o.hip) { this.v[0] += o.hip[0]; this.v[1] += o.hip[1]; this.v[2] += o.hip[2]; } this.v[3] += o.pitch ?? 0; this.v[4] += o.roll ?? 0; this.v[5] += o.twist ?? 0; this.v[6] += o.nod ?? 0; this.v[7] += o.look ?? 0; }
  /** Adds to where the springs go this frame only (a sway, a strain, a lean that follows the balance): cleared each frame. */
  readonly add = { hx: 0, hy: 0, hz: 0, pitch: 0, roll: 0, twist: 0 };

  /** A captured movement, from `from` to `to` (s of the clip) at `rate`; `loop` back and forth. It takes the body in `fade` s and gives it back when it ends or `release()`. */
  clip(id: ClipId, o: { from?: number; to?: number; rate?: number; fade?: number; out?: number; loop?: boolean } = {}): number {
    const c = combatClips()?.get(id); if (!c) return 0;
    const from = o.from ?? 0, to = Math.min(c.dur, o.to ?? c.dur);
    this.player.play(id, { mode: 'driven', from, to, fade: this.clipW > 0.5 ? (o.fade ?? 0.12) : 0.001 }); this.clipOn = true; this.fadeIn = o.fade ?? 0.12; this.fadeOut = o.out ?? 0.3; this.clipT = 0; this.clipDur = to - from; this.clipRate = o.rate ?? 1; this.clipLoop = !!o.loop; this.player.at(0);
    return this.clipDur / this.clipRate;
  }
  rate(r: number) { this.clipRate = r; }
  /** Moves the body's own ground to where the clip has taken his hips, so he goes on from there. */
  release(out = this.fadeOut) {
    if (!this.clipOn) return; this.clipOn = false; this.fadeOut = out;
  }
  /** Ends a clip where his body is: the group goes under his hips, the springs start from a pose close to it. */
  land(p: PoseId, yaw?: number) {
    const h = this.b.hips.getWorldPosition(V[0]); this.g.position.x = h.x; this.g.position.z = h.z; if (yaw !== undefined) this.g.rotation.y = yaw; this.placed = false; this.pose(p, 9, 1, true); this.clipOn = false; this.clipW = 0; this.lx = NaN;
  }
  get clipping() { return this.clipOn; }
  get clipLeft() { return this.clipOn ? Math.max(0, (this.clipDur - this.clipT) / this.clipRate) : 0; }
  point(n: Bone, out: THREE.Vector3) { return this.b[n].getWorldPosition(out); }

  update(dt: number) {
    const g = this.g, x = this.x, v = this.v; if (this.laid) { g.quaternion.copy(this.upright); g.position.y -= this.raised; this.laid = false; this.raised = 0; } this.t += dt * (1 + this.effort * 1.6);
    if (dt > 0 && Number.isFinite(this.lx)) { const a = Math.min(1, dt / 0.08); this.pvx += ((g.position.x - this.lx) / dt - this.pvx) * a; this.pvz += ((g.position.z - this.lz) / dt - this.pvz) * a; } this.lx = g.position.x; this.lz = g.position.z;
    // ---- the springs (sub-stepped: the same at 30 and at 120 frames a second)
    const A = this.add; for (let left = dt; left > 1e-6; left -= 0.008) {
      const h = Math.min(0.008, left);
      for (let i = 0; i < 19; i++) {
        // the hips lead, the trunk follows, the hands arrive last and overshoot most
        const lag = i < 3 ? 1.1 : i < 6 ? 0.92 : i < 8 ? 0.75 : i < 14 ? 1.05 : 1, w = this.kf * lag, z = i >= 8 && i < 14 ? this.zf * 0.86 : this.zf;
        const to = this.to[i] + (i === 0 ? A.hx : i === 1 ? A.hy : i === 2 ? A.hz : i === 3 ? A.pitch : i === 4 ? A.roll : i === 5 ? A.twist : 0);
        v[i] += (w * w * (to - x[i]) - 2 * z * w * v[i]) * h; x[i] += v[i] * h;
      }
    }
    A.hx = A.hy = A.hz = A.pitch = A.roll = A.twist = 0;
    // ---- the clip's clock and its weight
    if (this.clipOn) { this.clipT += dt * this.clipRate; if (this.clipLoop) { const u = (this.clipT / this.clipDur) % 2; this.player.at(u < 1 ? u : 2 - u); } else this.player.at(this.clipT / this.clipDur); }
    this.player.tick(dt); this.clipW = clamp(this.clipW + (this.clipOn ? dt / this.fadeIn : -dt / this.fadeOut), 0, 1); const cw = smooth(this.clipW);
    for (const n of BONES) { this.b[n].quaternion.copy(this.rest[n]); } this.b.root.position.copy(this.restP.root); this.b.hips.position.copy(this.restP.hips);
    if (cw < 0.999) this.live(dt);
    if (cw > 0.001) { this.player.apply(this.b, cw, CLIP_REST_HIPS, this.restP.hips); if (cw > 0.6) this.placed = false; }
    this.fl += clamp(this.fist.L - this.fl, -dt * 12, dt * 12); this.fr += clamp(this.fist.R - this.fr, -dt * 12, dt * 12); this.fists?.set(this.fl, this.fr);
    g.updateMatrixWorld(true);
    const H = this.hands, q = dt / H.quick; this.hl += clamp(H.wL - this.hl, -q, q); this.hr += clamp(H.wR - this.hr, -q, q);
    if (this.hl > 0.01) this.arm(0, H.L, smooth(this.hl) * (1 - cw), H.dL); if (this.hr > 0.01) this.arm(1, H.R, smooth(this.hr) * (1 - cw), H.dR);
  }

  /** The body made from the springs. */
  private live(dt: number) {
    const x = this.x, g = this.g, sc = this.scale, gs = this.gs, br = Math.sin(this.t * (1.7 + this.effort * 2.4)), deep = 0.012 + 0.03 * this.effort;
    const bob = this.bounce * (0.5 - 0.5 * Math.cos(this.beat * Math.PI * 2)) * 0.035, tr = this.strain * Math.sin(this.t * 53) * 0.012;
    gs.px = x[0] + tr; gs.py = RIG.hipY - clamp(x[1], -0.1, 0.5) - bob - deep * 0.3 * (0.5 + 0.5 * br); gs.pz = x[2]; gs.pyaw = x[5] * 0.42; gs.proll = -x[4] * 0.25;
    this.stepFeet(dt, sc);
    g.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i], o = gs.feet[i]; let px = f.x, pz = f.z, yaw = f.yaw, lift = 0;
      if (f.swing) { const u = smooth(f.s); px = f.fx + (f.x - f.fx) * u; pz = f.fz + (f.z - f.fz) * u; yaw = f.fyaw + turnTo(f.fyaw, f.yaw) * u; lift = Math.sin(Math.PI * clamp(f.s, 0, 1)) * Math.min(0.11, 0.035 + 0.13 * Math.hypot(f.x - f.fx, f.z - f.fz)); }
      this.space.worldToLocal(V[0].set(px, g.position.y, pz)); o.ax = V[0].x; o.az = V[0].z; o.ay = RIG.ankle.y + lift / sc; o.yaw = turnTo(g.rotation.y, yaw); o.pitch = f.swing ? -0.35 * Math.sin(Math.PI * clamp(f.s, 0, 1)) : 0; o.clear = 0; o.shinW = 0; o.alpha = 0;
      // a foot stretched too far behind lifts its heel
      const away = Math.hypot(o.ax - gs.px, o.az - gs.pz), over = away - 0.42; if (over > 0 && !f.swing) { o.pitch = -Math.min(0.9, over * 2.2); o.ay += Math.min(0.1, over * 0.3); }
    }
    this.legs.apply(gs, 1);
    const set = (n: Bone, p: number, y: number, r: number) => { E.set(p, y, r); this.b[n].quaternion.copy(this.rest[n]).multiply(Q[0].setFromEuler(E)); };
    const p = x[3] + deep * br, r = x[4] + tr * 2, tw = x[5];
    set('spine', p * 0.5, tw * 0.28, -r * 0.4 + gs.proll * -0.5); set('chest', p * 0.5 - deep * 1.6 * br, tw * 0.3, -r * 0.5);
    set('neck', -p * 0.35 + x[6] * 0.4, -tw * 0.35 + x[7] * 0.4, r * 0.35); set('head', -p * 0.42 + x[6] * 0.6, -tw * 0.45 + x[7] * 0.5, r * 0.4);
    g.updateMatrixWorld(true);
    // the hands, from the chest, turned a little with it
    this.b.chest.getWorldPosition(V[6]); this.space.getWorldQuaternion(Q[3]); Q[4].setFromAxisAngle(UP, tw * 0.35); Q[3].multiply(Q[4]);
    for (let i = 0; i < 2; i++) { const k = 8 + i * 3; V[7].set(x[k], x[k + 1] + 0.12 + deep * 0.8 * br, x[k + 2]).multiplyScalar(sc).applyQuaternion(Q[3]).add(V[6]); this.arm(i as 0 | 1, V[7], 1); }
  }

  // ---- lying on the ground, whatever the captured clip says of its own floor
  private laid = false; private raised = 0; private readonly upright = new THREE.Quaternion();
  /** After `update`, for a man who is falling or down: the whole of him stays on top of the sand. The trunk is levelled if its shoulders are deeper than its hips, then he is raised by what is still under, then an arm that is under is bent up onto it. */
  ground(floor = 0) {
    const g = this.g, y = (n: Bone) => this.b[n].getWorldPosition(V[0]).y - floor; this.upright.copy(g.quaternion); this.laid = true; this.raised = 0;
    const hips = this.b.hips.getWorldPosition(V[1]), neck = this.b.neck.getWorldPosition(V[2]), len = hips.distanceTo(neck), flat = clamp(1.3 - 2.2 * Math.abs(neck.y - hips.y) / len, 0, 1) * clamp((0.75 - hips.y + floor) / 0.35, 0, 1);
    if (flat > 0) { const under = (a: readonly (readonly [Bone, number])[]) => a.reduce((m, [n, r]) => Math.max(m, r - y(n)), -9), up = Math.max(0, under(UPPER)), low = Math.max(0, under(LOWER)), ang = clamp((up - low) / len, -0.32, 0.32) * flat;
      if (Math.abs(ang) > 0.002) { const ax = V[3].subVectors(neck, hips).setY(0).normalize(); V[4].set(-ax.z, 0, ax.x); Q[0].setFromAxisAngle(V[4], ang); const from = V[5].copy(g.position).sub(hips).applyQuaternion(Q[0]).add(hips); this.raised = from.y - g.position.y; g.position.y = from.y; g.quaternion.premultiply(Q[0]); g.updateMatrixWorld(true); } }
    const d = Math.max(0, ...FLESH.map(([n, r]) => r - y(n))); if (d > 0) { g.position.y += d; this.raised += d; g.updateMatrixWorld(true); }
    for (const i of [0, 1] as const) { const S = i ? 'R' : 'L', e = 0.055 - y(`forearm${S}`), h = 0.045 - y(`hand${S}`), w = clamp(Math.max(e, h) / 0.03, 0, 1); if (w > 0) { const t = this.b[`hand${S}`].getWorldPosition(new THREE.Vector3()); t.y = Math.max(t.y, floor + 0.05); this.armOver(i, t, w, floor); } }
  }
  /** Two bones to a point with the elbow kept off the sand. */
  private armOver(i: 0 | 1, target: THREE.Vector3, w: number, floor: number) {
    const S = i ? 'R' : 'L', ua = this.b[`upper_arm${S}`], fa = this.b[`forearm${S}`], ha = this.b[`hand${S}`], sh = ua.getWorldPosition(new THREE.Vector3()), el = fa.getWorldPosition(new THREE.Vector3()), a = sh.distanceTo(el), b = el.distanceTo(ha.getWorldPosition(V[2])); const u = target.clone().sub(sh), d = clamp(u.length(), 0.08, (a + b) * 0.985); u.normalize(); const ca = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sa = Math.sqrt(1 - ca * ca), pole = el.clone().sub(sh).setY(0).normalize().multiplyScalar(0.7); pole.y = 0.7; pole.addScaledVector(u, -pole.dot(u)).normalize();
    const e2 = sh.clone().addScaledVector(u, a * ca).addScaledVector(pole, a * sa); e2.y = Math.max(e2.y, floor + 0.055); this.aim(ua, e2.clone().sub(sh), w); const at = fa.getWorldPosition(new THREE.Vector3()), to = target.clone().sub(at); this.aim(fa, to, w); ha.updateMatrixWorld(true);
  }
  /** Two bones to a point: the elbow goes out and down. */
  private arm(i: 0 | 1, target: THREE.Vector3, w: number, to?: THREE.Vector3) {
    if (w <= 0.001) return; const S = i === 0 ? 'L' : 'R', ua = this.b[`upper_arm${S}`], fa = this.b[`forearm${S}`], ha = this.b[`hand${S}`], side = i === 0 ? 1 : -1;
    const sh = ua.getWorldPosition(V[0]), a = sh.distanceTo(fa.getWorldPosition(V[1])), b = V[1].distanceTo(ha.getWorldPosition(V[2]));
    const u = V[3].subVectors(target, sh); let d = u.length(); d = clamp(d, 0.08, (a + b) * 0.992); u.normalize();
    const ca = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sa = Math.sqrt(1 - ca * ca), out = this.x[14];
    this.g.getWorldQuaternion(Q[1]); const pole = V[4].set(side * (0.35 + 0.9 * out), -1 + 0.75 * out, -0.35).applyQuaternion(Q[1]); pole.addScaledVector(u, -pole.dot(u)).normalize();
    const elbow = V[5].copy(sh).addScaledVector(u, a * ca).addScaledVector(pole, a * sa), end = V[2].copy(sh).addScaledVector(u, d);
    this.aim(ua, V[1].subVectors(elbow, sh), w); fa.getWorldPosition(V[1]); this.aim(fa, V[5].subVectors(end, V[1]), w);
    // the hand goes on along the forearm
    this.b[`hand${S}`].quaternion.slerp(this.rest[`hand${S}`], w); if (to && to.lengthSq() > 0.01) { ha.updateMatrixWorld(true); this.aim(ha, V[5].copy(to), w * 0.8); }
  }
  private aim(bone: THREE.Object3D, dir: THREE.Vector3, w: number) {
    bone.parent!.getWorldQuaternion(Q[1]); Q[2].copy(Q[1]).multiply(bone.quaternion); const from = V[4].copy(UP).applyQuaternion(Q[2]);
    Q[0].setFromUnitVectors(from, dir.normalize()).multiply(Q[2]); Q[0].premultiply(Q[1].invert()); bone.quaternion.slerp(Q[0], w); bone.updateMatrixWorld(true);
  }

  /** Feet: planted in the world; one steps when it is too far from where he wants it, quicker the farther it is. */
  private stepFeet(dt: number, sc: number) {
    const g = this.g, x = this.x, c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y), lead = 0.09;
    // where each foot should be: under the pose, a little ahead of the way he moves
    const want = (i: number) => { const lx = this.to[15 + i * 2] * sc, lz = this.to[16 + i * 2] * sc; return V[i].set(g.position.x + lx * c + lz * s + this.pvx * lead, 0, g.position.z - lx * s + lz * c + this.pvz * lead); };
    void x; const wl = want(0), wr = want(1), yaws = [g.rotation.y + 0.12, g.rotation.y - 0.6];
    if (!this.placed) { this.placed = true; [wl, wr].forEach((t, i) => { const f = this.feet[i]; f.x = t.x; f.z = t.z; f.yaw = yaws[i]; f.swing = false; f.s = 1; }); return; }
    const err = this.feet.map((f, i) => { const t = i ? wr : wl; return Math.hypot(f.x - t.x, f.z - t.z) + 0.16 * Math.abs(turnTo(f.yaw, yaws[i])); });
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i], t = i ? wr : wl, other = this.feet[1 - i];
      if (f.swing) { f.x += (t.x - f.x) * Math.min(1, dt * 14); f.z += (t.z - f.z) * Math.min(1, dt * 14); f.yaw += turnTo(f.yaw, yaws[i]) * Math.min(1, dt * 14); f.s += dt / f.dur; if (f.s >= 1) { f.swing = false; f.s = 1; this.steps++; this.onStep?.(f.x, f.z, Math.min(1, Math.hypot(f.x - f.fx, f.z - f.fz) * 1.6)); } continue; }
      const far = err[i] > 0.3 * sc; if (err[i] > 0.1 * sc && err[i] >= err[1 - i] - 0.02 && (!other.swing || (far && other.s > 0.55))) { f.swing = true; f.s = 0; f.fx = f.x; f.fz = f.z; f.fyaw = f.yaw; f.dur = clamp(0.24 - 0.2 * err[i], 0.11, 0.22); }
    }
  }
  dispose() { this.g.removeFromParent(); this.w.dispose(); }
}
