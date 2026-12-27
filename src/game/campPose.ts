import * as THREE from 'three';
import type { Clip, Humanoid } from '../actors/humanoid';
import type { GaitParams } from '../actors/gait';
import { bend, bodyPoint, crouch, legTo, nod, pointFoot, reach } from '../actors/gesture';
import { BALL_R } from './footballSim';
import { poseKick } from './football';
import { KICK_KINDS, SKILL_KINDS, ST, TACKLE_SET } from '../multiplayer/campEngine';
import type { CampViewPlayer } from '../online/campClient';
import { campKitInfo } from './campKit';

/**
 * Grand Camp 2: a body doing what the match says it does (src/multiplayer/campEngine.ts ST), on top of its run: the leg of a pass or a shot swung
 * onto the ball (football.ts `poseKick`: the instep on the ball at the contact), a tackle's lunging foot, a slide on the ground, a stumble, a
 * leg-over round the ball, the sole of a drag-back, a keeper's dive and hands, a goal celebrated. One function for every body of a match — the
 * player's own and everyone else's — so a move looks the same whoever makes it.
 *
 * The run itself is the computed gait's (src/actors/gait.ts: feet that stay where they are put down), with the match's own stride handed to it
 * (Humanoid.gaitTune → tuneRun: longer steps, the hips high, a moderate heel, the knee carrying the foot forward, a lean of the trunk that grows
 * while speeding up, arms at a right angle). The body as a whole is never tilted forward or back while running (a planted foot would leave its
 * spot); a turn is banked from the hips over the planted feet (bankHips). Over it, each with a weight eased in the body's memory so that nothing
 * snaps: the swinging knee driven forward at a sprint, the plant of a hard stop (hips down, trunk back), the dribble's carriage (a little lower,
 * shorter quicker steps, over the ball, arms out, eyes down) and its touches (the nearer foot meeting the ball when it is pushed on), the first
 * touch (the side of the foot offered to a ball coming in, drawn back as it arrives), and six celebrations picked by the pitch number.
 * Allocation-free per frame: module scratch vectors, the bones looked up once per body.
 */
export interface PoseMem {
  k: unknown; s0: THREE.Vector3;
  /** The state being posed and its key (a new one per state entered), the ball where the foot met it. */
  st: number; key: object; contact: THREE.Vector3; struck: boolean;
  /** The body's lean, eased: back (a slide, lying down), to the side (a dive), and its lift off the ground. */
  tiltX: number; tiltZ: number; lift: number;
  /** The frame's time step (poseLean), the speed eased and its change (m/s²), the weights of the plant, the dribble and the first touch. */
  dt: number; sp: number; acc: number; brake: number; drib: number; trap: number; trapSide: 1 | -1;
  /** The ball last frame and its velocity (world), a touch's age (s: ≥ touchLen none), foot and where the ball was. */
  bx: number; by: number; bz: number; bvx: number; bvz: number; seen: boolean; touchT: number; touchSide: 1 | -1; touchAt: THREE.Vector3;
  /** The celebration's weight (eased in as it starts); a keeper's set position (a shot coming). */
  cheer: number; ready: number;
  /** The run's heading last frame (rad) and its rate of turn, eased (rad/s): the bank into a turn. */
  hd: number; om: number; bank: number;
  /** The body's own stride, handed to its gait (Humanoid.gaitTune): made once per body. */
  tune: ((g: GaitParams, v: number) => void) | null;
  /** Each foot's ankle last frame (world x, z) and its speed over the ground (m/s): a foot that moves is in the air. */
  fL: THREE.Vector3; fR: THREE.Vector3; vL: number; vR: number;
}
export const newPoseMem = (): PoseMem => ({ k: null, s0: new THREE.Vector3(), st: -1, key: {}, contact: new THREE.Vector3(), struck: false, tiltX: 0, tiltZ: 0, lift: 0,
  dt: 1 / 60, sp: 0, acc: 0, brake: 0, drib: 0, trap: 0, trapSide: 1, bx: 0, by: 0, bz: 0, bvx: 0, bvz: 0, seen: false, touchT: 9, touchSide: 1, touchAt: new THREE.Vector3(), cheer: 0, ready: 0,
  hd: 0, om: 0, bank: 0, tune: null, fL: new THREE.Vector3(NaN, 0, 0), fR: new THREE.Vector3(NaN, 0, 0), vL: 0, vR: 0 });

