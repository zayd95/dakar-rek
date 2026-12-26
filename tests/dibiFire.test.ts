import { describe, expect, it } from 'vitest';
import { Fire, G, cook, toneOf } from '../src/minigames/dibi/rules';
const rnd = (s: number) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const play = (seed: number, react: number, miss = 0) => { const f = new Fire(rnd(seed)), c = cook(f, react, miss); while (!f.over) { f.update(1 / 60); const a = c(); if (a?.do === 'tap') f.tap(a.i); else if (a?.do === 'chop') f.chop(); else if (a?.do === 'shoo') f.shoo(); } return f; };
const avg = (react: number, miss = 0) => { let m = 0; for (let s = 1; s <= 20; s++) m += play(s * 97, react, miss).money; return m / 20; };
describe('dibi: the fire', () => {
  it('a side goes raw, golden, dark, burnt', () => { expect([0.2, 0.9, 1.3, 1.6].map(toneOf)).toEqual(['raw', 'gold', 'dark', 'burnt']); });
  it('touch: laid, turned at the right moment, taken, chopped, served', () => {
    const f = new Fire(rnd(3)); f.tap(1); while (f.spots[1].piece!.c[0] < G.gold + 0.02) f.update(1 / 60); f.tap(1); expect(f.ev.some(e => e.k === 'flip' && e.q === 'perfect')).toBe(true); while (f.spots[1].piece!.c[1] < G.gold + 0.02) f.update(1 / 60); f.spots[1].flare = 0; f.tap(1); expect(f.block).toHaveLength(1); for (let i = 0; i < G.chops; i++) f.chop(); f.update(1 / 60); expect(f.money).toBeGreaterThan(1000);
  });
  it('left alone it burns, and the queue goes', () => { const f = new Fire(rnd(5)); f.tap(0); while (!f.over) f.update(1 / 60); expect(f.burnt).toBe(1); expect(f.lost).toBeGreaterThan(2); expect(f.money).toBe(0); });
  it('a flame has to be beaten down before the meat can be touched', () => { const f = new Fire(rnd(5)); f.tap(0); f.spots[0].flare = 2; f.tap(0); f.tap(0); expect(f.spots[0].flare).toBe(0); expect(f.spots[0].piece!.side).toBe(0); });
  it('the cat takes the meat unless it is chased', () => { const run = (chase: boolean) => { const f = new Fire(rnd(9)); f.tap(2); f.spots[2].piece!.c[0] = 0.75; f.cat = { t: 0.5, to: 2, flee: 0 }; if (chase) f.shoo(); for (let i = 0; i < 150; i++) f.update(1 / 60); return !!f.spots[2].piece; }; expect(run(false)).toBe(false); expect(run(true)).toBe(true); });
  it('quick and sharp earns far more than slow and late', () => { const good = avg(0.25), mid = avg(0.5, 0.25), slow = avg(1.1, 0.4); if (process.env.SHOW) console.log(good, mid, slow); expect(good).toBeGreaterThan(mid * 1.15); expect(mid).toBeGreaterThan(slow * 1.2); });
});
