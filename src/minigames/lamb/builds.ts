import * as THREE from 'three';
import type { Wrestler } from '../../actors/humanoid';

/**
 * Four men from one body. A wrestler of the arena is not a tall ordinary man: his neck goes into his shoulders, his forearms are ropes, his thighs fill the short. The body's own surface is pushed
 * out where muscle sits (`Muscle`) and where a big man carries his weight (`Mass`), as two shapes of the mesh made once at load, on the skin and on what he wears alike, so nothing pokes through.
 */
export interface Build { muscle: number; mass: number }
export const BUILDS = { quick: { muscle: 0.45, mass: 0 }, bull: { muscle: 1.15, mass: 0.35 }, tall: { muscle: 0.75, mass: 0.1 }, mountain: { muscle: 1, mass: 1.15 } } as const satisfies Record<string, Build>;
const bump = (x: number, c: number, w: number) => Math.exp(-(((x - c) / w) ** 2)), sat = (x: number, a: number, b: number) => THREE.MathUtils.smoothstep(x, a, b);

/** How far the skin goes out (metres) at a point of the body at rest: x to his left, y up, z ahead, and the way the skin looks there. */
function grow(x: number, y: number, nx: number, ny: number, nz: number, limb: number): [number, number] {
  const ax = Math.abs(x); let m = 0, f = 0;
  if (limb === 1) { // an arm
    const u = 1.44 - y; m = 0.017 * bump(u, 0.02, 0.09) + 0.0155 * bump(u, 0.15, 0.075) + 0.0125 * bump(u, 0.34, 0.085) + 0.004; m *= 1 - sat(u, 0.44, 0.54); f = 0.012 * bump(u, 0.13, 0.12) * (1 - sat(u, 0.3, 0.45));
  } else if (limb === 2) { // a leg
    m = 0.017 * bump(y, 0.72, 0.15) + 0.0135 * bump(y, 0.36, 0.075) * (nz < 0 ? 1 : 0.55) + 0.003; m *= sat(y, 0.1, 0.22); f = 0.02 * bump(y, 0.76, 0.16) + 0.005 * bump(y, 0.36, 0.1);
  } else if (y < 1.6) {
    const neck = bump(y, 1.535, 0.055) * sat(0.14 - ax, 0, 0.05); m = 0.02 * neck + 0.028 * bump(y, 1.5, 0.045) * bump(ax, 0.1, 0.07) * Math.max(0, ny + 0.25) + 0.013 * bump(y, 1.36, 0.075) * bump(ax, 0.085, 0.06) * Math.max(0, nz) + 0.018 * bump(y, 1.32, 0.12) * sat(ax, 0.06, 0.15) * Math.max(0, 0.45 - nz) + 0.014 * bump(y, 0.93, 0.08) * Math.max(0, -nz);
    f = 0.055 * bump(y, 1.12, 0.12) * Math.max(0, nz * 0.95 + 0.1) + 0.03 * bump(y, 1.1, 0.13) * Math.abs(nx) + 0.018 * bump(y, 1.36, 0.08) * Math.max(0, nz) * bump(ax, 0.08, 0.07) + 0.022 * bump(y, 0.93, 0.1) * Math.max(0, -nz) + 0.012 * neck; const top = 1 - sat(y, 1.555, 1.6); m *= top; f *= top;
  }
  return [m, f];
}
const done = new WeakSet<THREE.BufferGeometry>();
function shapes(mesh: THREE.SkinnedMesh) {
  const g = mesh.geometry; if (done.has(g)) return; done.add(g);
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), names = mesh.skeleton.bones.map(b => b.name), n = pos.count, rel = g.morphTargetsRelative, mo = (g.morphAttributes.position ??= []), mn = g.morphAttributes.normal, V = new THREE.Vector3();
  // one direction for the points that share a place, or the skin would open at its seams
  const seam = new Map<string, THREE.Vector3>(), key = (i: number) => `${Math.round(pos.getX(i) * 4e3)},${Math.round(pos.getY(i) * 4e3)},${Math.round(pos.getZ(i) * 4e3)}`; for (let i = 0; i < n; i++) { const k = key(i), s = seam.get(k); V.fromBufferAttribute(nor, i); if (s) s.add(V); else seam.set(k, V.clone()); } for (const s of seam.values()) s.normalize();
  const out = [new Float32Array(n * 3), new Float32Array(n * 3)];
  for (let i = 0; i < n; i++) {
    let arm = 0, leg = 0, hand = 0; for (let j = 0; j < 4; j++) { const b = names[si.getComponent(i, j)] ?? '', w = sw.getComponent(i, j); if (/arm/.test(b)) arm += w; else if (/hand/.test(b)) { arm += w; hand += w; } else if (/thigh|shin|foot/.test(b)) leg += w; }
    const x = pos.getX(i), y = pos.getY(i), d = seam.get(key(i))!, body = Math.max(0, 1 - arm - leg), T = grow(x, y, d.x, d.y, d.z, 0), A = arm > 0 ? grow(x, y, d.x, d.y, d.z, 1) : [0, 0], L = leg > 0 ? grow(x, y, d.x, d.y, d.z, 2) : [0, 0];
    for (let k = 0; k < 2; k++) { const q = (T[k] * body + A[k] * arm + L[k] * leg) * (1 - hand); out[k][i * 3] = d.x * q; out[k][i * 3 + 1] = d.y * q; out[k][i * 3 + 2] = d.z * q; }
  }
  // the light must know the new shape: how the skin's own direction turns, measured on the welded surface before and after
  const id = new Int32Array(n), first = new Map<string, number>(); for (let i = 0; i < n; i++) { const k = key(i); if (!first.has(k)) first.set(k, i); id[i] = first.get(k)!; }
  const ix = g.index!, A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), face = (d: Float32Array | null) => { const o = new Float32Array(n * 3), at = (i: number, v: THREE.Vector3) => { v.fromBufferAttribute(pos, i); if (d) { v.x += d[i * 3]; v.y += d[i * 3 + 1]; v.z += d[i * 3 + 2]; } return v; };
    for (let t = 0; t < ix.count; t += 3) { const a = id[ix.getX(t)], b = id[ix.getX(t + 1)], c = id[ix.getX(t + 2)]; at(a, A); at(b, B).sub(A); at(c, C).sub(A); B.cross(C); for (const q of [a, b, c]) { o[q * 3] += B.x; o[q * 3 + 1] += B.y; o[q * 3 + 2] += B.z; } }
    for (let i = 0; i < n; i++) { const q = id[i]; if (q !== i) { o[i * 3] = o[q * 3]; o[i * 3 + 1] = o[q * 3 + 1]; o[i * 3 + 2] = o[q * 3 + 2]; continue; } const l = Math.hypot(o[i * 3], o[i * 3 + 1], o[i * 3 + 2]) || 1; o[i * 3] /= l; o[i * 3 + 1] /= l; o[i * 3 + 2] /= l; } return o; };
  const flat = mn ? face(null) : null;
  for (let k = 0; k < 2; k++) {
    if (mn && flat) { const f = face(out[k]); for (let i = 0; i < n * 3; i++) f[i] = (f[i] - flat[i]) * 1.35 + (rel ? 0 : (nor.array as Float32Array)[i]); mn.push(new THREE.Float32BufferAttribute(f, 3)); }
    if (!rel) for (let i = 0; i < n * 3; i++) out[k][i] += (pos.array as Float32Array)[i]; const a = new THREE.Float32BufferAttribute(out[k], 3); a.name = k ? 'Mass' : 'Muscle'; mo.push(a);
  }
}
/** Gives a wrestler his build. Before his cords and belt are cut (gear.ts measures the skin as it is then). */
export function setBuild(w: Wrestler, b: Build) {
  w.group.traverse(o => { const m = o as THREE.SkinnedMesh; if (!m.isSkinnedMesh || !(m === w.rda?.body || /^Ngemb_/.test(m.name))) return; if (!m.geometry.getAttribute('normal') || !(m.geometry.getAttribute('position').array instanceof Float32Array)) return;
    shapes(m); const mo = m.geometry.morphAttributes.position, inf = (m.morphTargetInfluences ??= []), at = (n: string) => mo.findIndex(a => a.name === n); while (inf.length < mo.length) inf.push(0); const k = w.rda?.body === m ? 1 : 1.12; inf[at('Muscle')] = b.muscle * k; inf[at('Mass')] = b.mass * k; });
}
