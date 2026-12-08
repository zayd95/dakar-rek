import { describe, expect, it } from 'vitest';
import { FramePace, PACE } from '../src/core/framePace';

/** The 30 images/s fallback of a Grand Camp match (src/core/framePace.ts), on made-up vsync times. */
const run = (p: FramePace, from: number, ms: number, gap: number, work: number, active = true) => {
  let drawn = 0, t = from;
  for (; t < from + ms; t += gap) if (p.vsync(t, active, work)) drawn++;
  return { drawn, t };
};
describe('Grand Camp: the 30 images/s fallback', () => {
  it('a phone that holds 60 stays at 60', () => {
    const p = new FramePace(), r = run(p, 0, 10_000, 1000 / 60, 9);
    expect(p.capped).toBe(false); expect(r.drawn).toBeGreaterThan(590);
  });
  it('frames that keep coming late (about 40 a second) go to a steady 30 after a moment and stay there while the work is heavy', () => {
    const p = new FramePace(); let r = run(p, 0, 1000, 25, 18);
    expect(p.capped).toBe(false);                                           // not on one slow second
    r = run(p, r.t, 2000, 25, 18); expect(p.capped).toBe(true);
    // at 30 on a 60 Hz screen: every other vsync
    const s = run(p, r.t, 3000, 1000 / 60, 18); expect(s.drawn).toBeGreaterThan(85); expect(s.drawn).toBeLessThan(95); expect(p.capped).toBe(true);
  });
  it('with room to spare at 30, 60 is tried again; failing again soon, the next try waits longer', () => {
    const p = new FramePace(); let r = run(p, 0, 3000, 25, 18);
    expect(p.capped).toBe(true);
    r = run(p, r.t, (PACE.tryS + 0.5) * 1000, 1000 / 60, 4); expect(p.capped).toBe(false);
    r = run(p, r.t, 3000, 25, 18); expect(p.capped).toBe(true); expect(p.drops).toBe(2);
    r = run(p, r.t, (PACE.tryS + 0.5) * 1000, 1000 / 60, 4); expect(p.capped).toBe(true);           // now it waits twice as long
    run(p, r.t, PACE.tryS * 1000, 1000 / 60, 4); expect(p.capped).toBe(false);
  });
  it('outside a match it is always the full rate', () => {
    const p = new FramePace(); run(p, 0, 3000, 25, 18);
    expect(p.capped).toBe(true);
    expect(p.vsync(3010, false, 18)).toBe(true); expect(p.capped).toBe(false);
  });
});
