import { describe, expect, it } from 'vitest';
import { Brain } from '../src/minigames/lamb/brain';
import { RIVALS } from '../src/minigames/lamb/rivals';
import { Fight, REST, T, rng, throwOf, throwScore, type Intent } from '../src/minigames/lamb/rules';

const D = 1 / 120, go = (f: Fight, s: number, a: Partial<Intent> = {}, b: Partial<Intent> = {}) => { for (let t = 0; t < s; t += D) f.step(D, { ...REST, ...a }, { ...REST, ...b }); };
const tap = (f: Fight, a: Partial<Intent>, b: Partial<Intent> = {}) => { f.step(D, { ...REST, ...a }, { ...REST, ...b }); f.step(D, REST, { ...REST }); };
const near = (seed = 3) => { const f = new Fight({}, {}, seed); f.begin(); f.dist = 1.2; return f; };
const kinds = (f: Fight) => f.ev.map(e => e.k);

describe('làmb: standing', () => {
  it('a jab lands, hurts and costs breath; out of reach it finds nothing', () => {
    const f = near(); tap(f, { strike: true }); go(f, 0.3); expect(f.m[1].vit).toBeLessThan(100); expect(f.m[0].breath).toBeLessThan(100);
    const g = near(); g.dist = 2.6; tap(g, { strike: true }); go(g, 0.3); expect(g.m[1].vit).toBe(100); expect(kinds(g)).toContain('miss');
  });
  it('a held guard takes most of a blow; raised at the last instant it parries and opens him', () => {
    const f = near(); go(f, 0.4, {}, { guard: true }); f.step(D, { ...REST, strike: true }, { ...REST, guard: true }); go(f, 0.3, {}, { guard: true }); expect(kinds(f)).toContain('block'); expect(f.m[1].vit).toBeGreaterThan(98);
    const g = near(); tap(g, { strike: true }); go(g, 0.05); go(g, 0.2, {}, { guard: true }); expect(kinds(g)).toContain('parry'); expect(g.m[0].open).toBeGreaterThan(0); expect(g.m[1].vit).toBe(100);
  });
  it('a grab goes through a guard, a strike stops a grab, a slip makes it miss', () => {
    const f = near(); go(f, 0.4, {}, { guard: true }); f.step(D, { ...REST, grab: true }, { ...REST, guard: true }); go(f, 0.4, {}, { guard: true }); expect(f.phase).toBe('clinch');
    const g = near(); g.step(D, REST, { ...REST, grab: true }); tap(g, { strike: true }); go(g, 0.3); expect(kinds(g)).toContain('stuffed'); expect(g.phase).toBe('stand');
    const h = near(); h.step(D, REST, { ...REST, grab: true }); go(h, 0.14); tap(h, { slip: true, y: 1 }); go(h, 0.3); expect(kinds(h)).toContain('slipped'); expect(h.m[1].open).toBeGreaterThan(0);
  });
  it('a cocked blow can be let go of, and a big one breaks a guard', () => {
    const f = near(); f.step(D, { ...REST, cock: true, strike: true }, REST); go(f, 0.3, { strike: true }); f.step(D, { ...REST, strike: true, guard: true }, REST); expect(kinds(f)).toContain('feint'); expect(f.m[0].act).toBe('free');
    const g = near(); for (let k = 0; k < 4 && !g.ev.some(e => e.k === 'block' && e.broke); k++) { g.dist = 1.2; g.step(D, { ...REST, cock: true, strike: true }, { ...REST, guard: true }); go(g, 0.9, { strike: true }, { guard: true }); go(g, 0.3, {}, { guard: true }); go(g, 0.6, {}, { guard: true }); } expect(g.ev.some(e => e.k === 'block' && e.broke)).toBe(true);
  });
  it('nobody is held in blows for ever: he sets his teeth', () => { const f = near(); for (let k = 0; k < 14; k++) { f.dist = 1.2; tap(f, { strike: true }); go(f, 0.3); } expect(kinds(f)).toContain('iron'); });
  it('a shut eye lets blows through the guard on that side', () => { const run = (e: number) => { const f = near(); f.m[1].eye.R = e; go(f, 0.4, {}, { guard: true }); f.step(D, { ...REST, strike: true }, { ...REST, guard: true }); go(f, 0.3, {}, { guard: true }); return 100 - f.m[1].vit; }; expect(run(0.9)).toBeGreaterThan(run(0) * 1.5); });
  it('out of breath he stands there, open', () => { const f = near(); f.m[0].breath = 3; tap(f, { strike: true }); expect(f.m[0].act).toBe('gasp'); });
});

