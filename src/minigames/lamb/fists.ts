import * as THREE from 'three';

/**
 * Hands that close. The body's hands are one bone each, fingers open: here the fingers are rolled into the palm once, as two shapes of the same mesh (left, right), so a fist is a number from
 * 0 to 1 that a blow or a hold sets. Made at load from the mesh itself, shared by every wrestler.
 */
const done = new WeakSet<THREE.BufferGeometry>();
export function addFists(body: THREE.SkinnedMesh) {
  const g = body.geometry, pos = g.getAttribute('position'), si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), rel = g.morphTargetsRelative, mo = (g.morphAttributes.position ??= []), mn = g.morphAttributes.normal;
  if (!done.has(g)) {
    done.add(g); const names = body.skeleton.bones.map(b => b.name), at = (n: string) => new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().copy(body.skeleton.boneInverses[names.indexOf(n)]).invert()).applyMatrix4(body.bindMatrixInverse);
    for (const S of ['L', 'R'] as const) {
      const hand = names.indexOf(`hand${S}`), h = at(`hand${S}`), d = h.clone().sub(at(`forearm${S}`)).normalize(), side = S === 'L' ? 1 : -1; let far = 0; const V = new THREE.Vector3(), W = new THREE.Vector3(), out = new Float32Array(pos.count * 3), hv: number[] = [];
      for (let i = 0; i < pos.count; i++) { let w = 0; for (let j = 0; j < 4; j++) if (si.getComponent(i, j) === hand) w += sw.getComponent(i, j); if (w < 0.5) continue; hv.push(i); V.fromBufferAttribute(pos, i).sub(h); far = Math.max(far, V.dot(d)); }
      // the palm looks at the thigh; the fingers roll toward it from the knuckles on
      const n = new THREE.Vector3(-side, 0, 0); n.addScaledVector(d, -n.dot(d)).normalize(); const k0 = far * 0.46, L = far - k0, bend = 3.9 / L;
      for (const i of hv) { V.fromBufferAttribute(pos, i).sub(h); const t = V.dot(d); if (t <= k0) continue; const s = t - k0, q = s * bend, up = V.dot(n), a = 1 / bend; W.copy(V).addScaledVector(d, -t).addScaledVector(n, -up);
        // rolled about a line a finger's thickness inside the palm
        const c = Math.cos(q), sn = Math.sin(q); W.addScaledVector(d, k0 + sn * (a - up)).addScaledVector(n, a - c * (a - up)); out[i * 3] = W.x - V.x; out[i * 3 + 1] = W.y - V.y; out[i * 3 + 2] = W.z - V.z; }
      if (!rel) for (let i = 0; i < pos.count; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] += pos.getComponent(i, k);
      const A = new THREE.Float32BufferAttribute(out, 3); A.name = `Fist${S}`; mo.push(A); if (mn) { const N = rel ? new Float32Array(pos.count * 3) : (g.getAttribute('normal').array as Float32Array).slice(); mn.push(new THREE.Float32BufferAttribute(N, 3)); }
    }
  }
  const inf = body.morphTargetInfluences!, dict = body.morphTargetDictionary!; const base = mo.length - 2; dict.FistL = base; dict.FistR = base + 1; while (inf.length < mo.length) inf.push(0);
  return { set(l: number, r: number) { inf[base] = l; inf[base + 1] = r; } };
}
