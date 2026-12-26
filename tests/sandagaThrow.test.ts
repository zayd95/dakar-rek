import { describe, expect, it } from 'vitest';
import { Market, thrower } from '../src/minigames/sandaga/rules';
const seeded = (s: number) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const play = (seed: number, err: number, every: number, lead: number) => { const m = new Market(seeded(seed)), go = thrower(m, seeded(seed + 9), err, every, lead); let n = 0; while (!m.over && n++ < 60 * 100) { const a = go(1 / 60); if (a) m.throw(a.ware, a.x, a.lane); m.step(1 / 60); } return m; };
const many = (err: number, every: number, lead: number, n = 24) => { const A = Array.from({ length: n }, (_, i) => play(i * 31 + 3, err, every, lead)), av = (f: (m: Market) => number) => A.reduce((s, m) => s + f(m), 0) / n; const o = { money: av(m => m.money), served: av(m => m.served), caught: av(m => m.caught), missed: av(m => m.missed), best: av(m => m.best), lost: av(m => m.lost) }; console.log(err, every, lead, Object.entries(o).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(' ')); return o; };
describe('the market', () => {
  it('ends on time', () => { const m = play(4, 0.2, 0.7, 1); expect(m.over).toBe(true); expect(m.t).toBeLessThan(77); });
  it('pays a good eye far more than a shaky one, and leading them more than not', () => { const good = many(0.14, 0.6, 1), shaky = many(0.6, 0.8, 1), still = many(0.14, 0.6, 0); expect(good.money).toBeGreaterThan(shaky.money * 1.8); expect(good.money).toBeGreaterThan(still.money * 1.8); });
  it('is the same street for the same seed', () => { expect(play(7, 0.2, 0.6, 1).money).toBe(play(7, 0.2, 0.6, 1).money); });
});
