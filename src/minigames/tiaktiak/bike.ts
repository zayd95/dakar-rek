import { clamp, type Track } from './track';

/**
 * The handling of « Tiak Tiak Turbo », alone and without three.js, so any other part of the game can take it. A two-wheeler (or a car rapide: another `Ride`) on the
 * road's own frame (track.ts): the thumb asks for an angle across the road, the machine goes there like a critically damped spring — it answers in the first frame,
 * never overshoots, and comes back straight by itself when the thumb lets go. Corners push outward (the faster, the harder); a drift turns that push into a pull,
 * charges, and pays a boost when it is let go. Bumps, kerbs and ramps throw it for real: it flies when the ground falls away faster than it does.
 *
 * Step it at a fixed 1/120 s (`STEP`) and draw between two steps (`ps`, `pd`, `py`, `pphi`: the step before).
 */
export const STEP = 1 / 120;
export interface Ride {
  /** Half width and half length of what hits things (m). */
  w: number; l: number;
  /** Top speed, top speed under turbo (m/s), pull (m/s²). */
  top: number; turboTop: number; pull: number;
  /** Largest angle across the road (rad) when slow and when fast; how quickly it gets there (rad/s of the spring). */
  bite: number; biteFast: number; snap: number;
  /** How much of a corner's push is felt (0 rails … 0.2 soap). */
  push: number;
  /** Deepest lean (rad); 0 for four wheels. */
  lean: number;
  brake: number; gravity: number;
  /** Things it goes through instead of falling: a car rapide does not tip over. */
  heavy: boolean;
}
export const MOTO: Ride = { w: 0.36, l: 0.95, top: 23, turboTop: 36, pull: 13, bite: 0.62, biteFast: 0.4, snap: 13.5, push: 0.115, lean: 0.86, brake: 20, gravity: 21, heavy: false };
export const CAR_RAPIDE: Ride = { w: 1.05, l: 3.1, top: 20, turboTop: 30, pull: 7.5, bite: 0.42, biteFast: 0.28, snap: 7, push: 0.15, lean: 0.12, brake: 13, gravity: 24, heavy: true };

export interface Controls { /** −1 left … 1 right. */ steer: number; /** Held: drift in a turn, brake when straight, a trick in the air. */ drift: boolean; turbo: boolean; horn: boolean }
export interface Ground { height(s: number, d: number): number; /** 0 tarmac … 1 deep sand. */ sand(s: number, d: number): number; /** 0 dry … 1 knee-deep. */ water(s: number, d: number): number }
/** What a step did, for the ears, the camera and the score. Read then cleared by the caller. */
export interface Said { landed: number; hop: boolean; boost: number; turbo: boolean; tier: number; driftOn: boolean; driftOff: boolean; wall: number }

/** Seconds of drift for each charge, and the boost each one pays. */
export const TIERS = [0.6, 1.3, 2.2] as const, BOOSTS = [0.55, 0.95, 1.5] as const;
/** One bar of turbo lasts this long (s); the gauge holds three. */
export const BAR = 1.35, BARS = 3;

export class Bike {
  s = 0; d = 0; y = 0; v = 0; phi = 0; phiV = 0; vy = 0;
  ps = 0; pd = 0; py = 0; pphi = 0;
  /** Smoothed thumb. */ steer = 0;
  /** Sideways push of the corner (m/s). */ shove = 0; /** A blow's sideways speed, dying out (m/s). */ knock = 0;
  air = false; airT = 0; drift: -1 | 0 | 1 = 0; charge = 0; tier = 0;
  /** Seconds of boost left, whether the turbo (not just a drift's kick) runs it. */ boost = 0; turboOn = false;
  /** Bars in the gauge, 0…3. */ gauge = 0;
  trick = 0; braking = false; held = 0;
  // what is only seen
  lean = 0; private leanV = 0; pitch = 0; private pitchV = 0; slip = 0; squash = 0; private squashV = 0; fork = 0;
  /** Sideways and forward acceleration as the load feels them (m/s²). */ gx = 0; gz = 0;
  readonly said: Said = { landed: 0, hop: false, boost: 0, turbo: false, tier: 0, driftOn: false, driftOff: false, wall: 0 };
  /** Upgrades: multipliers on the ride's own numbers. */
  tune = { top: 1, pull: 1, snap: 1, push: 1, turbo: 1, gravity: 1 };
  vd = 0; private wasTurbo = false;
  constructor(public ride: Ride, readonly track: Track, readonly ground: Ground) {}
  /** Speed across the road (m/s). */ get side() { return this.vd; }
  place(s: number, d: number, v = 0) { this.s = this.ps = s; this.d = this.pd = d; this.v = v; this.phi = this.pphi = this.phiV = this.shove = this.knock = this.vy = this.steer = 0; this.y = this.py = this.ground.height(s, d); this.air = false; this.airT = 0; this.drift = 0; this.charge = this.tier = 0; this.boost = 0; this.turboOn = false; this.trick = 0; this.lean = this.leanV = this.pitch = this.pitchV = this.slip = 0; this.vd = 0; }
  kick(time: number) { this.boost = Math.max(this.boost, time); this.pitchV += 3.2; }
  /** A blow: thrown sideways (m/s, + = right), slowed, shaken. */
  hit(side: number, keep: number, shake = 1) { this.knock = clamp(this.knock + side, -9, 9); this.v *= keep; this.leanV += side * 1.1; this.squashV -= shake * 2; if (this.drift && side * this.drift < 0) this.endDrift(false); }
  private endDrift(pay: boolean) { if (pay && this.tier) { const b = BOOSTS[this.tier - 1] * this.tune.turbo; this.kick(b); this.said.boost = b; this.said.tier = this.tier; this.gauge = Math.min(BARS, this.gauge + [0.15, 0.35, 0.65][this.tier - 1]); } this.drift = 0; this.charge = 0; this.tier = 0; this.said.driftOff = true; }

