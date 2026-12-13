import * as T from 'three';
import { buildVehicle } from '../actors/vehicleKit';
import type { GameCtx } from '../game/modules';
import { contact } from '../world/contact';
import { driveFeel } from '../transport/driveFeel';
import { berline } from '../transport/premiumCars';
import { ridePad } from '../transport/ridePad';
import { DUEL, inTow, rivalPose } from './duel';
import { current, K } from './contracts';

const make = (kind: 'luxury' | 'taxi') => {
  const g = buildVehicle(kind, { color: kind === 'luxury' ? 0xff570e : undefined, driver: true, lod: 'near' }).group;
  g.add(contact(2.5, 5.3));
  return g;
};
type GT = NonNullable<ReturnType<typeof berline.contractCar>>;
const tint = (color: number) => new T.MeshBasicMaterial({ color });
function cone() {
  const g = new T.Group();
  const base = new T.Mesh(new T.BoxGeometry(0.46, 0.07, 0.46), tint(0x242330));
  const body = new T.Mesh(new T.CylinderGeometry(0.045, 0.2, 0.62, 8), tint(0xff5717));
  body.position.y = 0.34;
  const tape = new T.Mesh(new T.CylinderGeometry(0.079, 0.11, 0.114, 8), tint(0xffede0));
  tape.position.y = 0.47;
  g.add(base, body, tape);
  return g;
}
export class Street {
  root = new T.Group();
  rival = make('luxury');
  taxi = make('taxi');
  taxiZ = 0;
  taxiX = -84;
  cones: { g: T.Group; t: number; x: number; z: number }[] = [];
  particles = new T.InstancedMesh(new T.BoxGeometry(0.05, 0.04, 0.25), tint(0xffaf4a), 32);
  marks = new T.InstancedMesh(
    new T.PlaneGeometry(0.18, 1.12).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0x100e16, transparent: true, opacity: 0.54, depthWrite: false }),
    72,
  );
  cursor = 0;
  lastX = 0;
  lastZ = 0;
  dust = 0;
  bump = 0;
  tow = 0;
  delay = 0;
  dummy = new T.Object3D();
  cue = '';
  constructor(public hub: string) {
    this.rival.name = 'Sira';
    this.taxi.name = 'TaxiFann';
    this.root.add(this.rival, this.taxi, this.marks, this.particles);
    this.particles.count = this.marks.count = 0;
    this.particles.frustumCulled = this.marks.frustumCulled = false;
    this.taxiZ = hub === 'corniche' ? -60 : 0;
    const first = cone();
    for (const [x, z] of hub === 'almadies'
      ? [
          [-57, 100],
          [-56.6, 102],
          [-56.2, 104],
        ]
      : hub === 'corniche'
        ? [
            [-63, -84],
            [-62, -82],
            [-61, -80],
            [-57, -25],
            [-58, -23],
            [33, 3],
            [34, 2],
            [35, 1],
          ]
        : []) {
      const g = first.clone();
      g.position.set(x, 0.11, z);
      this.cones.push({ g, t: 0, x, z });
      this.root.add(g);
    }
  }
  flash() {
    this.dust = 0.45;
  }
  update(ctx: GameCtx, car: GT | null, dt: number) {
    const run = current(ctx.state),
      c = ctx.state.data.counters;
    this.root.visible = !!car && !!run;
    if (!this.root.visible || !car || !run) return;
    this.cue = '';
    this.bump = Math.max(0, this.bump - dt);
    this.delay = Math.max(0, this.delay - dt);
    const r = rivalPose(c[K.rival] ?? 10);
    this.rival.visible = run.id === DUEL && r.hub === this.hub;
    this.rival.position.set(r.x, 0.08, r.z);
    this.rival.rotation.y = r.yaw;
    const dist = Math.hypot(r.x - car.x, r.z - car.z);
    this.taxi.visible = this.hub === 'corniche' && car.driving && this.taxiX < -37;
    if (this.taxi.visible) {
      const approach = this.taxiZ - car.z;
      if (approach < 51 && approach > -14) {
        const stop = (ridePad.horn || ctx.input.keys.has('KeyH')) && this.taxiX < -66;
        this.taxiX += stop ? 0 : dt * 10.6;
        if (this.taxiX < -64) this.cue = stop ? 'Taxi arrêté' : 'Klaxonne !';
      }
      this.taxi.position.set(this.taxiX, 0.08, this.taxiZ);
      this.taxi.rotation.y = Math.PI / 2;
      if (approach <= -14 && this.taxiX > -84) this.taxiX += dt * 10.6;
    }
    if (!car.driving) return;
    if (this.rival.visible && inTow(car, r) && !this.delay) {
      this.tow += dt;
      this.cue = 'Aspiration ' + Math.round(this.tow * 100) + ' %';
      if (this.tow >= 1) {
        this.tow = 0;
        this.delay = 3;
        berline.contractEvent('boost');
      }
    } else this.tow = 0;
    const hitTaxi = this.taxi.visible && Math.abs(this.taxiX - car.x) < 3 && Math.abs(this.taxiZ - car.z) < 2.8;
    if (!this.bump && (hitTaxi || (this.rival.visible && dist < 2.6))) {
      this.bump = 1.1;
      berline.contractEvent('bump');
      this.flash();
      if (hitTaxi) this.taxiX += 2;
      else c[K.pace] *= 0.65;
    }
    for (const o of this.cones) {
      if (!o.t && Math.abs(car.speed) > 2 && Math.hypot(o.x - car.x, o.z - car.z) < 2.2) {
        o.t = 0.001;
        driveFeel.bump(car.speed);
        this.flash();
        o.g.userData.dir = Math.sign(o.x - car.x) || 1;
      }
      if (o.t && o.t < 1) {
        const t = (o.t = Math.min(1, o.t + dt * 1.4));
        o.g.position.set(o.x + t * 2.6 * o.g.userData.dir, 0.12 + 4 * t * (1 - t) * 1.45 + t * 0.13, o.z + t * 4);
        o.g.rotation.z = t * Math.PI * 2.5;
      }
    }
    const d = this.dummy;
    if (Math.abs(car.slip) > 0.09 && Math.hypot(car.x - this.lastX, car.z - this.lastZ) > 0.75) {
      this.lastX = car.x;
      this.lastZ = car.z;
      for (const sign of [-1, 1]) {
        d.position.set(
          car.x + sign * 0.87 * Math.cos(car.yaw) - 1.5 * Math.sin(car.yaw),
          0.104,
          car.z - sign * 0.87 * Math.sin(car.yaw) - 1.5 * Math.cos(car.yaw),
        );
        d.rotation.set(0, car.yaw + car.slip, 0);
        d.updateMatrix();
        this.marks.setMatrixAt(this.cursor++ % 72, d.matrix);
      }
      this.marks.count = Math.min(72, this.cursor);
      this.marks.instanceMatrix.needsUpdate = true;
    }
    this.dust = Math.max(0, this.dust - dt);
    this.particles.count = this.dust ? 32 : 0;
    if (this.dust) {
      for (let i = 0; i < 32; i++) {
        const a = car.yaw + i * 2.4,
          t = 0.45 - this.dust;
        d.position.set(
          car.x + Math.sin(a) * (1 + t * 5),
          0.2 + t * (i % 7) - 7 * t * t,
          car.z + Math.cos(a) * (1 + t * 5) - car.speed * t * 0.45,
        );
        d.rotation.set(i + t * 3, a, 0);
        d.updateMatrix();
        this.particles.setMatrixAt(i, d.matrix);
      }
      this.particles.instanceMatrix.needsUpdate = true;
    }
  }
}
