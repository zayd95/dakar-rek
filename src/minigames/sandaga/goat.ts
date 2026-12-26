import * as THREE from 'three';
import { clamp01, lerp, mat, put } from '../stage';
/** The goat of the market: it waits by the wall chewing, and runs at whatever falls. Legs, neck, tail and ears move; the beard follows. */
export class Goat {
  readonly g = new THREE.Group(); private legs: THREE.Group[] = []; private neck = new THREE.Group(); private tail: THREE.Mesh; private ears: THREE.Mesh[] = []; private to: THREE.Vector3 | null = null; private eat = 0; private t = 0; private home: THREE.Vector3; private then: (() => void) | null = null; private v = 0;
  constructor(parent: THREE.Object3D, home: THREE.Vector3) {
    const coat = mat({ color: 0xf0e6d6, roughness: 1 }), dark = mat({ color: 0x5a3a26, roughness: 1 }), horn = mat({ color: 0x3a3028, roughness: 0.6 }), pink = mat({ color: 0xd8a894 }), g = this.g; this.home = home.clone(); g.position.copy(home); parent.add(g);
    const body = put(g, new THREE.CapsuleGeometry(0.17, 0.42, 5, 14).rotateZ(Math.PI / 2), coat, 0, 0.62, 0); body.scale.set(1, 1.08, 0.92); put(g, new THREE.SphereGeometry(0.165, 14, 10), dark, -0.22, 0.66, 0).scale.set(1.05, 0.95, 1.02);
    for (const [x, z] of [[0.22, 0.09], [0.22, -0.09], [-0.24, 0.09], [-0.24, -0.09]]) { const l = new THREE.Group(); l.position.set(x, 0.56, z); put(l, new THREE.CylinderGeometry(0.045, 0.026, 0.48, 7), x > 0 ? coat : dark, 0, -0.24, 0); put(l, new THREE.CylinderGeometry(0.032, 0.036, 0.07, 7), horn, 0, -0.51, 0); g.add(l); this.legs.push(l); }
    const n = this.neck; n.position.set(0.28, 0.7, 0); g.add(n); const c = put(n, new THREE.CylinderGeometry(0.075, 0.115, 0.36, 10), coat, 0.08, 0.13, 0); c.rotation.z = -0.55; const h = new THREE.Group(); h.position.set(0.19, 0.3, 0); n.add(h); put(h, new THREE.SphereGeometry(0.085, 12, 10), coat, 0, 0, 0); const mz = put(h, new THREE.CapsuleGeometry(0.047, 0.1, 4, 10).rotateZ(Math.PI / 2), dark, 0.12, -0.035, 0); mz.rotation.z = -0.35; put(h, new THREE.SphereGeometry(0.022, 8, 6), pink, 0.19, -0.05, 0); put(h, new THREE.ConeGeometry(0.03, 0.12, 6).rotateX(Math.PI), coat, 0.1, -0.13, 0);
    for (const s of [-1, 1]) { const e = put(h, new THREE.CapsuleGeometry(0.022, 0.09, 3, 6).rotateX(Math.PI / 2), dark, -0.03, 0.0, s * 0.12); e.rotation.x = s * 0.5; this.ears.push(e); const k = put(h, new THREE.ConeGeometry(0.02, 0.17, 6), horn, -0.05, 0.13, s * 0.04); k.rotation.z = 0.6; put(h, new THREE.SphereGeometry(0.013, 8, 6), mat({ color: 0x120c08, roughness: 0.2 }), 0.045, 0.03, s * 0.072, false); }
    this.tail = put(g, new THREE.ConeGeometry(0.035, 0.14, 6), dark, -0.42, 0.78, 0); this.tail.rotation.z = 0.7; g.scale.setScalar(1.05);
  }
  get free() { return !this.to; }
  /** Something fell there. */
  go(x: number, z: number, then: () => void) { this.to = new THREE.Vector3(x, 0, z); this.then = then; this.eat = 0; }
  update(dt: number) {
    this.t += dt; const g = this.g, goal = this.to ?? this.home, side = goal.x > g.position.x ? 1 : -1, tx = this.to ? goal.x - side * 0.5 : goal.x, dx = tx - g.position.x, dz = goal.z - g.position.z, d = Math.hypot(dx, dz), run = this.to ? 5.2 : 1.6; let eating = 0;
    if (d > 0.08) { this.v = lerp(this.v, Math.min(run, d * 7), Math.min(1, dt * 7)); g.position.x += dx / d * Math.min(d, this.v * dt); g.position.z += dz / d * Math.min(d, this.v * dt); const yaw = Math.atan2(-dz, dx); g.rotation.y += Math.atan2(Math.sin(yaw - g.rotation.y), Math.cos(yaw - g.rotation.y)) * Math.min(1, dt * 12); }
    else { this.v = 0; if (this.to) { eating = 1; const yaw = side > 0 ? 0 : Math.PI; g.rotation.y += Math.atan2(Math.sin(yaw - g.rotation.y), Math.cos(yaw - g.rotation.y)) * Math.min(1, dt * 12); this.eat += dt; if (this.eat > 0.55 && this.then) { this.then(); this.then = null; } if (this.eat > 0.9) this.to = null; } else g.rotation.y += Math.atan2(Math.sin(-1.2 - g.rotation.y), Math.cos(-1.2 - g.rotation.y)) * Math.min(1, dt * 3); }
    const k = clamp01(this.v / 4), ph = this.t * (6 + 12 * k); this.legs.forEach((l, i) => { l.rotation.z = Math.sin(ph + (k > 0.5 ? (i < 2 ? 0 : 2.6) : (i === 1 || i === 2 ? 3.14 : 0))) * (0.2 + 0.6 * k) * Math.min(1, this.v * 2); }); g.position.y = k * 0.09 * Math.abs(Math.sin(ph)); g.rotation.z = k * 0.1 * Math.sin(ph);
    this.neck.rotation.z = lerp(this.neck.rotation.z, eating ? -1.35 + 0.12 * Math.sin(this.t * 22) : -0.15 * k + 0.05 * Math.sin(this.t * 1.7), Math.min(1, dt * 14)); this.tail.rotation.x = Math.sin(this.t * 14) * 0.5 * (eating || k > 0.2 ? 1 : 0.2); this.ears.forEach((e, i) => { e.rotation.z = 0.25 * Math.sin(this.t * 3 + i * 2) + k * 0.7; });
  }
}