  step(dt: number, c: Controls) {
    const R = this.ride, T = this.tune, tr = this.track, g = this.ground;
    this.ps = this.s; this.pd = this.d; this.py = this.y; this.pphi = this.phi;
    const sand = this.air ? 0 : g.sand(this.s, this.d), water = this.air ? 0 : g.water(this.s, this.d), k = tr.curv(this.s);
    const st0 = this.steer; this.steer += (clamp(c.steer, -1, 1) - this.steer) * Math.min(1, dt * (Math.abs(c.steer) < Math.abs(this.steer) ? 24 : 19)); const st = this.steer;

    // ---- drift: held in a turn. The first 0.2 s of a press still counts when the thumb turns a little late
    this.held = c.drift ? this.held + dt : 0;
    // …and in a bend the button alone is enough: the back steps out the way the street turns
    const way = Math.abs(st) > 0.24 ? Math.sign(st) : Math.abs(k) > 0.02 ? Math.sign(k) : 0;
    if (!this.drift && !this.air && c.drift && this.v > 9 && way && (this.held < 0.24 || Math.abs(st) > 0.5 || Math.abs(k) > 0.02) && !R.heavy) { this.drift = way as 1 | -1; this.charge = 0; this.tier = 0; this.vy = 1.5; this.air = true; this.airT = 0; this.y += 0.01; this.said.driftOn = true; this.said.hop = true; }
    if (this.drift) {
      if (!c.drift) this.endDrift(true);
      else if (this.v < 7 || (st * this.drift < -0.75 && Math.abs(c.steer) > 0.9)) this.endDrift(false);
      else if (!this.air) { this.charge += dt * (0.6 + Math.min(0.75, Math.max(0, k * this.drift) * this.v * 0.75) + 0.2 * Math.max(0, st * this.drift)); const t = this.charge > TIERS[2] ? 3 : this.charge > TIERS[1] ? 2 : this.charge > TIERS[0] ? 1 : 0; if (t > this.tier) { this.tier = t; this.said.tier = -t; } }
    }
    this.braking = c.drift && !this.drift && !this.air && Math.abs(st) < 0.3 && this.held > 0.45;
    // a trick: held in the air, let go before the ground
    if (this.air && this.airT > 0.16 && c.drift && !this.drift) this.trick = Math.min(1, this.trick + dt * 5); else this.trick = Math.max(0, this.trick - dt * 7);

    // ---- turbo: burns the gauge a bar at a time
    if (c.turbo && this.gauge >= 1 && !this.wasTurbo && this.boost < 0.5) { this.gauge -= 1; this.boost = BAR * T.turbo; this.turboOn = true; this.pitchV += 4.6; this.said.turbo = true; } this.wasTurbo = c.turbo;
    if (this.boost > 0) { this.boost -= dt; if (this.boost <= 0) { this.boost = 0; this.turboOn = false; } }

    // ---- speed: the throttle is always open
    const v0 = this.v, soft = 1 - 0.2 * sand * (this.boost > 0 ? 0.3 : 1) - 0.3 * water, top = (this.boost > 0 ? R.turboTop : R.top) * T.top * soft;
    if (this.braking) this.v = Math.max(3.5, this.v - R.brake * dt);
    else if (this.v < top) this.v = Math.min(top, this.v + (this.boost > 0 ? 26 : R.pull * T.pull * (1.12 - 0.92 * (this.v / top) ** 2)) * dt);
    else this.v = Math.max(top, this.v - (2.5 + (this.v - top) * (sand + water > 0.3 ? 2.6 : 1.1)) * dt);
    if (!this.drift && !this.air) this.v -= Math.min(2.6, Math.abs(k * this.v * this.v) * 0.045 + Math.abs(st) * 1.1) * dt;   // tyres scrub in a corner taken upright
    if (this.drift) this.v -= 1.2 * dt;

    // ---- across the road
    const fast = clamp((this.v - 8) / 26, 0, 1), bite = R.bite + (R.biteFast - R.bite) * fast; let want = st * bite, w = R.snap * T.snap * (1 - 0.32 * sand - 0.3 * water) * (Math.abs(c.steer) < 0.08 ? 1.35 : 1);
    if (this.drift) { want = this.drift * (0.03 + 0.36 * Math.max(-0.5, st * this.drift)); w *= 0.62; }
    if (this.air) w *= 0.45;
    this.phiV += (w * w * (want - this.phi) - 2 * w * this.phiV) * dt; this.phi += this.phiV * dt;
    const out = this.air ? 0 : -k * this.v * this.v * R.push * T.push * (1 + 0.5 * sand) * (this.drift && this.drift * k > 0 ? 0.35 : 1);
    this.shove += (out - this.shove) * Math.min(1, dt * 5); this.knock *= Math.exp(-dt * 5.5);
    const vd0 = this.vd, vs = this.v * Math.cos(this.phi); this.vd = this.v * Math.sin(this.phi) + this.shove + this.knock;
    this.s += vs / Math.max(0.35, 1 - this.d * k) * dt; this.d += this.vd * dt;

    // ---- the ground, or the air
    const gy = g.height(this.s, this.d), grav = R.gravity * T.gravity;
    if (this.air) {
      this.vy -= grav * dt; this.y += this.vy * dt; this.airT += dt;
      if (this.y <= gy) { const blow = -this.vy + (gy - this.py) / dt * 0.15; this.y = gy; this.air = false; this.said.landed = Math.max(0.01, blow); this.squashV -= clamp(blow, 0, 12) * 1.1; this.vy = 0; }
    } else {
      const up = clamp((gy - this.y) / dt, -14, 8.5), fall = this.vy - grav * dt;
      if (this.y + fall * dt > gy + 0.012 && this.vy > 0.9) { this.air = true; this.airT = 0; this.vy = fall; this.y += fall * dt; } else { this.y = gy; this.vy = up; }
    }

    // ---- what is seen: the body leans before the wheels turn, the nose lifts, the fork dives
    const gx = (this.vd - vd0) / dt, turn = k * this.v * this.v; this.gx += (clamp(gx, -40, 40) + turn - this.gx) * Math.min(1, dt * 14); this.gz += ((this.v - v0) / dt - this.gz) * Math.min(1, dt * 14);
    let L = clamp(c.steer * 0.62 * (0.35 + 0.65 * clamp(this.v / 14, 0, 1)) + turn / 9.8 * 0.3, -1, 1) * R.lean; if (this.drift) L = this.drift * R.lean * (0.72 + 0.24 * st * this.drift); if (this.air) L *= 0.5;
    const wl = R.heavy ? 9 : 15; this.leanV += (wl * wl * (L - this.lean) - 1.5 * wl * this.leanV) * dt; this.lean += this.leanV * dt;
    const P = this.braking ? -0.12 : this.boost > 0 ? (this.turboOn ? 0.3 : 0.16) * clamp(this.boost * 1.6, 0, 1) : this.air ? clamp(this.vy * 0.045, -0.3, 0.3) : 0; this.pitchV += (90 * (P - this.pitch) - 11 * this.pitchV) * dt; this.pitch += this.pitchV * dt;
    this.slip += ((this.drift ? this.drift * (0.46 + 0.2 * Math.max(0, st * this.drift)) : 0) - this.slip) * Math.min(1, dt * (this.drift ? 9 : 7));
    this.squashV += (-420 * this.squash - 24 * this.squashV) * dt; this.squash = clamp(this.squash + this.squashV * dt, -0.2, 0.12); this.fork += (st + (st - st0) / dt * 0.02 - this.slip * 1.1 - this.fork) * Math.min(1, dt * 16);
  }
  /** The street's walls (sim.ts calls it after the step): slid along, never stuck to. Returns how hard. */
  wall(lo: number, hi: number): number {
    const a = this.ride.w; let out = 0;
    if (this.d < lo + a) { out = Math.max(0.5, -this.vd); this.d = lo + a; if (this.phi < 0) { this.phi = 0.06; this.phiV = Math.max(0, this.phiV); } this.shove = Math.max(0, this.shove); this.knock = Math.max(this.knock, out * 0.4); }
    else if (this.d > hi - a) { out = Math.max(0.5, this.vd); this.d = hi - a; if (this.phi > 0) { this.phi = -0.06; this.phiV = Math.min(0, this.phiV); } this.shove = Math.min(0, this.shove); this.knock = Math.min(this.knock, -out * 0.4); }
    return out;
  }
}
