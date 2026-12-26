import * as THREE from 'three';
import { BONES, type Body } from './body';

/**
 * Two men in one recording. Each pair is made by weights and not by hand (docs/minigames/LAMB.md « Les paires »): two bodies of our own skeleton, of a wrestler's weight, holding each other in a
 * physics simulator on our computer; what the game carries is only the result, thirty pictures a second of both at once, so a hand that holds stays on the cloth it holds.
 */
interface Raw { fps: number; frames: number; marks: Record<string, number>; men: { q: Record<string, string>; hips: string }[] }
export interface Pair { fps: number; frames: number; dur: number; marks: Record<string, number>; men: { q: Map<string, Float32Array>; hips: Float32Array }[] }
const i16 = (b: string) => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Int16Array(u.buffer); };
const scaled = (b: string, k: number) => Float32Array.from(i16(b), v => v * k);
export const unpackPair = (r: Raw): Pair => ({ fps: r.fps, frames: r.frames, dur: (r.frames - 1) / r.fps, marks: r.marks, men: r.men.map(m => ({ q: new Map(Object.entries(m.q).map(([n, b]) => [n, scaled(b, 1 / 32767)])), hips: scaled(m.hips, 0.001) })) });

const A = new THREE.Quaternion(), B = new THREE.Quaternion(), P = new THREE.Vector3(), ROOT = new THREE.Quaternion();
/** Puts one man of the pair where he is at `t` (s). Both bodies' groups stand at the pair's own origin, turned the same way. */
export function posePair(p: Pair, who: 0 | 1, t: number, b: Body['b'], w = 1) {
  const f = Math.max(0, Math.min(p.frames - 1.001, t * p.fps)), i = Math.floor(f), u = f - i, m = p.men[who]; ROOT.copy(b.root.quaternion).invert();
  for (const n of BONES) { const q = m.q.get(n); if (!q) continue; A.fromArray(q, i * 4).normalize(); B.fromArray(q, i * 4 + 4).normalize(); A.slerp(B, u); if (n === 'hips') A.premultiply(ROOT); if (w >= 1) b[n].quaternion.copy(A); else b[n].quaternion.slerp(A, w); }
  const h = m.hips; P.set(h[i * 3] + (h[i * 3 + 3] - h[i * 3]) * u, h[i * 3 + 1] + (h[i * 3 + 4] - h[i * 3 + 1]) * u, h[i * 3 + 2] + (h[i * 3 + 5] - h[i * 3 + 2]) * u).sub(b.root.position).applyQuaternion(ROOT); if (w >= 1) b.hips.position.copy(P); else b.hips.position.lerp(P, w);
}
