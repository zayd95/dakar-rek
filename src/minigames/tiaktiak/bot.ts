import type { Controls } from './bike';
import { clamp } from './track';
import type { Sim } from './sim';
/** A rider who plays by the thumb like anybody: for the tests, the demo and the balance. `skill` 0 a first try … 1 a regular. */
export class Bot {
  readonly c: Controls = { steer: 0, drift: false, turbo: false, horn: false }; private t = 0; private to = 0; private seed = 1; private wob = 0; private dr = 0;
  constructor(readonly skill = 0.7, seed = 1) { this.seed = seed; }
  private r() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  step(sim: Sim, dt: number): Controls {
    const b = sim.bike, c = this.c, k = this.skill; this.t -= dt;
    if (this.t <= 0) { this.t = 0.09 + (1 - k) * 0.26 * (0.6 + this.r() * 0.8); this.to = sim.line(b.s, b.d, b.v, null, k); this.wob = (this.r() - 0.5) * (1 - k) * 1.3; if (sim.gate.on && sim.gate.s - b.s < 40 && sim.gate.s > b.s) this.to = clamp(this.to, 0.8, 4); }
    const kk = sim.track.curv(b.s + 5), e = this.to + this.wob - b.d; c.steer = clamp(e * 0.55 - b.side * 0.045 + kk * 9, -1, 1);
    if (!b.drift) { c.drift = k > 0.45 && Math.abs(kk) > 0.028 && b.v > 15 && Math.abs(c.steer) > 0.25 && Math.sign(c.steer) === Math.sign(kk) && !b.air; this.dr = 0; } else { this.dr += dt; c.drift = Math.abs(kk) > 0.018 || (b.charge > 0.35 && this.dr < 1.2 && b.tier === 0); }
    let clear = true; for (const x of sim.cars) if (x.on && x.s > b.s && x.s < b.s + 34 && Math.abs(x.d - b.d) < 1.8) clear = false; c.turbo = b.gauge >= 1 && clear && Math.abs(kk) < 0.01 && !b.air && b.boost <= 0; c.horn = sim.state === 'ride' && this.r() < dt * 0.4;
    if (sim.state === 'down' && this.r() < dt * 5) sim.rouse(); return c;
  }
}
