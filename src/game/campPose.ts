import * as THREE from 'three';
import type { Humanoid } from '../actors/humanoid';
import { bend, bodyPoint, crouch, legTo, pointFoot, reach } from '../actors/gesture';
import { BALL_R } from './footballSim';
import { poseKick } from './football';
import { KICK_KINDS, SKILL_KINDS, ST, TACKLE_SET } from '../multiplayer/campEngine';
import type { CampViewPlayer } from '../online/campClient';

/**
 * Grand Camp 2: a body doing what the match says it does (src/multiplayer/campEngine.ts ST), on top of its run: the leg of a pass or a shot swung
 * onto the ball (football.ts `poseKick`: the instep on the ball at the contact), a tackle's lunging foot, a slide on the ground, a stumble, a
 * leg-over round the ball, the sole of a drag-back, a keeper's dive and hands, a goal celebrated. One function for every body of a match — the
 * player's own and everyone else's — so a move looks the same whoever makes it.
 */
export interface PoseMem {
  k: unknown; s0: THREE.Vector3;
  /** The state being posed and its key (a new one per state entered), the ball where the foot met it. */
  st: number; key: object; contact: THREE.Vector3; struck: boolean;
  /** The body's lean, eased: back (a slide, lying down), to the side (a dive), and its lift off the ground. */
  tiltX: number; tiltZ: number; lift: number;
}
export const newPoseMem = (): PoseMem => ({ k: null, s0: new THREE.Vector3(), st: -1, key: {}, contact: new THREE.Vector3(), struck: false, tiltX: 0, tiltZ: 0, lift: 0 });

const UP = new THREE.Vector3(0, 1, 0);
const N = new THREE.Vector3(), R = new THREE.Vector3(), T = new THREE.Vector3(), P = new THREE.Vector3(), H1 = new THREE.Vector3(), H2 = new THREE.Vector3(), B = new THREE.Vector3();
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** The clip a state holds the body in (null: its own run). */
export function poseClip(p: CampViewPlayer): 'Celebrate' | 'Lie' | null {
  if (p.st === ST.cheer) return Math.hypot(p.vx, p.vz) < 1.4 ? 'Celebrate' : null;
  if (p.st === ST.down) return p.t < p.d - 0.28 ? 'Lie' : null;
  return null;
}
/**
 * The body's lean and lift for its state, eased (`mem`), applied to the humanoid's group: call after placing it. Returns true while the group is
 * leaned (its yaw order is then YXZ: lean after turn).
 */
