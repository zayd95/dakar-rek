import * as THREE from 'three';
import { BONES, JOINT } from './figures';

/** Puts a rider and a machine in shape for one frame: sixteen matrices out of a few numbers (figures.ts names the parts). No object is made here. */
export interface Shape {
  /** Where it stands: ground point, heading (rad, world), height of the road under it. */ x: number; y: number; z: number; yaw: number;
  lean: number; pitch: number; steer: number; slip: number; squash: number; spinF: number; spinR: number;
  /** 0 seated … 1 flat on the tank. */ crouch: number; /** Standing on the pegs. */ stand: number; /** Feet-behind trick, 0…1. */ trick: number;
  /** Which foot is out in a drift (−1 left, 1 right). */ foot: number; /** One arm up. */ cheer: number; look: number; t: number;
  /** Thrown off: 0 on the machine; else seconds since. */ off: number; offX: number; offZ: number; offY: number; slope: number;
}
export const shape = (): Shape => ({ x: 0, y: 0, z: 0, yaw: 0, lean: 0, pitch: 0, steer: 0, slip: 0, squash: 0, spinF: 0, spinR: 0, crouch: 0, stand: 0, trick: 0, foot: 0, cheer: 0, look: 0, t: 0, off: 0, offX: 0, offZ: 0, offY: 0, slope: 0 });
const V3 = THREE.Vector3, M4 = THREE.Matrix4;
const root = new M4(), man = new M4(), m1 = new M4(), m2 = new M4(), m3 = new M4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), one = new V3(1, 1, 1), p = new V3(), a = new V3(), b = new V3(), c = new V3(), d = new V3(), u = new V3(), v = new V3(), k = new V3(), chest = new M4(), hips = new M4(), bars = new M4(), axis = new V3(0, 0.91, -0.41).normalize();
/** Turns about a point: T(c) · R · T(−c), plus a shift. */
function about(o: THREE.Matrix4, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, tx = 0, ty = 0, tz = 0) { q.setFromEuler(e.set(rx, ry, rz)); o.compose(p.set(cx + tx, cy + ty, cz + tz), q, one); m3.makeTranslation(-cx, -cy, -cz); return o.multiply(m3); }
/** The matrix that carries the rest segment A0→B0 onto A→B. */
function bone(o: THREE.Matrix4, A0: V3f, B0: V3f, A: THREE.Vector3, B: THREE.Vector3) { u.set(B0[0] - A0[0], B0[1] - A0[1], B0[2] - A0[2]).normalize(); v.subVectors(B, A).normalize(); q.setFromUnitVectors(u, v); o.compose(A, q, one); m3.makeTranslation(-A0[0], -A0[1], -A0[2]); o.multiply(m3); }
type V3f = readonly [number, number, number];
/** Two stiff lengths from A to T, the middle joint pushed toward `pole`. */
function joint(A: THREE.Vector3, T: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, out: THREE.Vector3) { v.subVectors(T, A); let L = v.length(); const mx = (l1 + l2) * 0.995; if (L > mx) { v.multiplyScalar(mx / L); T.copy(A).add(v); L = mx; } v.divideScalar(L || 1); const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); k.copy(pole).addScaledVector(v, -pole.dot(v)).normalize(); out.copy(A).addScaledVector(v, x).addScaledVector(k, h); }
const dist = (A: V3f, B: V3f) => Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
const J = JOINT, HIP = J.hip as V3f, KNEE = J.knee as V3f, SH = J.shoulder as V3f, EL = J.elbow as V3f, FOOT: V3f = [0.2, 0.4, 0.06], HAND: V3f = [0.34, 1.1, 0.27];
const Lth = dist(HIP, KNEE), Lsh = dist(KNEE, FOOT), Lup = dist(SH, EL), Lfo = dist(EL, HAND);
const flip = (A: V3f): V3f => [-A[0], A[1], A[2]];
const R = { HIP: flip(HIP), KNEE: flip(KNEE), SH: flip(SH), EL: flip(EL), FOOT: flip(FOOT), HAND: flip(HAND) }, LL = { HIP, KNEE, SH, EL, FOOT, HAND };

