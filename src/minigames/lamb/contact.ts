import * as THREE from 'three';
import type { Body, Bone } from './body';

/** Where a body touches the sand it darkens it: under each foot, and under a man who is lying. The long evening shadow falls elsewhere, and without this they float. One draw call. */
const SPOTS: readonly (readonly [Bone, Bone | null, number, number, number])[] = [['footL', null, 0.2, 0.34, 0.3], ['footR', null, 0.2, 0.34, 0.3], ['hips', 'neck', 0.44, 0.95, 0.5], ['thighL', 'footL', 0.24, 0.95, 0.42], ['thighR', 'footR', 0.24, 0.95, 0.42], ['neck', 'head', 0.3, 0.42, 0.45]];
export class Contact {
  private readonly m: THREE.InstancedMesh; private readonly M = new THREE.Matrix4(); private readonly a = new THREE.Vector3(); private readonly b = new THREE.Vector3(); private readonly q = new THREE.Quaternion(); private readonly s = new THREE.Vector3();
  constructor(parent: THREE.Object3D, private readonly bodies: readonly Body[]) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,.62)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    this.m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: 0x2a1206, transparent: true, opacity: 0.62, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -3 }), SPOTS.length * bodies.length); this.m.frustumCulled = false; this.m.renderOrder = 2; parent.add(this.m);
  }
  update() {
    let i = 0; for (const B of this.bodies) for (const [n, to, w, l, reach] of SPOTS) {
      const a = B.point(n, this.a); let y = a.y, yaw = B.g.rotation.y, len = l;
      if (to) { const b = B.point(to, this.b); y = Math.max(a.y, b.y) * 0.5 + (a.y + b.y) * 0.25; yaw = Math.atan2(b.x - a.x, b.z - a.z); len = l * 0.35 + Math.hypot(b.x - a.x, b.z - a.z); a.add(b).multiplyScalar(0.5); }
      const k = Math.max(0, 1 - Math.max(0, y - 0.12) / reach); this.M.compose(a.set(a.x, 0.012, a.z), this.q.setFromAxisAngle(this.s.set(0, 1, 0), yaw), this.s.set(w * 1.5 * k, 1, len * 1.15 * k)); this.m.setMatrixAt(i++, this.M);
    }
    this.m.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.m.removeFromParent(); this.m.geometry.dispose(); const t = this.m.material as THREE.MeshBasicMaterial; t.map?.dispose(); t.dispose(); }
}
