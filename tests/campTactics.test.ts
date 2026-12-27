import { describe, expect, it } from 'vitest';
import { CampMatch } from '../src/multiplayer/campMatch';
import { ST } from '../src/multiplayer/campEngine';
import { TAC, TACTICS, adapt, type Tactic } from '../src/multiplayer/campTactics';
import { CAM_PRESETS, camRig, camDefaults, stickYaw } from '../src/game/campCamera';

/** An AI-only 7-a-side match played for `secs`, each side its own way: what the football looked like. */
function play(a: Tactic | null, b: Tactic | null, seed: number, secs = 150) {
  const m = new CampMatch([], { seed, format: 'grand7', level: 2, hz: 60, seconds: secs, tactic: [a, b] }), e = m.sim;
  e.adaptive = false; e.setTactic(0, a); e.setTactic(1, b);
  const st = [0, 1].map(() => ({ pass: 0, len: 0, line: 0, n: 0, top: 0, sp: [] as number[] }));
  let last: unknown = null;
  for (let i = 0; i < 60 * (secs + 40) && e.phase !== 'over' && e.phase !== 'shootout'; i++) {
    m.step();
    for (const p of e.players) if (!p.keeper && p.st === ST.free && e.phase === 'play') st[p.team].sp.push(Math.hypot(p.vx, p.vz) / p.pace);
    if (e.phase !== 'play') continue;
    if (e.pass && e.pass !== last) { last = e.pass; const f = e.get(e.pass.from), q = e.get(e.pass.to); if (f && q && !f.keeper) { st[f.team].pass++; st[f.team].len += Math.hypot(q.x - f.x, q.z - f.z); } }
    const o = e.get(e.owner);
    if (o && !o.keeper && i % 15 === 0) {
      const t = (1 - o.team) as 0 | 1, d = e.dir(t); let deep = 99;
      for (const q of e.players) if (q.team === t && !q.keeper) deep = Math.min(deep, q.x * d);
      st[t].line += deep + e.P.hx; st[t].n++;
    }
  }
  return { e, st: st.map(s => ({ passes: s.pass, len: s.len / Math.max(1, s.pass), line: s.line / Math.max(1, s.n), top: s.sp.sort((x, y) => x - y)[Math.floor(s.sp.length * 0.995)] ?? 0 })) };
}

describe('Grand Camp: a side\'s way of playing', () => {
  it('Petit Camp has none (the street\'s own football); Grand Camp gives each side one', () => {
    expect(new CampMatch([], { seed: 3, format: 'petit5' }).sim.tacticOf(0)).toBeNull();
    const m = new CampMatch([{ sid: 1, team: 0 }], { seed: 3, format: 'grand7' });
    expect(m.sim.tacticOf(0)).toBe('possession');
    expect(TACTICS).toContain(m.sim.tacticOf(1));
    expect(new CampMatch([{ sid: 1, team: 0 }], { seed: 3, format: 'grand7', tactic: ['direct', null] }).sim.tacticOf(0)).toBe('direct');
  });
  it('the other side\'s way changes from one match to the next', () => {
    const seen = new Set<string | null>();
    for (let s = 1; s <= 16; s++) seen.add(new CampMatch([{ sid: 1, team: 0 }], { seed: s * 7919, format: 'grand11' }).sim.tacticOf(1));
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });
  it('an AI side reads the score and the clock', () => {
    expect(adapt('possession', 0.2, -1)).toBe('possession');
    expect(adapt('possession', 0.8, -1)).toBe('press');
    expect(adapt('press', 0.8, -1)).toBe('direct');
    expect(adapt('possession', 0.8, 1)).toBe('counter');
    expect(adapt('counter', 0.5, -2)).toBe('direct');
    const m = new CampMatch([], { seed: 5, format: 'grand7', level: 2, tactic: ['possession', 'possession'] }), e = m.sim;
    e.clock = e.seconds * 0.8; e.score[1] = 1;
    for (let i = 0; i < 61; i++) m.step();
    expect(e.tacticOf(0)).toBe('press'); expect(e.tacticOf(1)).toBe('counter');
  });
  it('a person\'s side keeps the way they chose', () => {
    const m = new CampMatch([{ sid: 1, team: 0 }], { seed: 5, format: 'grand7', level: 2, tactic: ['possession', 'direct'] }), e = m.sim;
    e.clock = e.seconds * 0.8; e.score[1] = 1;
    for (let i = 0; i < 61; i++) m.step();
    expect(e.tacticOf(0)).toBe('possession');
  });
  it('a pressing side holds a higher line than a side that sits and breaks', () => {
    let press = 0, counter = 0;
    for (const s of [11, 23]) { press += play('press', 'possession', s).st[0].line; counter += play('counter', 'possession', s).st[0].line; }
    expect(press - counter).toBeGreaterThan(8);
  }, 120000);
  it('a possession side plays more and shorter passes than a direct one', () => {
    let pl = 0, dl = 0, pn = 0, dn = 0;
    for (const s of [11, 23]) { const r = play('possession', 'direct', s).st; pl += r[0].len; dl += r[1].len; pn += r[0].passes; dn += r[1].passes; }
    expect(dl - pl).toBeGreaterThan(1.5);
    expect(pn).toBeGreaterThan(dn * 1.2);
  }, 120000);
  it('no way of playing gives a body more than its own pace', () => {
    // (the street's own football on the same pitch is the measure: a body's top speed is its kind's, whatever its side plays)
    const base = play(null, null, 7, 60).st, top = Math.max(base[0].top, base[1].top);
    for (const t of TACTICS) { const r = play(t, 'press', 7, 60).st; expect(r[0].top).toBeLessThan(top * 1.03); expect(r[1].top).toBeLessThan(top * 1.03); }
    for (const t of TACTICS) expect(TAC[t].on).toBe(true);
  }, 120000);
  it('the same seed plays the same match; another seed, another match', () => {
    const a = play('possession', 'counter', 9, 60).e, b = play('possession', 'counter', 9, 60).e, c = play('possession', 'counter', 10, 60).e;
    expect([a.stats.touches, a.stats.passes, a.score]).toEqual([b.stats.touches, b.stats.passes, b.score]);
    expect([a.stats.touches, a.stats.passes]).not.toEqual([c.stats.touches, c.stats.passes]);
    expect(a.trait[0].flank).not.toBe(c.trait[0].flank);
  }, 120000);
});

describe('the aerial camera', () => {
  it('is one of the presets, high above the pitch, the stick as on the touchline cameras', () => {
    expect(CAM_PRESETS).toContain('aerienne');
    const p = { ...camDefaults('grand'), preset: 'aerienne' as const }, a = camRig(p, 50), t = camRig({ ...p, preset: 'tactique' }, 50), b = camRig({ ...p, preset: 'broadcast' }, 50);
    expect(a.el).toBeGreaterThanOrEqual(65); expect(a.el).toBeGreaterThan(t.el + 10);
    expect(Math.sin(a.el * Math.PI / 180) * a.dist).toBeGreaterThan(Math.sin(b.el * Math.PI / 180) * b.dist * 1.8);
    expect(stickYaw('aerienne', 1, 1)).toBe(stickYaw('broadcast', 1, 1));
  });
});