export function ride(s: Shape, B: THREE.Matrix4[], rootOut?: THREE.Matrix4) {
  // the machine: heading, then the lean about the tyres' line, then the nose about the rear (or the front) wheel
  const pv = s.pitch >= 0 ? -0.62 : 0.72; q.setFromEuler(e.set(0, s.yaw, 0)); root.compose(p.set(s.x, s.y, s.z), q, one); about(m1, 0, 0, 0, -s.slope, 0, s.lean); root.multiply(m1); about(m1, 0, 0, pv, -s.pitch, 0, 0); root.multiply(m1);
  if (s.off > 0) { const w = Math.min(1, s.off * 5); about(m1, 0, 0.3, 0, 0, s.off * 5 * Math.exp(-s.off), (s.lean >= 0 ? 1 : -1) * w * 1.35, 0, 0.1 * w, 0); root.multiply(m1); }
  if (rootOut) rootOut.copy(root);
  B[0].copy(root); m1.makeTranslation(0, s.squash * 0.5, 0); B[0].multiply(m1); B[15].copy(B[0]);
  q.setFromAxisAngle(axis, -s.steer * 0.42); bars.compose(p.set(J.fork[0], J.fork[1], J.fork[2]), q, one); m3.makeTranslation(-J.fork[0], -J.fork[1], -J.fork[2]); bars.multiply(m3); B[1].copy(root).multiply(bars);
  about(m1, J.front[0], J.front[1], J.front[2], s.spinF, 0, 0); B[2].copy(B[1]).multiply(m1); about(m1, J.rear[0], J.rear[1], J.rear[2], s.spinR, 0, 0); B[3].copy(root).multiply(m1);

  // the rider: rides the same root, or flies on their own
  man.copy(root); if (s.off > 0) { const h = Math.max(0, s.offY), t = s.off; q.setFromEuler(e.set(t < 0.75 ? t * 7.5 : 5.6 + Math.min(1, (t - 0.75) * 3) * 0.75, s.yaw + t * 1.2, 0)); man.compose(p.set(s.offX, s.y + 0.32 + h, s.offZ), q, one); m3.makeTranslation(0, -1.0, 0.1); man.multiply(m3); }
  const lift = s.stand * 0.17 + s.trick * 0.3, back = s.trick * -0.5 - s.pitch * 0.25, hang = -s.lean * 0.16;
  about(hips, J.hips[0], J.hips[1], J.hips[2], s.trick * 1.1 + s.crouch * 0.15, 0, -s.lean * 0.12, hang, lift + s.squash * 0.35, back * 0.6); B[4].copy(man).multiply(hips);
  about(chest, J.chest[0], J.chest[1], J.chest[2], s.crouch * 0.62 + s.stand * 0.32 + s.trick * 0.95 - Math.max(0, s.pitch) * 0.55, -s.steer * 0.12 + s.slip * 0.2, s.lean * 0.16, hang * 1.2, lift + s.squash * 0.35, back * 0.6); B[5].copy(man).multiply(chest);
  about(m1, J.neck[0], J.neck[1], J.neck[2], -s.crouch * 0.52 - s.stand * 0.25 - s.trick * 1.1 + Math.max(0, s.pitch) * 0.2, -s.look + s.slip * 0.35, -s.lean * 0.62); m2.copy(chest).multiply(m1); B[6].copy(man).multiply(m2);
  for (const L of [1, -1] as const) {
    const X = L > 0 ? LL : R, on = s.off > 0 ? Math.sin(s.off * 21 + L) * 0.3 : 0;
    // legs: on the pegs, one out in a drift, both behind in a trick
    a.set(X.HIP[0], X.HIP[1], X.HIP[2]).applyMatrix4(hips); b.set(X.FOOT[0], X.FOOT[1], X.FOOT[2]); const out = s.foot * -L > 0 ? Math.abs(s.foot) : 0; if (out) b.set(L * (0.2 + 0.42 * out), 0.4 - 0.2 * out, 0.06 + 0.42 * out); if (s.trick) b.lerp(c.set(L * 0.16, 1.25, -1.35), s.trick); if (s.off > 0) b.set(L * 0.3, 0.35 + on, 0.15 - on * L);
    joint(a, b, Lth, Lsh, d.set(L * (0.35 + out * 0.5), 0.75, 1), c); bone(m1, X.HIP, X.KNEE, a, c); B[L > 0 ? 7 : 8].copy(man).multiply(m1); bone(m1, X.KNEE, X.FOOT, c, b); B[L > 0 ? 9 : 10].copy(man).multiply(m1);
    // arms: hands stay on the grips, wherever the bars go
    a.set(X.SH[0], X.SH[1], X.SH[2]).applyMatrix4(chest); b.set(X.HAND[0], X.HAND[1], X.HAND[2]).applyMatrix4(bars); if (s.cheer > 0 && L < 0) b.lerp(c.set(-0.42 + Math.sin(s.t * 13) * 0.09, 1.95, 0.0), s.cheer); if (s.off > 0) b.set(L * (0.5 + on), 1.5 + on, 0.3);
    joint(a, b, Lup, Lfo, d.set(L * 1.0, -0.55, -0.35), c); bone(m1, X.SH, X.EL, a, c); B[L > 0 ? 11 : 12].copy(man).multiply(m1); bone(m1, X.EL, X.HAND, c, b); B[L > 0 ? 13 : 14].copy(man).multiply(m1);
  }
}
export const bones = () => Array.from({ length: BONES }, () => new THREE.Matrix4());