export function poseLean(h: Humanoid, mem: PoseMem, p: CampViewPlayer, dt: number, groundY: number) {
  let tx = 0, tz = 0, lift = 0;
  if (p.st === ST.slide) { tx = -1.05; lift = 0.1; }
  else if (p.st === ST.dive) {
    const u = smooth(0, 0.22, p.t) * (1 - smooth(p.d - 0.25, p.d, p.t));
    tz = -p.side * 1.3 * u; lift = (0.25 + Math.min(1.2, Math.max(0, p.lz * 0 + 0)) ) * u * 0.6;
  } else if (p.st === ST.stun) tx = 0.16 * Math.sin(Math.min(1, p.t / Math.max(0.1, p.d)) * Math.PI);
  else if (p.st === ST.free) {
    // the run: the chest goes forward with the pace (a sprint: well over the ball), the body banks into a turn
    const sp = Math.hypot(p.vx, p.vz);
    if (sp > 1.5) {
      tx = 0.02 + 0.15 * Math.min(1, Math.max(0, (sp - 2.5) / 4.2));
      const off = Math.atan2(Math.sin(Math.atan2(p.vx, p.vz) - p.f), Math.cos(Math.atan2(p.vx, p.vz) - p.f));
      tz = -Math.max(-0.2, Math.min(0.2, off * 0.45)) * Math.min(1, sp / 6);
    }
  }
  const k = Math.min(1, dt * (p.st === ST.free ? 7 : 16));
  mem.tiltX += (tx - mem.tiltX) * k; mem.tiltZ += (tz - mem.tiltZ) * k; mem.lift += (lift - mem.lift) * k;
  const g = h.group;
  g.rotation.order = 'YXZ';
  g.rotation.x = Math.abs(mem.tiltX) > 1e-3 ? mem.tiltX : 0; g.rotation.z = Math.abs(mem.tiltZ) > 1e-3 ? mem.tiltZ : 0;
  g.position.y = groundY + mem.lift;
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
  switch (p.st) {
    case ST.windup: case ST.follow: {
      const kind = KICK_KINDS[p.k] ?? 'pass';
      if (kind === 'throw') {
        // the keeper's throw: the arms come through from the chest
        const u = p.st === ST.windup ? clamp(p.t / Math.max(0.05, p.d), 0, 1) : 1, w = p.st === ST.windup ? 1 : 1 - smooth(0, 1, p.t / Math.max(0.05, p.d));
        const at = bodyPoint(h, 0.25 + 0.4 * u, 1.15 + 0.15 * u, 0, T);
        reach(h, 'R', H1.copy(at).addScaledVector(R, 0.12), P.copy(R).addScaledVector(UP, -0.4), w);
        reach(h, 'L', H2.copy(at).addScaledVector(R, -0.12), P.copy(R).multiplyScalar(-1).addScaledVector(UP, -0.4), w);
        return null;
      }
      const pk = kind === 'shot' || kind === 'clear' ? 'shot' : 'pass';
      if (p.st === ST.windup && !p.hit) {
        mem.contact.copy(ball);
        const u = clamp(p.t / Math.max(0.05, p.d), 0, 1);
        poseKick(h, mem, mem.key, pk, side, yaw, ball, true, false, u, 0);
        return null;
      }
      // the contact (once), then the follow-through: the foot on the ball where it was when struck
      const now = !mem.struck; mem.struck = true;
      const post = p.st === ST.follow ? clamp(p.t / Math.max(0.05, p.d), 0, 1) : 0;
      return poseKick(h, mem, mem.key, pk, side, yaw, mem.contact, false, now, 1, post);
    }
    case ST.tackle: {
      // the set, the lunging foot to the ball (or a stride ahead), the recovery
      const reachT = TACKLE_SET + 0.17, before = p.t < reachT && !p.hit;
      const near = Math.hypot(ball.x - h.group.position.x, ball.z - h.group.position.z) < 1.5 && ball.y - h.group.position.y < 0.7;
      const at = near ? B.copy(ball) : bodyPoint(h, 0.85, BALL_R + 0.02, -side * 0.1, B);
      const now = !before && !mem.struck; if (!before) mem.struck = true;
      bend(h, 0.22 * smooth(0, reachT, p.t));
      poseKick(h, mem, mem.key, 'tackle', side, yaw, at, before, now, clamp(p.t / reachT, 0, 1), before ? 0 : clamp((p.t - reachT) / Math.max(0.05, p.d - reachT), 0, 1));
      return null;
    }
    case ST.slide: {
      // on the hip, the leading leg stretched out along the ground
      const w = smooth(0, 0.12, p.t);
      crouch(h, 0.2 * w);                                                       // the trailing leg folded under
      const toe = bodyPoint(h, 1.0, 0.1, -side * 0.12, T);
      legTo(h, side > 0 ? 'R' : 'L', toe, P.copy(UP).addScaledVector(N, 0.2), w);
      pointFoot(h, side > 0 ? 'R' : 'L', P.copy(N).addScaledVector(UP, 0.25).normalize(), w);
      return null;
    }
    case ST.stun: {
      const w = Math.sin(clamp(p.t / Math.max(0.1, p.d), 0, 1) * Math.PI);
      crouch(h, 0.07 * w); bend(h, 0.3 * w);
      reach(h, 'R', bodyPoint(h, 0.2, 1.1, 0.6, H1), P.set(0, -1, 0), 0.6 * w);
      reach(h, 'L', bodyPoint(h, 0.2, 1.1, -0.6, H2), P.set(0, -1, 0), 0.6 * w);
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
      } else {
        // petit pont: a poke with the toe, then the shoulder dropped to go round
        if (u < 0.35) poseKick(h, mem, mem.key, 'touch', side, yaw, c, true, false, u / 0.35, 0);
        bend(h, 0.14 * w);
      }
      return null;
    }
    case ST.dive: {
      const w = smooth(0, 0.18, p.t) * (1 - smooth(p.d - 0.2, p.d, p.t));
      // both hands toward the ball while it is near, else out along the dive
      const near = Math.hypot(ball.x - h.group.position.x, ball.z - h.group.position.z) < 2.2;
      const at = near ? T.copy(ball) : bodyPoint(h, 0.2, 1.5, side * 0.2, T);
      reach(h, 'R', H1.copy(at).addScaledVector(R, 0.1), P.copy(UP), w);
      reach(h, 'L', H2.copy(at).addScaledVector(R, -0.1), P.copy(UP), w);
      return null;
    }
    case ST.hold: {
      // the ball in both hands at the chest
      reach(h, 'R', H1.copy(ball).addScaledVector(R, BALL_R + 0.02), P.copy(R).addScaledVector(UP, -0.5), 1);
      reach(h, 'L', H2.copy(ball).addScaledVector(R, -BALL_R - 0.02), P.copy(R).multiplyScalar(-1).addScaledVector(UP, -0.5), 1);
      return null;
    }
  }
  return null;
}
/** Whether a state needs the overlay every frame (the humanoid's level of detail must not skip it). */
export const posed = (p: CampViewPlayer) => p.st === ST.windup || p.st === ST.follow || p.st === ST.tackle || p.st === ST.slide || p.st === ST.stun || p.st === ST.skill || p.st === ST.dive || p.st === ST.hold;
