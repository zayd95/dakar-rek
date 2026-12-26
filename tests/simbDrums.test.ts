import { describe, expect, it } from 'vitest';
import { S, Simb, programme, type Stroke } from '../src/minigames/simb/rules';
const rnd = (s: number) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
/** Plays with a hand that is `off` seconds late (and `slip` often wrong). */
export const play = (seed: number, off = 0, slip = 0, hunt = true) => {
  const g = new Simb(rnd(seed)), r = rnd(seed + 7); let done = new Set<string>(); let n = 0;
  while (!g.over && n++ < 60 * 400) { g.step(g.bpm / 60 / 60); if (g.i < 0) continue; const R = g.round; if (R.kind === 'call' && g.answer) R.notes.forEach((x, i) => { const k = `${g.i}:${i}`; if (!done.has(k) && g.b - R.len >= x.b + off * R.bpm / 60) { done.add(k); if (r() >= slip) g.tap(x.s); else g.tap(((x.s + 1) % 3) as Stroke); } }); else if (R.kind === 'hunt' && hunt && g.b > 3) g.grab(R.who); else if (R.kind === 'solo' && Math.abs(g.b * 2 - Math.round(g.b * 2)) < 0.02) g.tap(0); }
  return g;
};
describe('simb: the drums and the lion', () => {
  it('a programme: calls that get harder, a hunt every fourth, a solo at the end', () => { const p = programme(rnd(4)); expect(p).toHaveLength(S.rounds); expect(p[3].kind).toBe('hunt'); expect(p[p.length - 1].kind).toBe('solo'); const c = p.filter(x => x.kind === 'call'); expect(c[c.length - 1].notes.length).toBeGreaterThan(c[0].notes.length); });
  it('said back on time, every stroke is perfect and the circle burns', () => { const g = play(11); expect(g.won).toBe(true); expect(g.miss).toBe(0); expect(g.good).toBe(0); expect(g.score).toBeGreaterThan(0.95); expect(g.heat).toBe(100); });
  it('a tenth late still counts, two tenths do not', () => { const a = play(11, 0.09); expect(a.miss).toBe(0); expect(a.perfect).toBe(0); expect(a.score).toBeLessThan(0.88); const b = play(11, 0.2); expect(b.won).toBe(false); });
  it('wrong drums cool the circle; nobody playing empties it', () => { expect(play(11, 0, 0.7).won).toBe(false); const g = new Simb(rnd(3)); let n = 0; while (!g.over && n++ < 9e4) g.step(1 / 40); expect(g.won).toBe(false); });
  it('touching the wrong child costs, the right one pays', () => { const g = new Simb(rnd(5)); while (g.i < 3) { g.step(1 / 40); if (g.round.kind === 'call') g.heat = 60; } while (g.b < 2) g.step(1 / 40); const R = g.round; if (R.kind !== 'hunt') throw new Error('hunt'); const h = g.heat; g.grab((R.who + 1) % R.n); expect(g.heat).toBeLessThan(h); g.grab(R.who); expect(g.caught).toBe(1); g.grab(R.who); expect(g.caught).toBe(1); });
  it('the first phrases are shown, some later ones are only heard', () => { for (let s = 0; s < 12; s++) { const c = programme(rnd(s * 31)).filter(x => x.kind === 'call'); expect(c.slice(0, 5).every(x => !x.ear)).toBe(true); expect(c.some(x => x.ear)).toBe(true); } });
});
