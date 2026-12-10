import { describe, expect, it } from 'vitest';
import { CampMatch } from '../src/multiplayer/campMatch';
import { smallGoal, pitchFor, FORMATS, FORMATIONS, PITCHES } from '../src/multiplayer/campFormats';
import { newBall, stepBall } from '../src/game/footballSim';

describe('Football 2.0: four formats on one engine', () => {
  it('every Grand Camp shape has one place a side per outfield player, all on the pitch, the back line behind the front', () => {
    for (const f of [FORMATS.grand7, FORMATS.grand11]) for (const name of f.formations) {
      const F = FORMATIONS[name];
      expect(F.pos.length, name).toBe(f.perSide); expect(F.roles.length, name).toBe(f.perSide);
      for (const [x, z] of F.pos) { expect(Math.abs(x)).toBeLessThan(1); expect(Math.abs(z)).toBeLessThan(1); }
      expect(F.pos[0][0]).toBeLessThan(F.pos[F.pos.length - 1][0]);
      expect(F.roles).toContain('striker'); expect(F.roles).toContain('defender');
    }
  });
  it('a format sets the pitch, the sides, offside and the shapes; kick-off places are in each half, out of the centre circle', () => {
    for (const id of ['petit3', 'petit5', 'grand7', 'grand11'] as const) {
      const F = FORMATS[id], m = new CampMatch([{ sid: 1, team: 0 }], { format: id, seed: 4 }), e = m.sim;
      expect(e.P).toEqual(F.pitch); expect(e.perSide).toBe(F.perSide); expect(e.offsides).toBe(F.offside);
      expect(e.players.length).toBe(2 * F.perSide + (F.keepers ? 2 : 0));           // (Petit Camp's small goals have no keeper)
      expect(e.players.some(p => p.keeper)).toBe(F.keepers);
      if (F.formations.length) expect(e.formations[0]).toBe(F.formations[0]);
      const s = m.snapshot();
      for (const p of s.players) { const t = m.cast.find(c => c.sid === p.sid)!.team, d = t === 0 ? 1 : -1; if (p.sid !== e.taker) expect(p.x * d).toBeLessThanOrEqual(0.01); expect(Math.abs(p.z)).toBeLessThan(F.pitch.hz); }
    }
  });
  it('each side its own shape; the people in it take the place of their kind', () => {
    const m = new CampMatch([{ sid: 1, team: 0, arch: 'defender' }], { format: 'grand11', formation: ['4-4-2', '4-2-3-1'], seed: 2 });
    expect(m.sim.formations).toEqual(['4-4-2', '4-2-3-1']);
    expect(m.sim.get(1)!.role).toBe('defender');
    expect(m.cast.filter(c => c.team === 1 && !c.keeper).map(c => c.role).sort()).toEqual([...FORMATIONS['4-2-3-1'].roles].sort());
  });
  it('the ball knows its pitch: a shot inside a 7-a-side post is a goal, one just inside the street goal’s post but outside the smaller one is not', () => {
    const shoot = (z: number, dims?: typeof PITCHES.seven) => {
      const P = dims ?? PITCHES.street, b = { ...newBall(P.hx - 3, z), vx: 20, dims }, ev: { kind: string }[] = [];
      for (let i = 0; i < 60 && !b.net; i++) stepBall(b, 1 / 60, ev as never);
      return !!b.net;
    };
    expect(shoot(2.7)).toBe(true);                                                     // (inside the street goal's 3 m post)
    expect(shoot(2.7, PITCHES.seven)).toBe(false);                                    // (outside the 7-a-side goal's 2.5 m)
    expect(shoot(1.5, PITCHES.seven)).toBe(true);
  });
  it('whole AI matches at 7 and 11 a side are football: goals, passes, nobody stuck, offside held to', () => {
    for (const id of ['grand7', 'grand11'] as const) {
      const m = new CampMatch([], { format: id, seed: 9, seconds: 120 }); let n = 0;
      while (m.sim.phase !== 'over' && n++ < 120 * 60 * 3) m.step();
      const s = m.sim.stats;
      expect(m.sim.phase, id).toBe('over');
      expect(s.passes, id).toBeGreaterThan(40); expect(s.completed / s.passes).toBeGreaterThan(0.75);
      expect(s.shots, id).toBeGreaterThan(0);
      expect(s.offsides, id).toBeLessThan(4);
    }
  });
  it('Petit Camp: small goals (1.8 × 0.9 m), nobody in goal, a pitch sized to the players; Grand Camp keeps its goals and keepers', () => {
    for (const id of ['petit3', 'petit5'] as const) {
      const P = FORMATS[id].pitch;
      expect(smallGoal(P)).toBe(true); expect(2 * P.post).toBeCloseTo(id === 'petit3' ? 1.8 : 2); expect(P.bar).toBeCloseTo(id === 'petit3' ? 0.9 : 1);   // (1.8 × 0.9 m at three a side, 2 × 1 m at five) expect(FORMATS[id].keepers).toBe(false);
      const perPlayer = (4 * P.hx * P.hz) / (2 * FORMATS[id].perSide);
      expect(perPlayer).toBeGreaterThan(55); expect(perPlayer).toBeLessThan(90);
    }
    expect(FORMATS.petit3.pitch.hx).toBeLessThan(FORMATS.petit5.pitch.hx);
    for (const id of ['grand7', 'grand11'] as const) { expect(smallGoal(FORMATS[id].pitch)).toBe(false); expect(FORMATS[id].keepers).toBe(true); }
    expect(FORMATS.grand11.pitch.post).toBeCloseTo(3.66); expect(FORMATS.grand11.pitch.bar).toBeCloseTo(2.44);
  });
  it('Petit Camp is played and scored in with the AI alone: goals go in under the small bar, shots are not all goals', () => {
    let goals = 0, shots = 0;
    for (const seed of [3, 7, 11]) {
      const m = new CampMatch([], { format: 'petit5', seed, level: 1, seconds: 480, goals: 99 }), e = m.sim;
      for (let i = 0; i < 60 * 480 * 2 && e.phase !== 'over'; i++) {
        m.step();
        if (e.ball.net) { expect(e.ball.h).toBeLessThan(e.P.bar); expect(Math.abs(e.ball.z)).toBeLessThan(e.P.post); }
      }
      goals += e.score[0] + e.score[1]; shots += e.stats.shots;
    }
    expect(goals).toBeGreaterThan(2); expect(shots).toBeGreaterThan(goals);
  });
});

