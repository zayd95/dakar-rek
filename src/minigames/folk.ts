import * as THREE from 'three';
import { Humanoid, type PersonLook } from '../actors/humanoid';
import { bend, crouch, nod, reach } from '../actors/gesture';
import { rimLight } from './showLight';

/**
 * The people of a stage: the city's own bodies (src/actors/humanoid.ts, so whatever the city's avatars become, these become too), lit for a close camera
 * (the edge light) and posed by hand — two wrists on two points, a back that bends — over a standing clip.
 */
export interface Hands { L: THREE.Vector3 | null; R: THREE.Vector3 | null; lean: number; down: number; nod: number }
const POLE_L = new THREE.Vector3(), POLE_R = new THREE.Vector3();
export class Folk {
  readonly h: Humanoid; readonly hands: Hands = { L: null, R: null, lean: 0, down: 0, nod: 0 };
  constructor(parent: THREE.Object3D, look: PersonLook, x: number, y: number, z: number, yaw: number, shadow = true) {
    const h = this.h = new Humanoid(look); h.fullRate = true; h.hold = 'Idle'; h.play('Idle', 0, Math.random());
    h.group.position.set(x, y, z); h.group.rotation.y = yaw; parent.add(h.group);
    h.group.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.castShadow = shadow; m.frustumCulled = false; for (const x of Array.isArray(m.material) ? m.material : [m.material]) edge(x); m.userData.shared = true; });
    h.overlay = () => {
      const H = this.hands, a = h.group.rotation.y, sx = -Math.cos(a), sz = Math.sin(a);
      if (H.down) crouch(h, H.down); if (H.lean) bend(h, H.lean); if (H.nod) nod(h, H.nod);
      if (H.L) reach(h, 'L', H.L, POLE_L.set(-sx * 0.7, -0.8, -sz * 0.7)); if (H.R) reach(h, 'R', H.R, POLE_R.set(sx * 0.7, -0.8, sz * 0.7));
    };
  }
  update(dt: number, speed = 0) { this.h.group.updateMatrixWorld(true); this.h.animate(dt, speed); }
  dispose() { this.h.dispose(); }
}
function edge(m: THREE.Material) { if (m.userData.rim) return; m.userData.rim = true; if ((m as THREE.MeshLambertMaterial).isMeshLambertMaterial || (m as THREE.MeshStandardMaterial).isMeshStandardMaterial) { rimLight(m, 'folk'); m.needsUpdate = true; } }
