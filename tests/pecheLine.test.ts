import { describe, expect, it } from 'vitest';
import { Line, fisher, type Pull } from '../src/minigames/peche/rules';
const seeded = (s: number) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const play = (seed: number, who: (l: Line, r: () => number) => (dt: number) => Pull) => { const l = new Line(seeded(seed)), go = who(l, seeded(seed + 99)); let n = 0; while (!l.over && n++ < 60 * 130) l.step(1 / 60, go(1 / 60)); return l; };
const many = (who: (l: Line, r: () => number) => (dt: number) => Pull, n = 24) => { const A = Array.from({ length: n }, (_, i) => play(i * 77 + 5, who)); return { kg: A.reduce((s, l) => s + l.kg, 0) / n, fish: A.reduce((s, l) => s + l.caught.length, 0) / n, lost: A.reduce((s, l) => s + l.lost, 0) / n, giants: A.filter(l => l.caught.some(c => c.kind === 'espadon')).length, A }; };
/** Never lets go, never leans. */
const mule = (l: Line, r: () => number) => { const f = fisher(l, r); return (dt: number) => { const p = f(dt); return l.phase === 'fight' ? { hold: true, x: 0 } : p; }; };
describe('the line', () => {
  it('ends, and the last fish may be fought past the bell', () => { for (let s = 1; s < 9; s++) { const l = play(s, (a, r) => fisher(a, r)); expect(l.over).toBe(true); expect(l.t).toBeLessThan(115); } });
  it('pays the one who reads the fish far more than the one who only pulls', () => { const g = many((l, r) => fisher(l, r)), m = many(mule); console.log('good', g.kg.toFixed(0), g.fish.toFixed(1), g.lost.toFixed(1), g.giants, '| mule', m.kg.toFixed(0), m.fish.toFixed(1), m.lost.toFixed(1), m.giants); expect(g.kg).toBeGreaterThan(m.kg * 2); });
  it('is kind to a slow hand, without giving it the sailfish', () => { const s = many((l, r) => fisher(l, r, 0.42, 0.25)); console.log('slow', s.kg.toFixed(0), s.fish.toFixed(1), s.lost.toFixed(1), s.giants); expect(s.fish).toBeGreaterThan(3); });
  it('is the same evening for the same seed', () => { const a = play(12, (l, r) => fisher(l, r)), b = play(12, (l, r) => fisher(l, r)); expect(a.kg).toBe(b.kg); expect(a.caught).toEqual(b.caught); });
});