describe('Petit Camp: the street game — chained moves, Style, DOFF, cages', () => {
  const street = (o: Record<string, unknown> = {}) => new CampMatch([{ sid: 1, team: 0 }], { seed: 5, format: 'petit3', ...o });
  const give = (m: CampMatch, id: number) => { const e = m.sim as unknown as { ball: { x: number; z: number; vx: number; vz: number; h: number; vh: number }; owner: number; last: number; lastTeam: number; phase: string }, p = m.sim.get(id)!; e.phase = 'play'; e.ball.x = p.x + Math.sin(p.f) * 0.4; e.ball.z = p.z + Math.cos(p.f) * 0.4; e.ball.vx = e.ball.vz = e.ball.vh = 0; e.ball.h = 0; e.owner = id; e.last = id; e.lastTeam = p.team; };
  const body = (m: CampMatch) => m.sim.players.find(p => p.human)!;
  it('the stick picks the move, the same input always the same move — its bigger sister only while DOFF burns', () => {
    const m = street(), e = m.sim, p = body(m);
    for (const q of e.players) if (q !== p) { q.x = -10; q.z = (q.id % 5) - 6; }
    p.x = 0; p.z = 0; p.f = Math.PI / 2; p.vx = 4; give(m, p.id);
    const kinds = () => m.events.filter(v => v.k === 'skill').map(v => v.d);
    const go = (a: number, wait: number) => { p.st = 0; p.f = Math.PI / 2; give(m, p.id); e.input(p.id, Math.sin(Math.PI / 2 + a), Math.cos(Math.PI / 2 + a)); e.ask(p.id, 'skill'); for (let i = 0; i < wait * 60; i++) m.stepOnce(); };
    go(0.8, 0.5); go(0.8, 0.5);                       // a diagonal, twice in quick succession: the same move both times
    go(1.6, 0.5); go(1.6, 0.5);                       // to the side, twice: the same
    expect(kinds().slice(0, 4)).toEqual(['stepover', 'stepover', 'soleroll', 'soleroll']);
    e.doff[p.team].until = e.t + 6;                   // DOFF lit (everyone sees it burn): the bigger sisters
    go(0.8, 0.5); go(1.6, 0.5);
    expect(kinds().slice(4, 6)).toEqual(['elastico', 'roulette']);
  });
  it('Style is counted apart from goals, a repeat is worth less, and it fills the DOFF meter — Grand Camp has none of it', () => {
    const m = street(), e = m.sim, p = body(m);
    for (const q of e.players) if (q !== p) { q.x = -10; q.z = (q.id % 5) - 6; }
    p.x = 0; p.z = 0; p.f = Math.PI / 2; give(m, p.id);
    const pts: number[] = [];
    for (let n = 0; n < 3; n++) { p.st = 0; p.f = Math.PI / 2; give(m, p.id); e.input(p.id, 0, 0); p.vx = p.vz = 0; e.ask(p.id, 'skill'); for (let i = 0; i < 30; i++) m.stepOnce(); }
    for (const v of m.events) if (v.k === 'style') pts.push(+v.d!.split(':')[1]);
    expect(pts.length).toBe(3); expect(pts[1]).toBeLessThan(pts[0] * 2); expect(pts[2]).toBeLessThanOrEqual(pts[1]);
    expect(e.style[0]).toBe(pts.reduce((a, b) => a + b, 0)); expect(e.score).toEqual([0, 0]);
    expect(e.doff[0].m).toBeGreaterThan(0);
    const g = new CampMatch([], { seed: 5, format: 'grand7', seconds: 60 });
    while (g.sim.phase !== 'over') g.stepOnce();
    expect(g.sim.style).toEqual([0, 0]); expect(g.events.some(v => v.k === 'style' || v.k === 'doff')).toBe(false);
  });
  it('DOFF: lit only with a full meter and the ball, and put out the moment the ball is lost', () => {
    const m = street(), e = m.sim, p = body(m);
    give(m, p.id); e.ask(p.id, 'doff');
    expect(e.doffOn(0)).toBe(false);
    e.doff[0].m = 1; e.ask(p.id, 'doff');
    expect(e.doffOn(0)).toBe(true); expect(m.stepOnce().some(v => v.k === 'doff' && v.d === 'on')).toBe(true);
    let cut = false;
    for (let i = 0; i < 60 * 12 && !cut; i++) cut = m.stepOnce().some(v => v.k === 'doff');
    expect(e.doffOn(0)).toBe(false);
  });
  it('a cage keeps the ball in: no kick-ins, the ball comes back off the walls', () => {
    const m = new CampMatch([], { seed: 3, format: 'petit3', court: 'plateau', goals: 99, seconds: 120 });
    while (m.sim.phase !== 'over') m.stepOnce();
    expect(m.events.some(v => v.k === 'out')).toBe(false);
    expect(m.events.some(v => v.k === 'wall')).toBe(true);
    expect(pitchFor('petit3', 'plateau').walls).toBeGreaterThan(2); expect(pitchFor('petit3', 'pikine').walls).toBeUndefined(); expect(pitchFor('grand7', 'plateau').walls).toBeUndefined();
  });
});

