import type { Controls } from './bike';
import { clamp } from './track';

/**
 * Two thumbs, or one. Left: anywhere on the left half, the bars follow the thumb from where it landed (no fixed stick to look for). Right: the whole right half is DRIFT, the
 * TURBO button (or a flick up) burns a bar, TUUT is the horn. One thumb: it steers from anywhere, pulling further drifts, a flick up is the turbo. Keys do the same on a desk.
 */
export interface Pads { turbo: { x: number; y: number; r: number }; drift: { x: number; y: number; r: number }; horn: { x: number; y: number; r: number } }
export class Thumbs {
  readonly c: Controls = { steer: 0, drift: false, turbo: false, horn: false };
  one = false; /** How far the thumb goes for full lock (pt). */ reach = 58; left: { id: number; x: number; y: number; ox: number; oy: number } | null = null; pads: Pads = { turbo: { x: 0, y: 0, r: 0 }, drift: { x: 0, y: 0, r: 0 }, horn: { x: 0, y: 0, r: 0 } }; w = 390;
  private right = new Map<number, { x: number; y: number; t: number; what: 'drift' | 'turbo' | 'horn' }>(); private keys = new Set<string>(); private flick = 0; private hornT = 0; private kSteer = 0; used = false;
  down(id: number, x: number, y: number, t: number) {
    const near = (p: { x: number; y: number; r: number }) => Math.hypot(x - p.x, y - p.y) < p.r * 1.22; const what = near(this.pads.turbo) ? 'turbo' : near(this.pads.horn) ? 'horn' : near(this.pads.drift) ? 'drift' : null;
    if (what) { this.right.set(id, { x, y, t, what }); if (what === 'horn') this.hornT = 0.15; return; } if (this.one || x < this.w * 0.52) { if (!this.left) this.left = { id, x, y, ox: x, oy: y }; this.used = true; return; } this.right.set(id, { x, y, t, what: 'drift' });
  }
  move(id: number, x: number, y: number, t: number) {
    const l = this.left; if (l && l.id === id) { l.x = x; if (this.one && l.y - y > 52 && Math.abs(x - l.ox) < 46) { this.flick = 0.15; l.y = l.oy = y; } l.oy = y; const over = Math.abs(x - l.ox) - this.reach * (this.one ? 1.7 : 1.12); if (over > 0) l.ox += Math.sign(x - l.ox) * over; return; }
    const r = this.right.get(id); if (r && r.what !== 'turbo' && r.y - y > 46 && t - r.t < 320) { this.flick = 0.15; r.t = -1e9; }
  }
  up(id: number) { if (this.left?.id === id) this.left = null; this.right.delete(id); }
  key(code: string, on: boolean) { if (on) this.keys.add(code); else this.keys.delete(code); }
  clear() { this.left = null; this.right.clear(); this.keys.clear(); this.flick = 0; }
  read(dt: number): Controls {
    const c = this.c, K = this.keys; this.flick = Math.max(0, this.flick - dt); this.hornT = Math.max(0, this.hornT - dt); const k = (K.has('ArrowRight') || K.has('KeyD') ? 1 : 0) - (K.has('ArrowLeft') || K.has('KeyA') || K.has('KeyQ') ? 1 : 0); this.kSteer += clamp(k - this.kSteer, -dt * 7, dt * 7); let st = this.kSteer, dr = K.has('Space') || K.has('ArrowDown'), tu = K.has('ShiftLeft') || K.has('ArrowUp') || this.flick > 0;
    if (this.left) { const q = (this.left.x - this.left.ox) / this.reach, a = Math.max(0, Math.abs(q) - 0.05) / 0.95; st = Math.sign(q) * Math.min(1, a) ** 1.2; if (this.one && Math.abs(q) > 1.38) dr = true; }
    let horn = K.has('KeyH') || this.hornT > 0; for (const r of this.right.values()) { if (r.what === 'drift') dr = true; else if (r.what === 'turbo') tu = true; else horn = true; } c.steer = clamp(st, -1, 1); c.drift = dr; c.turbo = tu; c.horn = horn; return c;
  }
  get driftOn() { for (const r of this.right.values()) if (r.what === 'drift') return true; return false; }
}