const UP = new THREE.Vector3(0, 1, 0);
const N = new THREE.Vector3(), R = new THREE.Vector3(), T = new THREE.Vector3(), P = new THREE.Vector3(), H1 = new THREE.Vector3(), H2 = new THREE.Vector3(), B = new THREE.Vector3();
const A1 = new THREE.Vector3(), A2 = new THREE.Vector3(), D1 = new THREE.Vector3(), GU = new THREE.Vector3(), AX = new THREE.Vector3();
const QW = new THREE.Quaternion(), QP = new THREE.Quaternion(), QA = new THREE.Quaternion();
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const DEG = Math.PI / 180;
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** `cur` eased toward `to` at `rate` (1/s), frame-rate independent. */
const ease = (cur: number, to: number, rate: number, dt: number) => cur + (to - cur) * (1 - Math.exp(-rate * dt));
/** Checks only: a page that sets `window.__campBodies` (a Map) gets every match body by its pitch number (the feet's slip is measured on them). */
const CHECKS = globalThis as { __campBodies?: Map<number, Humanoid> };
/** The pitch number's hash (0–1): which celebration, which arm. */
const hash = (n: number, k: number) => { let x = (n * 374761393 + k * 668265263) | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
/** The jog's and the sprint's ground speeds (campEngine BODY.run 7, RUN_EASY 0.8). */
const JOG = 5.9, SPRINT = 6.9;
/** A touch's pose lasts this long (s). */
const TOUCH_LEN = 0.2;

interface Bones { upL: THREE.Object3D; foL: THREE.Object3D; upR: THREE.Object3D; foR: THREE.Object3D; thL: THREE.Object3D; shL: THREE.Object3D; ftL: THREE.Object3D;
  thR: THREE.Object3D; shR: THREE.Object3D; ftR: THREE.Object3D; spine: THREE.Object3D; head: THREE.Object3D; hips: THREE.Object3D }
const boneCache = new WeakMap<Humanoid, Bones | null>();
function bonesOf(h: Humanoid): Bones | null {
  let b = boneCache.get(h);
  if (b !== undefined) return b;
  const g = (n: string) => h.bone(n);
  const o = { upL: g('upper_arm.L'), foL: g('forearm.L'), upR: g('upper_arm.R'), foR: g('forearm.R'), thL: g('thigh.L'), shL: g('shin.L'), ftL: g('foot.L'),
    thR: g('thigh.R'), shR: g('shin.R'), ftR: g('foot.R'), spine: g('spine'), head: g('head'), hips: g('hips') };
  b = Object.values(o).every(Boolean) ? (o as Bones) : null;
  boneCache.set(h, b);
  return b;
}
/** Turns `bone` by `angle` about the world axis `axis` (unit), keeping its children's world matrices up to date. */
function turn(bone: THREE.Object3D, axis: THREE.Vector3, angle: number) {
  if (Math.abs(angle) < 1e-4) return;
  bone.getWorldQuaternion(QW); bone.parent!.getWorldQuaternion(QP);
  QA.setFromAxisAngle(axis, angle);
  bone.quaternion.copy(QP.invert().multiply(QA).multiply(QW));
  bone.updateMatrixWorld(true);
}
/** The angle of a limb bone (from `a` to `b`'s origin) about the body's right axis: 0 hanging down, + swung forward. */
function swingOf(a: THREE.Object3D, b: THREE.Object3D) {
  a.getWorldPosition(A1); b.getWorldPosition(A2); D1.subVectors(A2, A1);
  return Math.atan2(D1.dot(N), -D1.y);
}
/**
 * The athlete's arms over the gait's: the swing from the shoulder times `k`, the elbow bent `elbow` more, the upper arm lifted out `out` (rad)
 * from the side (a dribbler's balance, an airplane), all about the body's own axes (N forward, R right: set by the caller).
 */
function arms(b: Bones, k: number, elbow: number, out: number, bias = 0) {
  for (const s of [1, -1] as const) {
    const up = s > 0 ? b.upR : b.upL, fo = s > 0 ? b.foR : b.foL;
    if (k !== 1 || bias) { const a = swingOf(up, fo); turn(up, R, clamp(a * (k - 1) + bias, -1.2, 1.2)); }
    if (out) turn(up, N, -s * out);                                          // about forward: the right arm out to the right, the left to the left
    if (elbow) turn(fo, R, elbow);
  }
}
/**
 * The match's stride, over the gait's run (src/actors/gait.ts runParams), from a jog up (`v`: the ground speed): an athlete's, upright and
 * covering ground. Fewer, longer steps (175 a minute at 3 m/s, 200 at 7: 2.1 m steps), the hips carried high with little bounce, the heel
 * folded up behind only as much as the pace needs (0.3 m at a sprint) and the knee carrying the foot well forward; a modest lean of the
 * trunk that grows while speeding up, not with the pace held; the arms swinging from the shoulder, elbows near a right angle. On the ball:
 * shorter, quicker steps, the heel lower. Braking: the trunk sits back. Allocation-free (called by the gait every frame).
 */
function tuneRun(g: GaitParams, v: number, m: PoseMem) {
  // the gait measures the speed from the body's motion, a little late: speeding up hard (the match's bodies reach their pace in a quarter of
  // a second), the steps are set for the pace the body already has (m.sp), so the planted foot is off the ground before the body outruns it
  const u = Math.max(v, Math.min(m.sp, v + 3)), r = smooth(2.4, 3.2, u);
  if (r <= 0) return;
  const dr = m.drib, go = clamp(m.acc / 12, 0, 1) * smooth(1.5, 3, u), br = m.brake, w = Math.min(u, 7.5);
  const cad = (2.5 + 0.12 * w) * (1 + 0.1 * dr) * (1 + 0.05 * go);
  const L = (a: number, b: number) => a + (b - a) * r;
  g.cadence = L(g.cadence, cad); g.step = v / g.cadence;
  // the stance: 0.72-0.84 m of ground passed over the planted foot. A sprinter's real contact (0.09 s) leaves both feet off the ground 70 % of
  // the time: on a footballer seen from the stands that reads as hopping. A footballer runs lower and longer on the ground (the ball, the
  // contact, the turn ready): a foot down about a quarter of the cycle at a sprint, a third at a jog
  g.duty = L(g.duty, clamp(((0.72 + 0.02 * Math.min(w, 6)) / u) * g.cadence * 0.5, 0.2, 0.42));
  g.kick = L(g.kick, (0.08 + 0.045 * w) * (1 - 0.3 * dr));
  g.drive = L(g.drive, 0.16 + 0.045 * w);
  // (the bounce kept small: 4 cm from top to bottom at a sprint, not 7 — a footballer's head stays level, over the ball)
  g.hipY = L(g.hipY, 0.895); g.bob = L(g.bob, -(0.008 + 0.001 * w));   // (hips a little lower: the knees always a little bent, the athlete's carriage — the leg reaches the planted foot without the hips dropping)
  g.lean = L(g.lean, (5 + 1.1 * w + 7 * go + 2 * dr - 12 * br) * DEG);
  g.arm = L(g.arm, (14 + 3.8 * w) * (1 - 0.35 * dr) * DEG);
  g.elbow = L(g.elbow, (70 + 3 * w) * DEG); g.elbowSwing = L(g.elbowSwing, 10 * DEG);
}
/**
 * The swinging leg's knee driven up and forward at pace (`w`). Only a foot that moves over the ground (≥ 1.5 m/s: in the air) is touched,
 * the planted one keeps its spot; the lift fades as the foot slows to meet the ground.
 */
function kneeDrive(b: Bones, mem: PoseMem, w: number, skip: 1 | -1 | 0, gy: number) {
  for (const s of [1, -1] as const) {
    if (s === skip) continue;
    const th = s > 0 ? b.thR : b.thL, sh = s > 0 ? b.shR : b.shL;
    (s > 0 ? b.ftR : b.ftL).getWorldPosition(A1);
    const air = smooth(1.5, 4, s > 0 ? mem.vR : mem.vL) * smooth(0.14, 0.24, A1.y - gy) * w;
    if (air <= 0.01) continue;
    const a = swingOf(th, sh);
    if (a > -0.2) turn(th, R, 0.24 * air * smooth(-0.2, 0.4, a));                   // (less than a sprinter's: both knees up at once is a hop)                   // the knee up in front, more the further it has come through
  }
}
const F0 = new THREE.Vector3(), F1 = new THREE.Vector3(), K0 = new THREE.Vector3(), K1 = new THREE.Vector3(), HP = new THREE.Vector3();
const FQ0 = new THREE.Quaternion(), FQ1 = new THREE.Quaternion();
/**
 * Leans the body into a turn by `angle` (rad, + to the right) from the ground under the hips — the hips carried over to the inside and turned
 * with everything above them — while the feet stay exactly where the gait has them (the legs reach back down to them, the knees bent as
 * they were, the soles as they were).
 */
function bankHips(h: Humanoid, b: Bones, angle: number) {
  if (Math.abs(angle) < 2e-3 || !b.hips.parent) return;
  h.group.updateMatrixWorld(true);
  b.ftL.getWorldPosition(F0); b.ftR.getWorldPosition(F1); b.ftL.getWorldQuaternion(FQ0); b.ftR.getWorldQuaternion(FQ1);
  // each knee's way: from the middle of hip and ankle to the knee
  b.thL.getWorldPosition(A1); b.shL.getWorldPosition(K0); K0.sub(A1.add(F0).multiplyScalar(0.5));
  b.thR.getWorldPosition(A1); b.shR.getWorldPosition(K1); K1.sub(A1.add(F1).multiplyScalar(0.5));
  b.hips.getWorldPosition(HP);
  const gy = h.group.position.y, up = HP.y - gy;
  HP.addScaledVector(R, Math.sin(angle) * up); HP.y = gy + Math.cos(angle) * up;
  b.hips.parent.worldToLocal(HP); b.hips.position.copy(HP);
  turn(b.hips, N, angle);
  legTo(h, 'L', F0, K0, 1); b.ftL.parent!.getWorldQuaternion(QP); b.ftL.quaternion.copy(QP.invert().multiply(FQ0)); b.ftL.updateMatrixWorld(true);
  legTo(h, 'R', F1, K1, 1); b.ftR.parent!.getWorldQuaternion(QP); b.ftR.quaternion.copy(QP.invert().multiply(FQ1)); b.ftR.updateMatrixWorld(true);
}
/** Each ankle's speed over the ground since last frame (world, m/s): from the gait's pose, before any overlay. */
function footSpeeds(b: Bones, mem: PoseMem) {
  const dt = mem.dt;
  for (const s of [1, -1] as const) {
    const at = s > 0 ? mem.fR : mem.fL;
    (s > 0 ? b.ftR : b.ftL).getWorldPosition(A1);
    const v = Number.isNaN(at.x) || dt <= 0 ? 0 : Math.hypot(A1.x - at.x, A1.z - at.z) / dt;
    if (s > 0) mem.vR = v < 30 ? v : 0; else mem.vL = v < 30 ? v : 0;
    at.copy(A1);
  }
}

/** The celebrations (by pitch number): arms out like a plane, a finger to the sky, the old jump for joy, sabar steps, jumps, the knee slide. */
export type CheerKind = 'plane' | 'sky' | 'joy' | 'sabar' | 'jump' | 'knees';
const CHEERS: readonly CheerKind[] = ['plane', 'sky', 'joy', 'sabar', 'jump', 'knees'];
export const cheerKind = (sid: number): CheerKind => CHEERS[((sid % CHEERS.length) + CHEERS.length) % CHEERS.length];   // (neighbouring numbers: different ones)

/** The clip a state holds the body in (null: its own run). */
export function poseClip(p: CampViewPlayer): Clip | null {
  if (p.st === ST.cheer) {
    if (Math.hypot(p.vx, p.vz) >= 1.4) return null;
    const c = cheerKind(p.sid);
    return c === 'joy' ? 'Celebrate' : c === 'knees' ? (p.t > 0.4 ? 'Kneel' : null) : null;
  }
  if (p.st === ST.down) return p.t < p.d - 0.28 ? 'Lie' : null;
  return null;
}
/**
 * The body's lean and lift for its state, eased (`mem`), applied to the humanoid's group: call after placing it. Returns true while the group is
 * leaned (its yaw order is then YXZ: lean after turn).
 */
export function poseLean(h: Humanoid, mem: PoseMem, p: CampViewPlayer, dt: number, groundY: number) {
  mem.dt = dt > 0 ? Math.min(dt, 0.1) : mem.dt;
  CHECKS.__campBodies?.set(p.sid, h);
  const sp = Math.hypot(p.vx, p.vz), ddt = mem.dt, was = mem.sp;
  // the body's own stride (the gait's run tuned for the match: tuneRun)
  h.gaitTune = (mem.tune ??= (g: GaitParams, v: number) => tuneRun(g, v, mem));
  // the speed's change, smoothed: a hard stop shows as a strong deceleration
  mem.acc = ease(mem.acc, (sp - mem.sp) / ddt, 18, ddt); mem.sp = sp;
  // the run's rate of turn (rad/s), eased: the bank into a turn
  const hd = Math.atan2(p.vx, p.vz), rate = sp > 1.5 && was > 1.5 ? clamp(wrap(hd - mem.hd) / ddt, -6, 6) : 0;
  mem.om = ease(mem.om, rate, 8, ddt); mem.hd = hd;
  const stop = p.st === ST.free && sp > 0.6 ? smooth(12, 26, -mem.acc) : 0;
  mem.brake = stop > mem.brake ? ease(mem.brake, stop, 25, ddt) : ease(mem.brake, stop, 4, ddt);
  let tx = 0, tz = 0, lift = 0;
  if (p.st === ST.slide) { tx = -1.05; lift = 0.1; }
  else if (p.st === ST.dive) {
    const u = smooth(0, 0.22, p.t) * (1 - smooth(p.d - 0.25, p.d, p.t));
    tz = -p.side * 1.3 * u; lift = 0.15 * u;
  } else if (p.st === ST.stun) {
    const w = Math.sin(Math.min(1, p.t / Math.max(0.1, p.d)) * Math.PI);
    tx = 0.16 * w; tz = (hash(p.sid, 31) < 0.5 ? 1 : -1) * 0.12 * w;
  } else if (p.st === ST.follow && KICK_KINDS[p.k] === 'shot') {
    // the striker's skip through the ball
    const u = clamp(p.t / Math.max(0.05, p.d), 0, 1);
    lift = 0.05 * Math.sin(u * Math.PI); tx = 0.08 * Math.sin(u * Math.PI);
  } else if (p.st === ST.free || p.st === ST.cheer) {
    // the run: the body banks into a turn as far as the turn needs (the pull toward its centre against the weight), from the feet. No lean of
    // the whole body forward or back: the planted foot would leave its spot on the ground (the trunk leans instead, in the stride: tuneRun)
    // (the bank is put on the hips over the planted feet, poseRun: bankHips — the whole body turned about its origin would push the inside
    // foot into the ground)
    const bank = sp > 1.5 && p.st === ST.free ? -clamp(Math.atan(mem.om * sp / 9.8) * 0.6, -0.22, 0.22) * smooth(1.5, 3, sp) : 0;
    mem.bank = ease(mem.bank, bank, 7, ddt);
    if (p.st === ST.cheer) {
      const c = cheerKind(p.sid);
      if (c === 'plane') tz += 0.22 * Math.sin(p.t * 2.4) * mem.cheer;                      // banking, wings out
      if (c === 'jump' && sp < 1.4) lift = 0.32 * Math.abs(Math.sin(p.t * Math.PI / 0.7)) * smooth(0.3, 0.6, p.t);
      if (c === 'sabar' && sp < 1.4) lift = 0.05 * Math.abs(Math.sin(p.t * Math.PI * 2.2)) * mem.cheer;
      if (c === 'knees' && sp < 1.4) tx -= 0.2 * smooth(0.4, 0.9, p.t);                       // on the knees, the back arched
    }
  }
  const k = Math.min(1, dt * (p.st === ST.free || p.st === ST.cheer ? 7 : 16));
  mem.tiltX += (tx - mem.tiltX) * k; mem.tiltZ += (tz - mem.tiltZ) * k; mem.lift += (lift - mem.lift) * k;
  const g = h.group;
  g.rotation.order = 'YXZ';
  g.rotation.x = Math.abs(mem.tiltX) > 1e-3 ? mem.tiltX : 0; g.rotation.z = Math.abs(mem.tiltZ) > 1e-3 ? mem.tiltZ : 0;
  g.position.y = groundY + mem.lift;
}

/** The ball's motion (world), measured from frame to frame: a touch is a sudden change of its velocity near a foot. */
function watchBall(mem: PoseMem, ball: THREE.Vector3): number {
  const dt = mem.dt;
  let kick = 0;
  if (mem.seen && dt > 0) {
    const vx = (ball.x - mem.bx) / dt, vz = (ball.z - mem.bz) / dt;
    if (Math.hypot(vx - mem.bvx, vz - mem.bvz) < 40) { kick = Math.hypot(vx - mem.bvx, vz - mem.bvz); mem.bvx = vx; mem.bvz = vz; }
    else { mem.bvx = 0; mem.bvz = 0; }                                       // a jump of the ball (a restart): no velocity
  }
  mem.touchAt.set(mem.bx, mem.by, mem.bz);
  mem.bx = ball.x; mem.by = ball.y; mem.bz = ball.z; mem.seen = true;
  return kick;
}

/**
 * On the move (free, or celebrating on the run): the athlete's run, the plant, the dribble and its touches, the first touch. `ball`: its centre.
 */
function poseRun(h: Humanoid, b: Bones, mem: PoseMem, p: CampViewPlayer, ball: THREE.Vector3, kick: number) {
  const dt = mem.dt, sp = Math.hypot(p.vx, p.vz), g = h.group.position;
  const run = smooth(2.5, JOG, sp), sprint = smooth(JOG - 0.3, SPRINT, sp);
  footSpeeds(b, mem);
  bankHips(h, b, mem.bank);
  // the ball, from the body: at the feet and in front (a dribble), coming in (a first touch)
  const rx = ball.x - g.x, rz = ball.z - g.z, d = Math.hypot(rx, rz), low = ball.y - g.y < 0.55;
  const ahead = d > 1e-3 ? (rx * N.x + rz * N.z) / d : 0;
  const atFoot = p.st === ST.free && low && d < 1.25 && ahead > 0.1 && sp > 0.4;
  mem.drib = ease(mem.drib, atFoot ? 1 : 0, atFoot ? 8 : 4, dt);
  const close = d > 1e-3 ? -(rx * mem.bvx + rz * mem.bvz) / d : 0;           // the ball's speed toward the body
  const keeper = !!campKitInfo(h)?.keeper;
  // a keeper sets himself (knees bent, weight forward, hands low and ready) for a ball struck at him
  mem.ready = ease(mem.ready, keeper && p.st === ST.free && d < 22 && d > 0.8 && close > 6 && ball.y - g.y < 2.6 ? 1 : 0, 9, dt);
  const coming = p.st === ST.free && low && d < 3.2 && d > 0.35 && close > 3.5 && !atFoot && mem.ready < 0.3;
  if (coming && mem.trap < 0.05) mem.trapSide = (rx * R.x + rz * R.z) >= 0 ? 1 : -1;   // the foot on the ball's side
  mem.trap = ease(mem.trap, coming ? 1 : 0, coming ? 9 : 7, dt);
  // a touch: the ball pushed on near a foot
  if (p.st === ST.free && kick > 1.6 && d < 1.1 && low && mem.touchT >= TOUCH_LEN * 0.6) { mem.touchT = 0; mem.touchSide = (rx * R.x + rz * R.z) >= 0 ? 1 : -1; }
  else mem.touchT += dt;
  // the body (the stride itself, its lean and its arms are the gait's: tuneRun): the plant's hips down, the dribbler a little lower and over
  // the ball, eyes down; a keeper set
  const dr = mem.drib;
  crouch(h, 0.05 * mem.brake + 0.025 * dr + 0.03 * mem.trap + 0.14 * mem.ready);
  bend(h, (0.03 * run + 0.04 * sprint) * (1 - mem.brake) + 0.06 * dr + 0.08 * mem.trap + 0.24 * mem.ready);
  // the arms: a little out for balance on the ball and on the first touch, forward to brace a stop
  arms(b, 1, 0.1 * dr, 0.16 * dr + 0.15 * mem.trap + 0.2 * mem.brake, 0.3 * mem.brake);
  const touching = mem.touchT < TOUCH_LEN;
  kneeDrive(b, mem, sprint * (1 - 0.5 * dr) * (1 - mem.brake), touching ? mem.touchSide : mem.trap > 0.2 ? mem.trapSide : 0, g.y);
  // a touch: the foot to where the ball was, the toes down along the push
  if (touching) {
    const w = Math.sin((mem.touchT / TOUCH_LEN) * Math.PI) * 0.75, leg = mem.touchSide > 0 ? 'R' : 'L';
    T.copy(mem.touchAt).addScaledVector(N, -(BALL_R + 0.02)); T.y = Math.max(g.y + 0.09, mem.touchAt.y - 0.02);
    legTo(h, leg, T, P.copy(N).addScaledVector(UP, 0.4), w);
    pointFoot(h, leg, P.copy(N).addScaledVector(UP, -0.5).normalize(), w);
  } else if (mem.trap > 0.02) {
    // the first touch: the inside of the foot offered across the ball's line, a little off the ground, drawn back as it arrives (the cushion)
    const leg = mem.trapSide > 0 ? 'R' : 'L', s = mem.trapSide, reachOut = 0.18 + 0.2 * clamp((d - 0.4) / 2.4, 0, 1);
    T.set(rx, 0, rz).normalize();
    P.copy(g).addScaledVector(T, reachOut).addScaledVector(R, s * 0.12); P.y = g.y + 0.1 + 0.06 * clamp((ball.y - g.y - BALL_R) / 0.3, 0, 1);
    legTo(h, leg, P, H1.copy(N).addScaledVector(UP, 0.3).addScaledVector(R, s * 0.6), mem.trap * 0.85);
    pointFoot(h, leg, H1.copy(N).multiplyScalar(0.3).addScaledVector(R, s).normalize(), mem.trap * 0.85);
  }
  if (mem.ready > 0.02) {
    reach(h, 'R', bodyPoint(h, 0.38, 0.95, 0.3, H1), H2.set(0, -1, 0).add(R), mem.ready);
    reach(h, 'L', bodyPoint(h, 0.38, 0.95, -0.3, H1), H2.set(0, -1, 0).sub(R), mem.ready);
  }
  if (dr > 0.02) nod(h, 0.28 * dr);
}

/** A celebration over the clip (`kind`: by pitch number); `w` its weight. */
function poseCheer(h: Humanoid, p: CampViewPlayer, w: number) {
  const kind = cheerKind(p.sid), t = p.t, moving = Math.hypot(p.vx, p.vz) >= 1.4;
  const lr: 1 | -1 = hash(p.sid, 22) < 0.5 ? 1 : -1;
  switch (kind) {
    case 'plane': {
      // wings out, level with the shoulders, the palms down
      reach(h, 'R', bodyPoint(h, -0.05, 1.42, 0.85, H1), P.set(0, 1, 0), w);
      reach(h, 'L', bodyPoint(h, -0.05, 1.42, -0.85, H2), P.set(0, 1, 0), w);
      break;
    }
    case 'sky': {
      // a finger to the sky, the other hand on the badge, the face up
      const pt = Math.sin(t * 3) * 0.05;
      reach(h, lr > 0 ? 'R' : 'L', bodyPoint(h, 0.12, 2.15 + pt, lr * 0.3, H1), P.copy(R).multiplyScalar(lr), w);
      if (!moving) reach(h, lr > 0 ? 'L' : 'R', bodyPoint(h, 0.2, 1.35, -lr * 0.1, H2), P.set(0, -1, 0).addScaledVector(R, -lr), w * 0.9);
      nod(h, -0.35 * w);
      break;
    }
    case 'joy': {
      // the Celebrate clip standing; on the run, both fists pumped
      if (moving) {
        const u = 0.5 + 0.5 * Math.sin(t * 9);
        reach(h, 'R', bodyPoint(h, 0.1, 1.55 + 0.45 * u, 0.3, H1), P.copy(R), w);
        reach(h, 'L', bodyPoint(h, 0.1, 1.55 + 0.45 * (1 - u), -0.3, H2), P.copy(R).negate(), w);
      }
      break;
    }
    case 'sabar': {
      // sabar steps: a knee thrown up high in turn, the arms flung up and out with it, the body bouncing
      const ph = t * Math.PI * 2.2, a = Math.sin(ph), leg = a > 0 ? 'R' : 'L', s = a > 0 ? 1 : -1, up = Math.abs(a);
      if (!moving) {
        crouch(h, 0.05 + 0.04 * up);
        T.copy(bodyPoint(h, 0.32, 0.22 + 0.35 * up, s * 0.16, T));
        legTo(h, leg, T, P.copy(N).addScaledVector(UP, 0.6), w * smooth(0.15, 0.6, up));
      }
      reach(h, s > 0 ? 'L' : 'R', bodyPoint(h, 0.25, 1.75 + 0.25 * up, -s * 0.55, H1), P.copy(R).multiplyScalar(-s), w);
      reach(h, s > 0 ? 'R' : 'L', bodyPoint(h, 0.2, 1.05, s * 0.5, H2), P.set(0, -1, 0), w * 0.7);
      bend(h, 0.12 * w * up);
      break;
    }
    case 'jump': {
      // jumps, both arms up, the knees tucked at the top
      const top = Math.abs(Math.sin(t * Math.PI / 0.7)) * (moving ? 0 : 1);
      reach(h, 'R', bodyPoint(h, 0.1, 2.05, 0.35, H1), P.copy(R), w);
      reach(h, 'L', bodyPoint(h, 0.1, 2.05, -0.35, H2), P.copy(R).negate(), w);
      if (top > 0.2) {
        legTo(h, 'R', bodyPoint(h, 0.12, 0.38, 0.14, T), P.copy(N).addScaledVector(UP, 0.5), w * smooth(0.2, 0.8, top));
        legTo(h, 'L', bodyPoint(h, 0.12, 0.38, -0.14, T), P.copy(N).addScaledVector(UP, 0.5), w * smooth(0.2, 0.8, top));
      }
      break;
    }
    case 'knees': {
      // on the knees (the Kneel clip), the arms wide and up, the head back to the crowd
      const s = moving ? 0.6 : smooth(0.4, 0.9, t);
      reach(h, 'R', bodyPoint(h, 0.05, (moving ? 1.6 : 1.25) + 0.15 * Math.sin(t * 2), 0.8, H1), P.set(0, 1, 0), w * s);
      reach(h, 'L', bodyPoint(h, 0.05, (moving ? 1.6 : 1.25) + 0.15 * Math.sin(t * 2 + 1), -0.8, H2), P.set(0, 1, 0), w * s);
      nod(h, -0.4 * w * s);
      break;
    }
  }
}

/**
 * The overlay of a body's state (call from `Humanoid.overlay`, after the clip's pose): `ball` is the ball's centre in the world now. Returns the gap
 * between the instep and the ball at a kick's contact frame (m), else null.
 */
export function poseState(h: Humanoid, mem: PoseMem, p: CampViewPlayer, ball: THREE.Vector3): number | null {
  if (p.st !== mem.st) {
    // a kick's follow-through keeps its wind-up's key (one swing); any other change of state starts a new pose
    if (!(mem.st === ST.windup && p.st === ST.follow)) { mem.key = {}; mem.struck = false; }
    mem.st = p.st;
  }
  const yaw = h.group.rotation.y, side = p.side;
  N.set(Math.sin(yaw), 0, Math.cos(yaw)); R.set(-Math.cos(yaw), 0, Math.sin(yaw));
  const kick = watchBall(mem, ball);
  mem.cheer = ease(mem.cheer, p.st === ST.cheer ? 1 : 0, 5, mem.dt);
  const bn = bonesOf(h);
  switch (p.st) {
    case ST.free: case ST.cheer: {
      if (!bn) return null;
      h.group.updateMatrixWorld(true);
      if (p.st === ST.free) poseRun(h, bn, mem, p, ball, kick);
      else {
        mem.drib = mem.trap = mem.ready = 0; mem.touchT = 9;
        if (Math.hypot(p.vx, p.vz) >= 1.4) poseRun(h, bn, mem, p, ball, 0);
        poseCheer(h, p, mem.cheer);
      }
      return null;
    }
    case ST.windup: case ST.follow: {
      const kind = KICK_KINDS[p.k] ?? 'pass';
      if (kind === 'throw' && !campKitInfo(h)?.keeper) {
        // a throw-in: both hands come over the head with the ball and through, the body arched back then forward
        const u = p.st === ST.windup ? clamp(p.t / Math.max(0.05, p.d), 0, 1) : 1, w = p.st === ST.windup ? 1 : 1 - smooth(0, 1, p.t / Math.max(0.05, p.d));
        const at = bodyPoint(h, -0.15 + 0.6 * u, 2.0 - 0.25 * u, 0, T);
        reach(h, 'R', H1.copy(at).addScaledVector(R, 0.12), P.copy(R).addScaledVector(UP, 0.3), w);
        reach(h, 'L', H2.copy(at).addScaledVector(R, -0.12), P.copy(R).multiplyScalar(-1).addScaledVector(UP, 0.3), w);
        throwFeet(h, bn, u);
        return null;
      }
      if (kind === 'throw') {
        // the keeper's throw: the arms come through from the chest
        const u = p.st === ST.windup ? clamp(p.t / Math.max(0.05, p.d), 0, 1) : 1, w = p.st === ST.windup ? 1 : 1 - smooth(0, 1, p.t / Math.max(0.05, p.d));
        const at = bodyPoint(h, 0.25 + 0.4 * u, 1.15 + 0.15 * u, 0, T);
        reach(h, 'R', H1.copy(at).addScaledVector(R, 0.12), P.copy(R).addScaledVector(UP, -0.4), w);
        reach(h, 'L', H2.copy(at).addScaledVector(R, -0.12), P.copy(R).multiplyScalar(-1).addScaledVector(UP, -0.4), w);
        return null;
      }
      const pk = kind === 'shot' || kind === 'clear' ? 'shot' : 'pass';
      const strong = pk === 'shot' ? 1 : kind === 'lob' || kind === 'through' ? 0.6 : 0.35;
      if (p.st === ST.windup && !p.hit) {
        mem.contact.copy(ball);
        const u = clamp(p.t / Math.max(0.05, p.d), 0, 1);
        poseKick(h, mem, mem.key, pk, side, yaw, ball, true, false, u, 0);
        // the kicking side's arm drawn back with the leg (more for a strike)
        reach(h, side > 0 ? 'R' : 'L', bodyPoint(h, -0.3 * strong, 1.0 + 0.1 * strong, side * 0.38, H1), P.copy(R).multiplyScalar(side).addScaledVector(UP, -0.3), 0.5 * strong * smooth(0, 0.6, u));
        return null;
      }
      // the contact (once), then the follow-through: the foot on the ball where it was when struck
      const now = !mem.struck; mem.struck = true;
      const post = p.st === ST.follow ? clamp(p.t / Math.max(0.05, p.d), 0, 1) : 0;
      const gap = poseKick(h, mem, mem.key, pk, side, yaw, mem.contact, false, now, 1, post);
      // the arms come through: the kicking side's forward across the body, the other out wide for balance
      const w = strong * Math.sin(Math.min(1, post * 1.3 + 0.2) * Math.PI) * 0.6;
      if (w > 0.01) {
        reach(h, side > 0 ? 'R' : 'L', bodyPoint(h, 0.35, 1.15, -side * 0.05, H1), P.set(0, -1, 0).addScaledVector(R, side), w);
        reach(h, side > 0 ? 'L' : 'R', bodyPoint(h, -0.05, 1.3, -side * 0.7, H2), P.set(0, -1, 0).addScaledVector(R, -side), w);
      }
      return gap;
    }
    case ST.tackle: {
      // the set, the lunging foot to the ball (or a stride ahead), the recovery; the arms out wide for balance on the lunge
      const reachT = TACKLE_SET + 0.17, before = p.t < reachT && !p.hit;
      const near = Math.hypot(ball.x - h.group.position.x, ball.z - h.group.position.z) < 1.5 && ball.y - h.group.position.y < 0.7;
      const at = near ? B.copy(ball) : bodyPoint(h, 0.85, BALL_R + 0.02, -side * 0.1, B);
      const now = !before && !mem.struck; if (!before) mem.struck = true;
      crouch(h, 0.07 * smooth(TACKLE_SET, reachT, p.t) * (1 - smooth(reachT + 0.1, p.d, p.t)));
      bend(h, 0.22 * smooth(0, reachT, p.t));
      poseKick(h, mem, mem.key, 'tackle', side, yaw, at, before, now, clamp(p.t / reachT, 0, 1), before ? 0 : clamp((p.t - reachT) / Math.max(0.05, p.d - reachT), 0, 1));
      const w = smooth(0, 0.15, p.t) * (1 - smooth(p.d - 0.12, p.d, p.t));
      reach(h, side > 0 ? 'L' : 'R', bodyPoint(h, -0.1, 1.15, -side * 0.7, H1), P.set(0, -1, 0).addScaledVector(R, -side), 0.7 * w);
      reach(h, side > 0 ? 'R' : 'L', bodyPoint(h, 0.25, 1.0, side * 0.55, H2), P.set(0, -1, 0).addScaledVector(R, side), 0.5 * w);
      return null;
    }
    case ST.slide: {
      // on the hip, the leading leg stretched out along the ground, the trailing one folded under; a hand down to the ground behind, the other up
      const w = smooth(0, 0.12, p.t);
      crouch(h, 0.2 * w);                                                       // the trailing leg folded under
      const toe = bodyPoint(h, 1.0, 0.1, -side * 0.12, T);
      legTo(h, side > 0 ? 'R' : 'L', toe, P.copy(UP).addScaledVector(N, 0.2), w);
      pointFoot(h, side > 0 ? 'R' : 'L', P.copy(N).addScaledVector(UP, 0.25).normalize(), w);
      reach(h, side > 0 ? 'L' : 'R', bodyPoint(h, -0.35, 0.25, -side * 0.45, H1), P.copy(R).multiplyScalar(-side).addScaledVector(UP, 0.5), 0.8 * w);
      reach(h, side > 0 ? 'R' : 'L', bodyPoint(h, 0.25, 1.35, side * 0.5, H2), P.set(0, -1, 0), 0.6 * w);
      return null;
    }
    case ST.stun: {
      // knocked off balance: the chest folds, the arms thrown out unevenly to catch it, the head snaps
      const w = Math.sin(clamp(p.t / Math.max(0.1, p.d), 0, 1) * Math.PI), s = hash(p.sid, 31) < 0.5 ? 1 : -1;
      crouch(h, 0.08 * w); bend(h, 0.3 * w);
      reach(h, 'R', bodyPoint(h, 0.15, 1.2 + 0.3 * s, 0.65, H1), P.set(0, -1, 0), 0.75 * w);
      reach(h, 'L', bodyPoint(h, 0.25, 1.2 - 0.3 * s, -0.6, H2), P.set(0, -1, 0), 0.75 * w);
      nod(h, -0.25 * w);
      return null;
    }
    case ST.skill: {
      const kind = SKILL_KINDS[p.k], u = clamp(p.t / Math.max(0.05, p.d), 0, 1), leg = side > 0 ? 'R' : 'L';
      const close = Math.hypot(ball.x - h.group.position.x, ball.z - h.group.position.z) < 1.4;
      const c = close ? B.copy(ball) : bodyPoint(h, 0.5, BALL_R, 0, B);
      const w = Math.sin(u * Math.PI);
      if (kind === 'stepover') {
        // the leg goes over and round the ball, outside to inside, without touching it
        const a = -Math.PI * 0.5 + u * Math.PI * 1.6;
        T.copy(c).addScaledVector(R, -side * Math.cos(a) * 0.3).addScaledVector(N, Math.sin(a) * 0.26 + 0.05); T.y = c.y + 0.16 + 0.12 * Math.sin(u * Math.PI);
        crouch(h, 0.06 * w); bend(h, 0.1 * w);
        legTo(h, leg, T, P.copy(N).addScaledVector(UP, 0.5).addScaledVector(R, -side * 0.3), smooth(0, 0.2, u) * (1 - smooth(0.8, 1, u)));
        // the shoulders sell the way he is NOT going
        reach(h, side > 0 ? 'L' : 'R', bodyPoint(h, 0.25, 1.1, side * 0.55, H1), P.set(0, -1, 0), 0.5 * w);
      } else if (kind === 'dragback') {
        // the sole on top of the ball, pulled back
        T.copy(c); T.y = c.y + BALL_R + 0.05;
        crouch(h, 0.05 * w);
        legTo(h, leg, T, P.copy(N).addScaledVector(UP, 0.7), smooth(0, 0.25, u) * (1 - smooth(0.6, 0.95, u)));
        bend(h, -0.08 * w);
        reach(h, side > 0 ? 'L' : 'R', bodyPoint(h, 0.1, 1.15, -side * 0.6, H1), P.set(0, -1, 0), 0.5 * w);
      } else {
        // petit pont: a poke with the toe, then the shoulder dropped to go round
        if (u < 0.35) poseKick(h, mem, mem.key, 'touch', side, yaw, c, true, false, u / 0.35, 0);
        bend(h, 0.14 * w);
      }
      return null;
    }
    case ST.dive: {
      const w = smooth(0, 0.18, p.t) * (1 - smooth(p.d - 0.2, p.d, p.t));
      // the body's own up (the group leans into the dive): the arms stretched past the head, along it
      GU.set(0, 1, 0).applyQuaternion(h.group.quaternion);
      const near = Math.hypot(ball.x - h.group.position.x, ball.z - h.group.position.z) < 2.2;
      if (near) T.copy(ball);
      else { bn?.head.getWorldPosition(T); T.addScaledVector(GU, 0.45).addScaledVector(N, 0.15); }
      AX.copy(N).negate();
      reach(h, 'R', H1.copy(T).addScaledVector(R, 0.1), AX, w);
      reach(h, 'L', H2.copy(T).addScaledVector(R, -0.1), AX, w);
      // the legs long and together under the body, the upper one a little raised
      if (bn) {
        bn.thR.getWorldPosition(A1); A1.addScaledVector(GU, -0.9).addScaledVector(R, -0.04 + (side < 0 ? 0.12 : 0));
        legTo(h, 'R', A1, N, 0.7 * w);
        bn.thL.getWorldPosition(A2); A2.addScaledVector(GU, -0.9).addScaledVector(R, 0.04 - (side > 0 ? 0.12 : 0));
        legTo(h, 'L', A2, N, 0.7 * w);
      }
      return null;
    }
    case ST.hold: {
      // the ball in both hands: at the chest (a keeper), or lifted above the head for a throw-in — the elbows out and up, the feet set apart
      const over = ball.y - h.group.position.y > 1.4, up = over ? 0.55 : -0.5;
      reach(h, 'R', H1.copy(ball).addScaledVector(R, BALL_R + 0.02), P.copy(R).addScaledVector(UP, up).addScaledVector(N, over ? -0.3 : 0), 1);
      reach(h, 'L', H2.copy(ball).addScaledVector(R, -BALL_R - 0.02), P.copy(R).multiplyScalar(-1).addScaledVector(UP, up).addScaledVector(N, over ? -0.3 : 0), 1);
      if (over) throwFeet(h, bn, 0);
      return null;
    }
  }
  return null;
}
/**
 * A throw-in's feet (the law: both on the ground, behind the line): one a stride ahead of the other, set apart; the back foot's toe dragged
 * forward through the throw (`u` 0…1), never lifted.
 */
function throwFeet(h: Humanoid, bn: ReturnType<typeof bonesOf> | null | undefined, u: number) {
  if (!bn) return;
  GU.set(0, 1, 0);
  bn.thL.getWorldPosition(A2); A2.addScaledVector(GU, -0.86).addScaledVector(N, 0.26).addScaledVector(R, -0.06);
  legTo(h, 'L', A2, N, 0.8);
  bn.thR.getWorldPosition(A1); A1.addScaledVector(GU, -0.86).addScaledVector(N, -0.22 + 0.2 * u).addScaledVector(R, 0.06);
  legTo(h, 'R', A1, N, 0.8);
}
/**
 * Whether a state needs the overlay every frame (the humanoid's level of detail must not skip it): every state but lying on the ground (the run
 * and the celebrations are layered too).
 */
export const posed = (p: CampViewPlayer) => p.st !== ST.down;