describe('Petit Camp: the court\'s options — rebounds, rounded corners, keepers, the power shot', () => {
  it('boards round an open court: the ball stays in, and a ball driven into a corner comes back out of it', () => {
    const P = pitchFor('petit3', 'pikine', { walls: true });
    expect(P.walls).toBeGreaterThan(2); expect(P.round).toBeGreaterThan(1); expect(pitchFor('petit3', 'plateau', { walls: true }).round).toBe(0); expect(pitchFor('petit3', 'plateau', { walls: false }).walls).toBeUndefined();
    const b = newBall(); b.dims = P; b.x = P.hx - 3; b.z = P.hz - 3; b.vx = 9; b.vz = 9;
    let far = 0;
    for (let i = 0; i < 240; i++) { stepBall(b, 1 / 60); far = Math.max(far, Math.hypot(Math.max(0, Math.abs(b.x) - (P.hx - P.round!)), Math.max(0, Math.abs(b.z) - (P.hz - P.round!)))); }
    expect(far).toBeLessThanOrEqual(P.round! + 0.01);                                   // never beyond the arc
    expect(b.x).toBeLessThan(P.hx - 1.5); expect(b.z).toBeLessThan(P.hz - 1.5);          // and back out toward the middle
  });
  it('with keepers: a keeper each in a 3 × 2 m goal, still the street game', () => {
    const m = new CampMatch([], { seed: 4, format: 'petit3', keepers: true, seconds: 60, goals: 99 }), e = m.sim;
    expect(e.players.filter(p => p.keeper).length).toBe(2); expect(2 * e.P.post).toBeCloseTo(3); expect(e.P.bar).toBeCloseTo(2);
    expect(e.street).toBe(true); expect(smallGoal(e.P)).toBe(false);
    expect(new CampMatch([], { seed: 4, format: 'petit3' }).sim.players.some(p => p.keeper)).toBe(false);
  });
  it('a full □ is the power shot: a longer wind-up, a harder strike', () => {
    const shot = (pw: number) => {
      const m = new CampMatch([{ sid: 1, team: 0 }], { seed: 5, format: 'petit3' }), e = m.sim, p = e.players.find(q => q.human)!;
      for (const q of e.players) if (q !== p) { q.x = -11; q.z = (q.id % 5) - 6; }
      const E = e as unknown as { ball: { x: number; z: number; vx: number; vz: number; h: number; vh: number }; owner: number; last: number; lastTeam: number; phase: string };
      p.x = 2; p.z = 0; p.f = Math.PI / 2; E.phase = 'play'; E.ball.x = 2.4; E.ball.z = 0; E.ball.vx = E.ball.vz = E.ball.vh = 0; E.ball.h = 0; E.owner = p.id; E.last = p.id; E.lastTeam = 0;
      e.input(p.id, 1, 0); e.ask(p.id, 'shot', pw);
      let t = 0, ev: string | undefined, sp = 0;
      for (let i = 0; i < 60 && ev === undefined; i++) { const out = m.stepOnce(); t = i; const s = out.find(v => v.k === 'shot'); if (s) { ev = s.d ?? ''; sp = Math.hypot(E.ball.vx, E.ball.vz); } }
      return { t, ev, sp };
    };
    const soft = shot(0.6), hard = shot(1);
    expect(soft.ev).toBe(''); expect(hard.ev).toBe('power'); expect(hard.t).toBeGreaterThan(soft.t + 6); expect(hard.sp).toBeGreaterThan(soft.sp + 5);
  });
});