describe('làmb: the clinch and the fall', () => {
  const held = (seed = 3) => { const f = near(seed); f.enter(null); f.m[0].bal = { x: 0, y: 0 }; f.m[1].bal = { x: 0, y: 0 }; return f; };
  it('my push carries him back, my pull brings him forward, my side takes him with me', () => {
    const f = held(); go(f, 0.7, { x: 1 }); expect(f.m[1].bal.x).toBeLessThan(-0.2); const g = held(); go(g, 0.7, { x: -1 }); expect(g.m[1].bal.x).toBeGreaterThan(0.2); const h = held(); go(h, 0.7, { y: 1 }); expect(h.m[1].bal.y).toBeGreaterThan(0.2);
  });
  it('left alone, or sunk on his legs, he comes back to his balance', () => { const f = held(); f.m[1].bal = { x: -0.7, y: 0 }; go(f, 1.2); expect(Math.abs(f.m[1].bal.x)).toBeLessThan(0.2); });
  it('a throw goes where he leans and costs against it', () => {
    const f = held(); f.m[1].bal = { x: -0.8, y: 0 }; const back = throwScore(f.m[0], f.m[1], { x: 1, y: 0 }), pull = throwScore(f.m[0], f.m[1], { x: -1, y: 0 }); expect(back).toBeGreaterThan(pull + 0.8);
    const g = held(); g.m[1].bal = { x: 0.8, y: 0 }; tap(g, { x: 1, grab: true }); go(g, 0.35); expect(kinds(g)).toContain('countered'); expect(g.m[0].exposed).toBeGreaterThan(0);
  });
  it('a fresh man stands where a worn one falls; an anchored one harder still', () => { const f = held(), [a, b] = f.m; b.bal = { x: -0.7, y: 0 }; const s = throwScore(a, b, { x: 1, y: 0 }); b.vit = 20; b.breath = 15; expect(throwScore(a, b, { x: 1, y: 0 })).toBeGreaterThan(s + 0.2); const w = throwScore(a, b, { x: 1, y: 0 }); b.anchor = true; expect(throwScore(a, b, { x: 1, y: 0 })).toBeLessThan(w - 0.2); });
  it('on the edge: the one who throws his weight the other way may stay up, the one who does not falls', () => {
    const edge = (w: Partial<Intent>) => { const f = held(); f.m[1].bal = { x: -0.95, y: 0 }; f.m[1].vit = 45; f.m[0].hold = 0.6; f.step(D, { ...REST, x: 1, grab: true }, REST); go(f, 0.3, { x: 1 }); expect(f.phase).toBe('teeter'); go(f, T.teeter + 0.1, {}, w); return f; };
    const down = edge({}); expect(down.phase).toBe('fall'); expect(down.winner).toBe(0); expect(edge({ x: 1, guard: true }).phase).not.toBe('fall');
  });
  it('the roots charm holds once', () => { const f = held(); f.m[1].charm = 'racine'; f.m[1].bal = { x: -0.95, y: 0 }; f.m[1].vit = 30; f.m[0].hold = 0.6; tap(f, { x: 1, grab: true }); go(f, 0.4 + T.teeter); expect(f.phase).toBe('clinch'); expect(f.m[1].charm).toBeNull(); });
  it('the direction names the throw', () => { expect(throwOf({ x: 1, y: 0 }, 0.2)).toBe('croc'); expect(throwOf({ x: -1, y: 0 }, 0.2)).toBe('ramene'); expect(throwOf({ x: 0, y: 1 }, 0.5)).toBe('hanche'); expect(throwOf({ x: 0, y: 1 }, 0.2)).toBe('balai'); expect(throwOf({ x: 0, y: 0 }, 0.8)).toBe('souleve'); });
  it('the clock ends it on points', () => { const f = near(); f.clock = 0.2; f.m[0].points = 9; go(f, 0.4); expect(f.phase).toBe('over'); expect(f.winner).toBe(0); });
});

describe('làmb: the ladder', () => {
  const bout = (k: number, seed: number, bot: (f: Fight, n: number) => Intent) => { const R = RIVALS[k], f = new Fight({}, R.man, seed); f.bpm = R.bpm; f.begin(); const b = new Brain(f, f.m[1], R.n); let n = 0; while (f.phase !== 'fall' && f.phase !== 'over' && f.t < 170) { const i = bot(f, n++); f.step(1 / 60, i, b.think(1 / 60)); } return f; };
  it('eight men, purses that climb, wind-ups that shorten', () => { expect(RIVALS).toHaveLength(8); for (let k = 1; k < 8; k++) expect(RIVALS[k].purse).toBeGreaterThan(RIVALS[k - 1].purse); expect(RIVALS[7].man.tell!).toBeLessThan(RIVALS[0].man.tell!); expect(new Set(RIVALS.map(r => r.key)).size).toBe(8); });
  it('every bout ends, and mashing one button does not climb the ladder', () => { let w = 0; for (let k = 3; k < 8; k++) for (let s = 1; s <= 8; s++) { const f = bout(k, s * 31, (g, n) => ({ ...REST, x: 1, strike: n % 8 < 3, grab: g.phase === 'clinch' && n % 60 < 3 })); expect(f.phase === 'fall' || f.phase === 'over').toBe(true); if (f.winner === 0) w++; } expect(w).toBeLessThan(16); });
  it('the first man can be beaten by someone who only knows the basics', () => { let w = 0; for (let s = 1; s <= 12; s++) { const r = rng(s), f = bout(0, s * 17, (g, n) => { const o = g.m[1], i = { ...REST, x: g.dist > 1.35 ? 1 : 0 }; if (g.phase === 'clinch') { i.x = g.m[1].last.x > 0.3 ? -1 : 1; if (n % 40 === 0) { i.grab = true; i.x = o.bal.x > 0 ? -1 : 1; } return i; } if (g.phase === 'teeter') { i.x = -g.tee!.dir.x; i.y = -g.tee!.dir.y; return i; } if (o.act === 'cock' && o.t > 0.45) i.slip = r() < 0.12; else if (n % 26 === 0) i.strike = true; else if (n % 170 === 0) i.grab = true; return i; }); if (f.winner === 0) w++; } expect(w).toBeGreaterThanOrEqual(7); });
  it('same seed, same bout', () => { const a = bout(4, 5, (_, n) => ({ ...REST, strike: n % 30 < 3, x: 1 })), b = bout(4, 5, (_, n) => ({ ...REST, strike: n % 30 < 3, x: 1 })); expect(a.t).toBe(b.t); expect(a.winner).toBe(b.winner); });
});
