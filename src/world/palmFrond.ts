import * as THREE from 'three';
import type { Batch } from './batch';
type V3 = [number, number, number];

/** A palm frond from the crown (tx, ty, tz) out toward `a`: rising a little, then drooping to its tip, broad in the middle; both faces. */
export function palmFrond(b: Batch, tx: number, ty: number, tz: number, a: number, s: number, color: number, lift = 0) {
  const root: V3 = [0, 0, 0], ridge: V3 = [0, (0.54 + lift) * s, 1.45 * s];
  const tip: V3 = [0, (lift * 2 - 1.25) * s, 3.35 * s];
  const pos: number[] = [];
  function face(p: V3, q: V3, r: V3) { pos.push(...p, ...q, ...r, ...p, ...r, ...q); }
  for (const side of [-1, 1]) {
    const edge: V3 = [side * 0.53 * s, (0.19 + lift) * s, 1.68 * s];
    const outer: V3 = [side * 0.34 * s, (lift * 1.4 - 0.21) * s, 2.65 * s];
    face(root, ridge, edge);
    face(ridge, outer, edge);
    face(outer, ridge, tip);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  b.geometry(g, color, tx, ty, tz, a);
}
