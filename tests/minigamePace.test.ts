import { describe, expect, it } from 'vitest';
import { Pace } from '../src/minigames/pace';
/** A phone: how long a picture takes at a sharpness, and the slowest rate its screen is held to. */
const run = (cost: (sharp: number) => number, hold: number, s = 20) => { const p = new Pace(); let t = 0; while (t < s) { const c = cost(p.sharp), dt = Math.max(hold, Math.ceil(c / hold - 1e-6) * hold); p.frame(dt); t += dt; } return p; };
describe('the pace of a game', () => {
  it('leaves a fast phone alone', () => { const p = run(() => 0.008, 1 / 60); expect(p.level).toBe(0); expect(p.held).toBe(false); });
  it('lowers the sharpness until the pictures come in time', () => { const p = run(k => 0.024 * k * k, 1 / 60); expect(p.level).toBeGreaterThan(0); expect(0.024 * p.sharp * p.sharp).toBeLessThan(1 / 60); });
  it('knows a phone held to 30 from a slow one, and gives the sharpness back', () => { const p = run(() => 0.012, 1 / 30); expect(p.held).toBe(true); expect(p.level).toBe(0); });
  it('goes to the lowest step when nothing else will do', () => { expect(run(k => 0.09 * k * k, 1 / 30, 30).level).toBe(3); });
  it('is not moved by one late picture', () => { const p = new Pace(); for (let i = 0; i < 2000; i++) p.frame(i % 90 ? 1 / 60 : 0.12); expect(p.level).toBe(0); });
});
