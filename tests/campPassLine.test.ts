import { describe, expect, it } from 'vitest';
import { passPick } from '../src/multiplayer/campEngine';
import { parseInput } from '../src/multiplayer/campProtocol';
import { rng } from '../src/core/rng';
import { giveBall, run, scene } from './helpers/campWatch';

/**
 * Grand Camp: the pass line (src/game/grandCamp.ts draws it to `passPick`'s teammate; ✕ and ○ send his number). The man the line points at is
 * the man who gets the ball — no other teammate takes it on its way, nor the passer running after it — unless an opponent cuts it out.
 */
const clampX = (x: number) => Math.max(-18, Math.min(18, x)), clampZ = (z: number) => Math.max(-13, Math.min(13, z));
function trial(seed: number, kind: 'pass' | 'lob', defenders: boolean) {
  const r = rng(seed * 7 + 1), mates = [0, 1, 2].map(i => { const a = r() * 6.28, d = 6 + r() * 14; return { id: 100 + i, team: 0 as const, slot: i + 1, x: clampX(-4 + Math.sin(a) * d), z: clampZ(Math.cos(a) * d) }; });
  const opps = defenders ? [0, 1, 2].map(i => ({ id: 110 + i, team: 1 as const, slot: i, x: clampX(-4 + (r() - 0.5) * 24), z: clampZ((r() - 0.5) * 20) })) : [];
  const e = scene([{ id: 1, team: 0, slot: 0, x: -4, z: 0 }, ...mates, ...opps], { seed, ai: true });
  for (const m of [...mates, ...opps]) e.setHuman(m.id, false);
  giveBall(e, 1); run(e, 0.2);
  const t = mates[Math.floor(r() * 3)], p = e.get(1)!, n = Math.hypot(t.x - p.x, t.z - p.z);
  e.input(1, (t.x - p.x) / n, (t.z - p.z) / n); e.ask(1, kind, 0.5, t.id);
  const ev = run(e, 0.4); e.input(1, 0, 0);
  let got = -1; run(e, 3.5, x => { if (x.owner >= 0 && x.owner !== 1) { got = x.owner; return true; } });
  return { aimed: t.id, to: ev.find(x => x.k === 'pass')?.to, got };
}

describe('Grand Camp: the pass line', () => {
  it('a pass or a lob to the teammate the line shows, nobody in the way: he gets it, every time', () => {
    for (const kind of ['pass', 'lob'] as const) for (let s = 1; s <= 60; s++) { const r = trial(s, kind, false); expect(r.to, `${kind} seed ${s}`).toBe(r.aimed); expect(r.got, `${kind} seed ${s}`).toBe(r.aimed); }
  });
  it('with defenders about: he gets it or an opponent cuts it out — never another teammate by accident', () => {
    let mine = 0, cut = 0;
    for (const kind of ['pass', 'lob'] as const) for (let s = 1; s <= 60; s++) {
      const r = trial(s, kind, true);
      if (r.got === r.aimed) mine++; else if (r.got >= 110) cut++;
      else expect(r.got === -1 || r.got >= 110 || r.got === r.aimed, `${kind} seed ${s}: got ${r.got}`).toBe(true);
    }
    expect(mine).toBeGreaterThan(120 * 0.75); expect(mine + cut).toBeGreaterThan(120 * 0.95);
  });
  it('the line\'s teammate: the one the stick points at; nobody that way, the best placed anywhere; never myself, never an opponent', () => {
    const bodies = [{ id: 1, team: 0 as const, x: 0, z: 0, keeper: false }, { id: 2, team: 0 as const, x: 10, z: 0, keeper: false }, { id: 3, team: 0 as const, x: 0, z: 10, keeper: false }, { id: 9, team: 1 as const, x: -8, z: 0, keeper: false }];
    expect(passPick(bodies, 1, 0, 0, 0, Math.PI / 2, false)).toBe(2);                    // stick toward +x
    expect(passPick(bodies, 1, 0, 0, 0, 0, false)).toBe(3);                              // toward +z
    expect([2, 3]).toContain(passPick(bodies, 1, 0, 0, 0, -Math.PI / 2, false));          // toward the opponent: one of mine all the same
    expect(passPick([bodies[0], bodies[3]], 1, 0, 0, 0, 0, false)).toBe(-1);
  });
  it('on the wire: `t` (the line\'s teammate) only with a pass or a lob, a whole number', () => {
    expect(parseInput({ type: 'in', s: 1, mx: 0, mz: 1, f: 0, a: 'pass', t: 102 })).toMatchObject({ a: 'pass', t: 102 });
    expect(parseInput({ type: 'in', s: 1, mx: 0, mz: 1, f: 0, a: 'lob', t: 3 })).toMatchObject({ a: 'lob', t: 3 });
    for (const bad of [{ a: 'shot', t: 3 }, { t: 3 }, { a: 'pass', t: -1 }, { a: 'pass', t: 1.5 }, { a: 'pass', t: '3' }]) expect(parseInput({ type: 'in', s: 1, mx: 0, mz: 1, f: 0, ...bad }), JSON.stringify(bad)).toBeNull();
  });
});
